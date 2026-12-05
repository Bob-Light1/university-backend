'use strict';

/**
 * @file value-metrics.constants.js
 * @description Contract of the "value delivered" report
 *   (`GET /api/campus/:campusId/value`, docs/architecture/INSTITUTION_SHOWCASE.md).
 *
 * Each source module measures its own metrics behind its facade
 * (`service.measureValue({ campusId, windows })`) and emits these keys; the
 * campus module only orchestrates. The ERP frontend renders whatever keys it
 * receives and mirrors this list for its translations only — never to decide
 * what is shown.
 *
 * Every metric is a COUNT OF RECORDS the platform holds. Nothing here is an
 * estimate ("hours saved") or a figure the data cannot support.
 */

/** Stable metric keys, as emitted by the source modules. */
const VALUE_METRIC = Object.freeze({
  FAMILY_NOTIFICATIONS:    'familyNotifications',
  PAYMENT_REMINDERS:       'paymentReminders',
  PAYMENTS_RECORDED:       'paymentsRecorded',
  RESULTS_PUBLISHED:       'resultsPublished',
  STUDENT_ATTENDANCE:      'studentAttendance',
  TEACHER_ATTENDANCE:      'teacherAttendance',
  DOCUMENTS_CREATED:       'documentsCreated',
  DOCUMENTS_SHARED:        'documentsShared',
  DOCUMENTS_DOWNLOADED:    'documentsDownloaded',
  EXAMS_HELD:              'examsHeld',
  EXAM_SUBMISSIONS:        'examSubmissions',
  TIMETABLES_PUBLISHED:    'timetablesPublished',
  SESSIONS_SCHEDULED:      'sessionsScheduled',
  APPLICATIONS_RECEIVED:   'applicationsReceived',
  ENROLLMENTS:             'enrollments',
  ANNOUNCEMENTS_PUBLISHED: 'announcementsPublished',
  ANNOUNCEMENT_READS:      'announcementReads',
});

/** Accepted `period` values and their length in days. */
const VALUE_PERIODS = Object.freeze({ '30d': 30, '90d': 90, '365d': 365 });

/** Period used when the query names none. */
const DEFAULT_VALUE_PERIOD = '30d';

module.exports = { VALUE_METRIC, VALUE_PERIODS, DEFAULT_VALUE_PERIOD };
