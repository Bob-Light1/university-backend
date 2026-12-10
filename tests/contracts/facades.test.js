'use strict';

/**
 * CONTRACT tests for module facades.
 *
 * Guarantees the modular monolith invariant (MODULAR_MONOLITH_MIGRATION.md §3):
 * each module exposes exactly `{ routes, service }` via its index.js, and the
 * service functions consumed by OTHER modules (the inter-module API built
 * during work item 20b waves B/C) remain present.
 *
 * This test would have caught a missing or renamed facade export — the most
 * likely class of regression after the migration.
 */

const MODULES = [
  'academic-print', 'admin', 'ai', 'announcement', 'audit', 'campus', 'class', 'course',
  'department', 'document', 'exam', 'finance', 'gaet', 'level', 'mentor',
  'notification', 'parent', 'partner', 'public-portal', 'result', 'settings',
  'staff', 'student', 'subject', 'teacher',
];

describe('Forme de façade { routes, service } pour chaque module', () => {
  test.each(MODULES)('modules/%s expose routes + service', (name) => {
    const mod = require(`../../modules/${name}`);
    expect(mod).toHaveProperty('routes');        // may be null (e.g. finance)
    expect(mod).toHaveProperty('service');
    expect(typeof mod.service).toBe('object');
    expect(mod.service).not.toBeNull();
  });
});

describe('API inter-modules — fonctions de service attendues', () => {
  // [module, [functions exposed and consumed elsewhere]]
  const CONTRACTS = [
    ['audit', ['defineSource', 'createOperation', 'createMutation', 'appendMutation']],
    ['announcement', ['updateAnnouncement', 'publishAnnouncement', 'archiveAnnouncement', 'togglePin', 'deleteAnnouncement', 'archiveExpired', 'unpinExpired', 'runExpiryJob']],
    ['campus',  ['getCampusName', 'getCampusDefaults', 'getCampusNotificationContact', 'getCampusDocById', 'getActiveCampusBySlug', 'listActivePublicCampuses', 'getCampusAiEntitlement']],
    ['class',   ['countClassesOnCampus', 'resolveClassesForSchedule', 'getClassCampusRef', 'findClassForBulk', 'addTeacherToClasses', 'setClassManager']],
    ['subject', ['countSubjectsOnCampus', 'listCampusSubjects', 'getSubjectCampusRef', 'resolveSubjectForSchedule']],
    ['teacher', ['validateTeacherBelongsToCampus', 'countTeachersOnCampus', 'resolveTeacherForSchedule', 'syncTeacherScheduleMirror', 'detectTeacherConflicts']],
    ['student', ['validateStudentBelongsToCampus', 'countStudents', 'listStudentIds', 'resolveSessionParticipants', 'syncTeacherSchedule', 'summarizeStudentAttendance', 'summarizeAttendanceTotals', 'getAvgAbsenceRateForCampus', 'getStudentContact', 'getStudentContacts']],
    ['result',  ['countPublishedResults', 'listCampusResults', 'getRecentResultsForStudent', 'getCampusOverviewAggregates', 'getDropoutRiskDistribution', 'isValidAcademicYear', 'isValidSemester']],
    ['department', ['getDepartmentCampusRef', 'findDepartmentForBulk', 'listDepartmentsForCampus']],
    ['settings', ['getLoginPrefs', 'getPreferredLanguage', 'getPreferredLanguages']],
    ['course',  ['listApprovedCourses', 'isTeacherOfAnyCourse', 'getApprovedCourseForLinking']],
    ['partner', ['findActivePartnerByCode', 'upsertPreRegistrationLead', 'getLeadContact', 'createApplication']],
    ['exam',    ['getUpcomingExamsForStudent', 'listCampusExaminations', 'countPendingGrading']],
    ['document', ['runRetentionJob', 'generateQrCodeDataUrl', 'listPublishedForCampus']],
    ['parent',  ['removeChildFromAllParents']],
    ['notification', ['notify', 'runRetryJob', 'getInbox', 'getUnreadCount', 'markRead', 'markAllRead']],
    ['ai',      ['isEnabled', 'forward', 'fetchMonthlyUsage']],
  ];

  // B9-① : les sept jobs de fond (CLAUDE.md §11) sont chargés depuis les façades par
  // shared/lib/register-jobs.js. Une façade qui cesse d'exporter son job ne LÈVE PAS —
  // elle rend `undefined`, que cron.schedule accepte : la tâche échoue alors à chaque
  // déclenchement, nuitamment, dans le logger de node-cron. Seuls deux des sept étaient
  // épinglés ici ; les cinq autres pouvaient disparaître sans qu'un test ne bronche.
  const CRON_CONTRACTS = [
    ['exam',            ['runAntiCheatJob']],
    ['announcement',    ['runExpiryJob']],
    ['public-portal',   ['runCompetitionClosingJob']],
    ['finance',         ['runOverdueJob', 'runDueSoonJob']],
    ['academic-print',  ['runPrintQueueJob', 'renderPdf', 'getCampusBranding']],
  ];

  // Called by server.js outside any request. A facade that stops exporting one of
  // these does not fail at boot: the shutdown functions throw only at SIGTERM, inside
  // their phase (the process exits 1 and that worker is never drained), and the
  // zombie recovery throws into its own catch, logged once.
  const SERVER_CONTRACTS = [
    ['document',        ['shutdownPool']],
    ['academic-print',  ['shutdownAcademicPool', 'drainPrintQueue']],
    ['gaet',            ['shutdownQueue', 'recoverZombieJobs']],
    ['public-portal',   ['shutdownIngestionQueue']],
  ];

  describe.each([...CONTRACTS, ...CRON_CONTRACTS, ...SERVER_CONTRACTS])('modules/%s.service', (name, fns) => {
    const service = require(`../../modules/${name}`).service;
    test.each(fns)('expose %s()', (fn) => {
      expect(typeof service[fn]).toBe('function');
    });
  });

  // The "value delivered" report reads every source through its facade. Derived
  // from the orchestrator's own list, so a source added there without its
  // measureValue() fails here rather than as an "unavailable" row in production.
  const { VALUE_SOURCES } = require('../../modules/campus/campus.value.service');
  test.each(Object.keys(VALUE_SOURCES))('modules/%s.service exposes measureValue() for the value report', (name) => {
    expect(typeof require(`../../modules/${name}`).service.measureValue).toBe('function');
  });

  test('notification and settings expose their WhatsApp orchestration through facades', () => {
    const { whatsapp } = require('../../modules/notification').service;
    expect(typeof whatsapp.getConsent).toBe('function');
    expect(typeof whatsapp.updateConsent).toBe('function');
    expect(typeof whatsapp.getUsage).toBe('function');
    expect(typeof whatsapp.receive).toBe('function');
    const { whatsappConsent } = require('../../modules/settings').service;
    expect(typeof whatsappConsent.read).toBe('function');
    expect(typeof whatsappConsent.update).toBe('function');
  });

  test('settings.service expose la constante SUPPORTED_TIMEZONES', () => {
    const { SUPPORTED_TIMEZONES } = require('../../modules/settings').service;
    expect(SUPPORTED_TIMEZONES).toBeDefined();
  });
});
