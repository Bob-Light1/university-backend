'use strict';

/**
 * @file exam.grading.controller.js
 * @description Manual grading, double-blind workflow, mediation, and bulk publication.
 *
 *  Routes (all prefixed /api/examination):
 *    GET   /grading                        → listGradings
 *    POST  /grading                        → gradeSubmission       [TEACHER, MANAGER]  body: { submissionId, score, ... }
 *    POST  /grading/publish                → publishGrades         [MANAGER]           body: { sessionId }
 *    GET   /grading/queue                  → gradingQueue          [TEACHER, MANAGER]  query: sessionId (required)
 *    GET   /grading/:id                    → getGrading
 *    PATCH /grading/:id                    → updateGrading
 *    PATCH /grading/:id/second-grader      → assignSecondGrader    [MANAGER]
 *    PATCH /grading/:id/second-grade       → submitSecondGrade
 *    PATCH /grading/:id/mediate            → mediate               [MANAGER]
 */

const repo = require('../exam.repository');
const {
  sendSuccess,
  sendError,
  sendNotFound,
  sendCreated,
  sendPaginated,
} = require('../../../shared/utils/response-helpers');
const { isValidObjectId } = require('../../../shared/utils/validation-helpers');
const {
  getCampusFilter,
  isManagerRole,
  parsePagination,
} = require('./exam.helper');
const { examAnalyticsWorker } = require('../exam-analytics.worker');
const notification = require('../../notification').service;

// Notifies a student that their exam grade has been published (best-effort:
// never fails the publication — same contract as the result.published event).
const notifyExamGraded = (studentId, campusId, email, locale, name, prefs, phone) =>
  notification.notify({
    recipient: { id: studentId, model: 'Student', campusId, email, phone, prefs },
    channels: ['inapp', 'email', 'whatsapp'],
    template: 'exam.graded',
    data: { name: name || '' },
    locale,
  }).catch((err) => console.error('[notify] exam.graded failed:', err.message));

// ─── List gradings ────────────────────────────────────────────────────────────

const listGradings = async (req, res) => {
  try {
    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const { page, limit, skip } = parsePagination(req.query);
    const match = { ...campusFilter, isDeleted: false };

    if (req.query.sessionId)  match.examSession = req.query.sessionId;
    if (req.query.status)     match.status      = req.query.status;
    if (req.query.grader)     match.grader      = req.query.grader;

    // Teachers see only gradings they are assigned to
    if (req.user.role === 'TEACHER') {
      match.$or = [{ grader: req.user.id }, { secondGrader: req.user.id }];
    }

    // Students see only their own PUBLISHED gradings (results view)
    if (req.user.role === 'STUDENT') {
      match.student = req.user.id;
      match.status  = 'PUBLISHED';
    }

    const { docs: gradings, total } = await repo.paginateGradings(match, { skip, limit });

    return sendPaginated(res, 200, 'Gradings retrieved.', gradings, { total, page, limit });
  } catch (err) {
    console.error('❌ listGradings:', err);
    return sendError(res, 500, 'Failed to retrieve gradings.');
  }
};

// ─── Get single grading ───────────────────────────────────────────────────────

const getGrading = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return sendError(res, 400, 'Invalid grading ID.');

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const grading = await repo.findGradingDetailed({ _id: id, ...campusFilter, isDeleted: false });

    if (!grading) return sendNotFound(res, 'Grading');

    // Students may only see their own published grading
    if (req.user.role === 'STUDENT') {
      if (grading.student._id.toString() !== req.user.id) {
        return sendError(res, 403, 'You can only view your own grading.');
      }
      if (grading.status !== 'PUBLISHED') {
        return sendError(res, 403, 'Grades are not yet published.');
      }
    }

    return sendSuccess(res, 200, 'Grading retrieved.', grading);
  } catch (err) {
    console.error('❌ getGrading:', err);
    return sendError(res, 500, 'Failed to retrieve grading.');
  }
};

// ─── Grading queue ────────────────────────────────────────────────────────────

