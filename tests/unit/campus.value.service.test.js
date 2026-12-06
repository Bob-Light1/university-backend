'use strict';

/**
 * @file campus.value.service.test.js
 * @description Orchestration of the "value delivered" report: entitlement
 *   filtering (hidden omitted, read_only kept), comparability, failing sources,
 *   and the hourly cache.
 */

const SOURCES = ['notification', 'finance', 'result', 'student', 'teacher', 'document', 'exam', 'gaet', 'partner', 'announcement'];
for (const name of SOURCES) {
  jest.doMock(`../../modules/${name}`, () => ({ service: { measureValue: jest.fn() } }));
}
jest.mock('../../modules/campus/campus.repository', () => ({ getCampusValueContext: jest.fn() }));
jest.mock('../../shared/lib/entitlement', () => ({ service: { resolveForCampus: jest.fn() } }));

const campusRepo = require('../../modules/campus/campus.repository');
const entitlement = require('../../shared/lib/entitlement');
const { resolveEntitlement } = require('../../shared/utils/entitlement');
const { getCampusValue, clearValueCache, VALUE_SOURCES } = require('../../modules/campus/campus.value.service');

const CAMPUS = '507f1f77bcf86cd799439012';
const NOW = new Date('2026-12-04T10:30:00.000Z');
const source = (name) => require(`../../modules/${name}`).service.measureValue;

beforeEach(() => {
  jest.clearAllMocks();
  clearValueCache();
  campusRepo.getCampusValueContext.mockResolvedValue({ _id: CAMPUS, campus_name: 'Campus Alpha', createdAt: new Date('2024-01-01') });
  entitlement.service.resolveForCampus.mockResolvedValue(resolveEntitlement({ plan: 'premium' }));
  for (const name of SOURCES) {
    source(name).mockResolvedValue([{ key: `${name}Metric`, module: name, value: 2, previous: 1 }]);
  }
});

test('the orchestrator reads exactly the declared sources', () => {
  expect(Object.keys(VALUE_SOURCES).sort()).toEqual([...SOURCES].sort());
});

test('every source receives the same campus and the same hour-aligned windows', async () => {
  await getCampusValue(CAMPUS, '30d', { now: NOW });
  const calls = SOURCES.map((name) => source(name).mock.calls[0][0]);
  for (const call of calls) {
    expect(call.campusId).toBe(CAMPUS);
    expect(call.windows).toBe(calls[0].windows);
  }
  expect(calls[0].windows.current.to.toISOString()).toBe('2026-12-04T10:00:00.000Z');
});

test('reports every metric with its module state and the window', async () => {
  const report = await getCampusValue(CAMPUS, '90d', { now: NOW });
  expect(report).toMatchObject({ campus: { id: CAMPUS, name: 'Campus Alpha' }, period: '90d', comparable: true, incomplete: false });
  expect(report.metrics).toHaveLength(SOURCES.length);
  expect(report.metrics[0]).toEqual({ key: 'notificationMetric', module: 'notification', value: 2, previous: 1, state: 'enabled', comparable: true });
});

test('a hidden module is omitted; a read-only one is kept and labelled', async () => {
  entitlement.service.resolveForCampus.mockResolvedValue(resolveEntitlement({
    plan: 'premium', modules: [{ key: 'gaet', state: 'hidden' }, { key: 'exam', state: 'read_only' }],
  }));
  const { metrics } = await getCampusValue(CAMPUS, '30d', { now: NOW });
  expect(metrics.map((row) => row.module)).not.toContain('gaet');
  expect(metrics.find((row) => row.module === 'exam').state).toBe('read_only');
});

test('a metric attributed to another module follows that module, not its source', async () => {
  source('notification').mockResolvedValue([
    { key: 'familyNotifications', module: 'notification', value: 5, previous: 4 },
    { key: 'paymentReminders', module: 'finance', value: 3, previous: 2 },
  ]);
  entitlement.service.resolveForCampus.mockResolvedValue(resolveEntitlement({ plan: 'premium', modules: [{ key: 'finance', state: 'hidden' }] }));
  const { metrics } = await getCampusValue(CAMPUS, '30d', { now: NOW });
  expect(metrics.map((row) => row.key)).toContain('familyNotifications');
  expect(metrics.map((row) => row.key)).not.toContain('paymentReminders');
});

