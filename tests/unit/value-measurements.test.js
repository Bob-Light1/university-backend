'use strict';

/**
 * @file value-measurements.test.js
 * @description Each source module's measureValue() against its REAL schema.
 *
 * A count on a path that does not exist raises nothing: it returns 0, and a 0
 * on a "value delivered" page reads as a fact about the campus. So every filter
 * the sources send is captured and checked path by path against the schema it
 * targets; the campus path is pinned (DocumentAudit belongs to the `campusId`
 * family, every other source to `schoolCampus`); and the deletion convention is
 * pinned both ways — derived where the model has one, absent where it has none.
 */

const mongoose = require('mongoose');
const { buildWindows, inWindow } = require('../../shared/utils/value-window');
const { notDeletedFilter } = require('../../shared/utils/soft-delete');
const { VALUE_METRIC } = require('../../shared/constants/value-metrics.constants');

const CAMPUS = '507f1f77bcf86cd799439012';
const windows = buildWindows(30, new Date('2026-12-04T10:00:00.000Z'));

const models = {
  Notification: require('../../modules/notification/models/notification.model'),
  FeePayment: require('../../modules/finance/models/feePayment.model'),
  Result: require('../../modules/result/models/result.model').Result,
  StudentAttendance: require('../../modules/student/models/student.attend.model'),
  TeacherAttendance: require('../../modules/teacher/models/teacher.attend.model'),
  DocumentAudit: require('../../modules/document/models/document.audit.model'),
  ExamSession: require('../../modules/exam/models/exam.session.model'),
  ExamSubmission: require('../../modules/exam/models/exam.submission.model'),
  GaetConstraint: require('../../modules/gaet/gaet-constraint.model'),
  PartnerLead: require('../../modules/partner/models/partner.lead.model'),
  Announcement: require('../../modules/announcement/models/announcement.model'),
  UserNotification: require('../../modules/announcement/models/user-notification.model'),
};

/** Every non-operator path of a filter exists in the schema; `$elemMatch` is checked against the array's own schema. */
function expectPathsExist(schema, filter, label) {
  for (const [key, condition] of Object.entries(filter)) {
    if (key.startsWith('$')) continue;
    const type = schema.path(key);
    expect({ label, key, exists: Boolean(type) }).toEqual({ label, key, exists: true });
    if (condition && typeof condition === 'object' && condition.$elemMatch) {
      expectPathsExist(type.schema, condition.$elemMatch, `${label}.${key}`);
    }
  }
}

/** The date path of a windowed filter: the only key whose condition is a `{ $gte, $lt }` window. */
const windowedPath = (filter) => Object.keys(filter).find((key) => filter[key]?.$gte instanceof Date);

let calls;
beforeEach(() => {
  calls = [];
  for (const [name, Model] of Object.entries(models)) {
    jest.spyOn(Model, 'countDocuments').mockImplementation(async (filter) => { calls.push({ name, Model, filter }); return 1; });
    jest.spyOn(Model, 'aggregate').mockImplementation(async (pipeline) => {
      calls.push({ name, Model, filter: pipeline[0].$match });
      return [{ timetables: 1, sessions: 4 }];
    });
  }
});
afterEach(() => jest.restoreAllMocks());

const measure = (moduleName) => require(`../../modules/${moduleName}`).service.measureValue({ campusId: CAMPUS, windows });

/** [module, expected keys and attribution, models it may read, date path per model] */
const CASES = [
  ['notification', [[VALUE_METRIC.FAMILY_NOTIFICATIONS, 'notification'], [VALUE_METRIC.PAYMENT_REMINDERS, 'finance']], { Notification: 'createdAt' }],
  ['finance', [[VALUE_METRIC.PAYMENTS_RECORDED, 'finance']], { FeePayment: 'paidAt' }],
  ['result', [[VALUE_METRIC.RESULTS_PUBLISHED, 'result']], { Result: 'publishedAt' }],
  ['student', [[VALUE_METRIC.STUDENT_ATTENDANCE, 'student']], { StudentAttendance: 'attendanceDate' }],
  ['teacher', [[VALUE_METRIC.TEACHER_ATTENDANCE, 'teacher']], { TeacherAttendance: 'attendanceDate' }],
  ['document', [[VALUE_METRIC.DOCUMENTS_CREATED, 'document'], [VALUE_METRIC.DOCUMENTS_SHARED, 'document'], [VALUE_METRIC.DOCUMENTS_DOWNLOADED, 'document']], { DocumentAudit: 'performedAt' }],
  ['exam', [[VALUE_METRIC.EXAMS_HELD, 'exam'], [VALUE_METRIC.EXAM_SUBMISSIONS, 'exam']], { ExamSession: 'startTime', ExamSubmission: 'submittedAt' }],
  ['gaet', [[VALUE_METRIC.TIMETABLES_PUBLISHED, 'gaet'], [VALUE_METRIC.SESSIONS_SCHEDULED, 'gaet']], { GaetConstraint: 'publishedAt' }],
  ['partner', [[VALUE_METRIC.APPLICATIONS_RECEIVED, 'partner'], [VALUE_METRIC.ENROLLMENTS, 'partner']], { PartnerLead: null }],
  ['announcement', [[VALUE_METRIC.ANNOUNCEMENTS_PUBLISHED, 'announcement'], [VALUE_METRIC.ANNOUNCEMENT_READS, 'announcement']], { Announcement: 'publishedAt', UserNotification: 'readAt' }],
];