const gradingQueue = async (req, res) => {
  try {
    const { sessionId } = req.query;
    if (!sessionId || !isValidObjectId(sessionId)) {
      return sendError(res, 400, 'Valid sessionId query parameter is required.');
    }

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const session = await repo.findSessionByFilter({ _id: sessionId, ...campusFilter, isDeleted: false });
    if (!session) return sendNotFound(res, 'Exam session');

    // Teachers may only access the grading queue of sessions they own or invigilate.
    if (req.user.role === 'TEACHER') {
      const isAssigned =
        session.teacher?.toString() === req.user.id ||
        (session.invigilators || []).some((t) => t.toString() === req.user.id);
      if (!isAssigned) {
        return sendError(res, 403, 'You are not assigned to this exam session.');
      }
    }

    const { page, limit, skip } = parsePagination(req.query);

    const match = {
      examSession: sessionId,
      status:      { $in: ['SUBMITTED'] },
      isDeleted:   false,
    };

    const { docs: submissions, total } = await repo.paginateSubmissions(match, { skip, limit });

    return sendPaginated(res, 200, 'Grading queue retrieved.', submissions, { total, page, limit });
  } catch (err) {
    console.error('❌ gradingQueue:', err);
    return sendError(res, 500, 'Failed to retrieve grading queue.');
  }
};

// ─── Grade a submission ───────────────────────────────────────────────────────

const gradeSubmission = async (req, res) => {
  try {
    const { submissionId, score, rubricScores, annotations, graderFeedback, isBlindGrading } = req.body;

    if (!submissionId || !isValidObjectId(submissionId)) {
      return sendError(res, 400, 'Valid submissionId is required in request body.');
    }
    if (score == null) return sendError(res, 400, 'score is required.');

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const submission = await repo.findSubmissionById(submissionId);
    if (!submission) return sendNotFound(res, 'Submission');
    if (submission.status === 'IN_PROGRESS') {
      return sendError(res, 400, 'Cannot grade an in-progress submission.');
    }

    const session = await repo.findSessionByFilter({
      _id:       submission.examSession,
      ...campusFilter,
      isDeleted: false,
    });
    if (!session) return sendNotFound(res, 'Exam session');

    // Teachers may only grade submissions of sessions they own or invigilate.
    if (req.user.role === 'TEACHER') {
      const isAssigned =
        session.teacher?.toString() === req.user.id ||
        (session.invigilators || []).some((t) => t.toString() === req.user.id);
      if (!isAssigned) {
        return sendError(res, 403, 'You are not assigned to this exam session.');
      }
    }

    if (score < 0 || score > session.maxScore) {
      return sendError(res, 400, `Score must be between 0 and ${session.maxScore}.`);
    }

    const existing = await repo.findGradingBySubmission(submissionId);
    if (existing && existing.status !== 'PENDING') {
      return sendError(res, 409, 'This submission has already been graded.');
    }

    const grading = existing
      ? await repo.updateGradingById(
          existing._id,
          {
            score, rubricScores, annotations, graderFeedback,
            isBlindGrading: isBlindGrading ?? false,
            status:    'GRADED',
            updatedBy: req.user.id,
          },
          { returnDocument: 'after', runValidators: true }
        )
      : await repo.createGrading({
          schoolCampus:  campusFilter.schoolCampus || session.schoolCampus,
          submission:    submissionId,
          examSession:   session._id,
          student:       submission.student,
          grader:        req.user.id,
          score,
          maxScore:      session.maxScore,
          rubricScores,
          annotations,
          graderFeedback,
          isBlindGrading: isBlindGrading ?? false,
          status:        'GRADED',
          createdBy:     req.user.id,
        });

    await repo.setSubmissionStatus(submissionId, 'GRADED');

    return sendCreated(res, 'Grading submitted.', grading);
  } catch (err) {
    console.error('❌ gradeSubmission:', err);
    return sendError(res, 500, 'Failed to grade submission.');
  }
};

// ─── Update grading (before PUBLISHED) ───────────────────────────────────────