test('the entitlement state is applied after the cache: a change of offer shows at once', async () => {
  await getCampusValue(CAMPUS, '30d', { now: NOW });
  entitlement.service.resolveForCampus.mockResolvedValue(resolveEntitlement({ plan: 'premium', modules: [{ key: 'result', state: 'hidden' }] }));
  const { metrics } = await getCampusValue(CAMPUS, '30d', { now: NOW });
  expect(metrics.map((row) => row.module)).not.toContain('result');
  expect(source('result')).toHaveBeenCalledTimes(1);
});

test('an unreadable entitlement fails open, like every other gate (§4.3)', async () => {
  entitlement.service.resolveForCampus.mockRejectedValue(new Error('db down'));
  const { metrics } = await getCampusValue(CAMPUS, '30d', { now: NOW });
  expect(metrics).toHaveLength(SOURCES.length);
});

test('a campus younger than the previous window is not comparable', async () => {
  campusRepo.getCampusValueContext.mockResolvedValue({ _id: CAMPUS, campus_name: 'New', createdAt: new Date('2026-11-01') });
  const report = await getCampusValue(CAMPUS, '30d', { now: NOW });
  expect(report.comparable).toBe(false);
  expect(report.metrics.every((row) => row.comparable === false)).toBe(true);
});

test('an unknown campus is null, and no source is read', async () => {
  campusRepo.getCampusValueContext.mockResolvedValue(null);
  await expect(getCampusValue(CAMPUS, '30d', { now: NOW })).resolves.toBeNull();
  expect(source('finance')).not.toHaveBeenCalled();
});

test('an unknown period is a programming error', async () => {
  await expect(getCampusValue(CAMPUS, '7d', { now: NOW })).rejects.toThrow(/unknown period/);
});

describe('failing sources', () => {
  beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => console.error.mockRestore());

  test('are reported as incomplete, never as zero', async () => {
    source('finance').mockRejectedValue(new Error('timeout'));
    const report = await getCampusValue(CAMPUS, '30d', { now: NOW });
    expect(report.incomplete).toBe(true);
    expect(report.metrics.map((row) => row.module)).not.toContain('finance');
  });

  test('an incomplete report is not cached: the next request retries', async () => {
    source('finance').mockRejectedValueOnce(new Error('timeout'));
    await getCampusValue(CAMPUS, '30d', { now: NOW });
    const second = await getCampusValue(CAMPUS, '30d', { now: NOW });
    expect(second.incomplete).toBe(false);
    expect(source('finance')).toHaveBeenCalledTimes(2);
  });

  test('a failing source the campus does not have is not a gap', async () => {
    source('gaet').mockRejectedValue(new Error('timeout'));
    entitlement.service.resolveForCampus.mockResolvedValue(resolveEntitlement({ plan: 'premium', modules: [{ key: 'gaet', state: 'hidden' }] }));
    expect((await getCampusValue(CAMPUS, '30d', { now: NOW })).incomplete).toBe(false);
  });
});

describe('cache', () => {
  test('same campus, period and hour: measured once', async () => {
    await getCampusValue(CAMPUS, '30d', { now: NOW });
    await getCampusValue(CAMPUS, '30d', { now: new Date('2026-12-04T10:59:00.000Z') });
    expect(source('student')).toHaveBeenCalledTimes(1);
  });

  test('concurrent misses share one measurement', async () => {
    await Promise.all([getCampusValue(CAMPUS, '30d', { now: NOW }), getCampusValue(CAMPUS, '30d', { now: NOW })]);
    expect(source('student')).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['another period', CAMPUS, '90d', NOW],
    ['the next hour', CAMPUS, '30d', new Date('2026-12-04T11:00:00.000Z')],
    ['another campus', '507f1f77bcf86cd799439013', '30d', NOW],
  ])('%s is measured again', async (_label, campus, period, now) => {
    await getCampusValue(CAMPUS, '30d', { now: NOW });
    await getCampusValue(campus, period, { now });
    expect(source('student')).toHaveBeenCalledTimes(2);
  });
});