describe.each(CASES)('modules/%s measureValue()', (moduleName, expected, datePaths) => {
  test('emits its declared keys, attributed to their entitlement module, with both windows', async () => {
    const rows = await measure(moduleName);
    expect(rows.map(({ key, module }) => [key, module])).toEqual(expected);
    for (const row of rows) {
      expect(Number.isInteger(row.value)).toBe(true);
      expect(Number.isInteger(row.previous)).toBe(true);
    }
  });

  test('every filter targets real schema paths, on the right campus path, over both windows', async () => {
    await measure(moduleName);
    expect(calls.length).toBeGreaterThan(0);
    for (const { name, Model, filter } of calls) {
      expect(Object.keys(datePaths)).toContain(name);
      expectPathsExist(Model.schema, filter, name);

      const campusPath = name === 'DocumentAudit' ? 'campusId' : 'schoolCampus';
      expect(String(filter[campusPath])).toBe(CAMPUS);
      if (name === 'GaetConstraint') expect(filter.schoolCampus).toBeInstanceOf(mongoose.Types.ObjectId);

      if (datePaths[name]) expect(windowedPath(filter)).toBe(datePaths[name]);
    }
    const ranges = calls.map(({ filter }) => JSON.stringify(filter));
    expect(ranges.some((text) => text.includes(windows.current.from.toISOString()))).toBe(true);
    expect(ranges.some((text) => text.includes(windows.previous.from.toISOString()))).toBe(true);
  });

  test('the deletion convention is derived where the model has one, and absent where it has none', async () => {
    await measure(moduleName);
    for (const { name, Model, filter } of calls) {
      let fragment = null;
      try { fragment = notDeletedFilter(Model); } catch { fragment = null; }
      if (fragment) expect({ name, filter }).toEqual({ name, filter: expect.objectContaining(fragment) });
      else expect({ name, conventions: ['isDeleted', 'deletedAt'].filter((path) => Model.schema.path(path)) }).toEqual({ name, conventions: [] });
    }
  });
});

describe('metric definitions', () => {
  test('family notifications count one in-app row per message, delivered to students or parents', async () => {
    await measure('notification');
    const family = calls.find(({ filter }) => !filter.template).filter;
    const reminders = calls.find(({ filter }) => filter.template).filter;
    expect(family).toMatchObject({ channel: 'inapp', status: { $in: ['sent', 'read'] }, recipientModel: { $in: ['Student', 'Parent'] } });
    expect(family.template).toBeUndefined();
    expect([...reminders.template.$in].sort()).toEqual(['payment.due_in_3d', 'payment.due_in_7d', 'payment.due_today', 'payment.reminder']);
  });

  test('every key of the contract is emitted by exactly one source', async () => {
    const emitted = (await Promise.all(CASES.map(([moduleName]) => measure(moduleName)))).flat().map((row) => row.key);
    expect(emitted.sort()).toEqual(Object.values(VALUE_METRIC).sort());
  });

  test('exams held are completed sessions; enrollments are ENROLLED transitions inside the window', async () => {
    await measure('exam');
    expect(calls.find(({ name }) => name === 'ExamSession').filter.status).toBe('COMPLETED');
    calls = [];
    await measure('partner');
    const enrollment = calls.find(({ filter }) => filter.statusHistory);
    expect(enrollment.filter).toMatchObject({ status: 'enrolled', honeypotTripped: false });
    expect(enrollment.filter.statusHistory.$elemMatch).toEqual({ status: 'enrolled', changedAt: inWindow(windows.current) });
    expect(calls.every(({ filter }) => filter.honeypotTripped === false)).toBe(true);
  });

  test('documents: created, shared and downloaded map to disjoint GED audit actions', async () => {
    await measure('document');
    const actions = calls.filter(({ filter }) => filter.performedAt.$gte.getTime() === windows.current.from.getTime())
      .map(({ filter }) => filter.action.$in);
    expect(actions).toEqual([['CREATE', 'TEMPLATE_GENERATE', 'DUPLICATE'], ['SHARE'], ['DOWNLOAD', 'PRINT']]);
    for (const action of actions.flat()) expect(models.DocumentAudit.schema.path('action').enumValues).toContain(action);
  });

  test('GAET sums the sessions placed by the timetables published in the window', async () => {
    const rows = await measure('gaet');
    expect(rows.find((row) => row.key === VALUE_METRIC.SESSIONS_SCHEDULED)).toMatchObject({ value: 4, previous: 4 });
  });
});