const updateGrading = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return sendError(res, 400, 'Invalid grading ID.');

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const grading = await repo.findGradingById({ _id: id, ...campusFilter });
    if (!grading) return sendNotFound(res, 'Grading');
    if (grading.status === 'PUBLISHED') {
      return sendError(res, 400, 'Published gradings cannot be modified.');
    }

    // Teachers may only edit gradings they are assigned to.
    if (
      req.user.role === 'TEACHER' &&
      grading.grader?.toString() !== req.user.id &&
      grading.secondGrader?.toString() !== req.user.id
    ) {
      return sendError(res, 403, 'You can only edit gradings assigned to you.');
    }

    const ALLOWED = ['score', 'rubricScores', 'annotations', 'graderFeedback'];
    const updates = { updatedBy: req.user.id };
    ALLOWED.forEach((f) => { if (req.body[f] !== undefined) updates[f] = req.body[f]; });

    const updated = await repo.updateGradingById(id, updates, { returnDocument: 'after', runValidators: true });
    return sendSuccess(res, 200, 'Grading updated.', updated);
  } catch (err) {
    console.error('❌ updateGrading:', err);
    return sendError(res, 500, 'Failed to update grading.');
  }
};

// ─── Assign second grader ─────────────────────────────────────────────────────

const assignSecondGrader = async (req, res) => {
  try {
    if (!isManagerRole(req.user.role)) return sendError(res, 403, 'Managers only.');

    const { id } = req.params;
    if (!isValidObjectId(id)) return sendError(res, 400, 'Invalid grading ID.');

    const { teacherId } = req.body;
    if (!isValidObjectId(teacherId)) return sendError(res, 400, 'Valid teacherId is required.');

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const grading = await repo.findGradingById({ _id: id, ...campusFilter });
    if (!grading) return sendNotFound(res, 'Grading');
    if (!['GRADED'].includes(grading.status)) {
      return sendError(res, 400, 'Second grader can only be assigned to GRADED entries.');
    }

    const updated = await repo.updateGradingById(
      id,
      { secondGrader: teacherId, updatedBy: req.user.id },
      { returnDocument: 'after' }
    );
    return sendSuccess(res, 200, 'Second grader assigned.', updated);
  } catch (err) {
    console.error('❌ assignSecondGrader:', err);
    return sendError(res, 500, 'Failed to assign second grader.');
  }
};

// ─── Submit second grade ──────────────────────────────────────────────────────

const submitSecondGrade = async (req, res) => {
  try {
    const { id } = req.params;
    if (!isValidObjectId(id)) return sendError(res, 400, 'Invalid grading ID.');

    const { secondScore } = req.body;
    if (secondScore == null) return sendError(res, 400, 'secondScore is required.');

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const grading = await repo.findGradingById({ _id: id, ...campusFilter });
    if (!grading) return sendNotFound(res, 'Grading');
    if (grading.status !== 'GRADED') {
      return sendError(res, 400, 'Only GRADED entries accept a second score.');
    }
    if (secondScore < 0 || secondScore > grading.maxScore) {
      return sendError(res, 400, `secondScore must be between 0 and ${grading.maxScore}.`);
    }
    if (grading.secondGrader?.toString() !== req.user.id && !isManagerRole(req.user.role)) {
      return sendError(res, 403, 'Only the assigned second grader can submit a second score.');
    }

    const updated = await repo.updateGradingById(
      id,
      { secondScore, status: 'DOUBLE_GRADED', updatedBy: req.user.id },
      { returnDocument: 'after', runValidators: true }
    );
    return sendSuccess(res, 200, 'Second grade submitted.', updated);
  } catch (err) {
    console.error('❌ submitSecondGrade:', err);
    return sendError(res, 500, 'Failed to submit second grade.');
  }
};

// ─── Mediate ──────────────────────────────────────────────────────────────────

const mediate = async (req, res) => {
  try {
    if (!isManagerRole(req.user.role)) return sendError(res, 403, 'Managers only.');

    const { id } = req.params;
    if (!isValidObjectId(id)) return sendError(res, 400, 'Invalid grading ID.');

    const { mediatorScore } = req.body;
    if (mediatorScore == null) return sendError(res, 400, 'mediatorScore is required.');

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const grading = await repo.findGradingById({ _id: id, ...campusFilter });
    if (!grading) return sendNotFound(res, 'Grading');
    if (!grading.needsMediation) {
      return sendError(res, 400, 'This grading does not require mediation.');
    }
    if (mediatorScore < 0 || mediatorScore > grading.maxScore) {
      return sendError(res, 400, `mediatorScore must be between 0 and ${grading.maxScore}.`);
    }

    const updated = await repo.updateGradingById(
      id,
      { mediatorScore, status: 'MEDIATED', updatedBy: req.user.id },
      { returnDocument: 'after', runValidators: true }
    );
    return sendSuccess(res, 200, 'Mediation complete.', updated);
  } catch (err) {
    console.error('❌ mediate:', err);
    return sendError(res, 500, 'Failed to submit mediator score.');
  }
};

// ─── Bulk publish grades ──────────────────────────────────────────────────────

const publishGrades = async (req, res) => {
  try {
    if (!isManagerRole(req.user.role)) return sendError(res, 403, 'Managers only.');

    const { sessionId } = req.body;
    if (!sessionId || !isValidObjectId(sessionId)) {
      return sendError(res, 400, 'Valid sessionId is required in request body.');
    }

    const campusFilter = getCampusFilter(req, res);
    if (!campusFilter) return;

    const session = await repo.findSessionByFilter({ _id: sessionId, ...campusFilter, isDeleted: false });
    if (!session) return sendNotFound(res, 'Exam session');

    // Recipients captured BEFORE publishing (afterwards, the GRADED/MEDIATED
    // filter would no longer return them).
    const recipients = await repo.findSessionGradingRecipients(sessionId);

    const result = await repo.publishSessionGradings(sessionId, {
      status: 'PUBLISHED', publishedAt: new Date(), updatedBy: req.user.id,
    });

    examAnalyticsWorker.emit('examAnalytics:compute', sessionId);

    // One notification (in-app + email) per student whose grade was just published.
    // Emails + locales each resolved in a single batch call via facades
    // (best-effort; locale from UserPreferences, single source of truth).
    const studentIds = recipients.map((g) => g.student);
    let emailByStudent = new Map();
    let phoneByStudent = new Map();
    let nameByStudent = new Map();
    let prefsByStudent = new Map();
    let localeByStudent = new Map();
    try {
      const [contacts, locales] = await Promise.all([
        require('../../student').service.getStudentContacts(studentIds),
        require('../../settings').service.getPreferredLanguages(studentIds),
      ]);
      emailByStudent = new Map(contacts.map((c) => [String(c._id), c.email]));
      phoneByStudent = new Map(contacts.map((c) => [String(c._id), c.phone]));
      nameByStudent  = new Map(contacts.map((c) => [String(c._id), c.firstName]));
      prefsByStudent = new Map(contacts.map((c) => [String(c._id), c.notificationPrefs]));
      localeByStudent = locales;
    } catch (err) {
      console.error('[notify] exam.graded contact/locale lookup failed:', err.message);
    }
    recipients.forEach((g) => notifyExamGraded(
      g.student,
      g.schoolCampus,
      emailByStudent.get(String(g.student)),
      localeByStudent.get(String(g.student)),
      nameByStudent.get(String(g.student)),
      prefsByStudent.get(String(g.student)),
      phoneByStudent.get(String(g.student)),
    ));

    return sendSuccess(res, 200, `${result.modifiedCount} grade(s) published.`, {
      sessionId,
      published: result.modifiedCount,
    });
  } catch (err) {
    console.error('❌ publishGrades:', err);
    return sendError(res, 500, 'Failed to publish grades.');
  }
};

// ─────────────────────────────────────────────────────────────────────────────

module.exports = {
  listGradings,
  getGrading,
  gradingQueue,
  gradeSubmission,
  updateGrading,
  assignSecondGrader,
  submitSecondGrade,
  mediate,
  publishGrades,
};
