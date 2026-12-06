'use strict';

/**
 * @file campus-value.test.js
 * @description GET /api/campus/:campusId/value through the real app: campus
 *   isolation (a manager reaches only their own campus), global roles, input
 *   validation and the entitlement filter. Sources are mocked at their facades;
 *   their queries are pinned against the real schemas by
 *   tests/unit/value-measurements.test.js and run on real data by
 *   tests/fixtures/showcase.journey.js.
 */
jest.mock('../../modules/account/session.repository', () => require('../helpers/session-token').repository);
const SOURCES = ['notification', 'finance', 'result', 'student', 'teacher', 'document', 'exam', 'gaet', 'partner', 'announcement'];
jest.mock('../../modules/campus/campus.repository', () => ({
  ...jest.requireActual('../../modules/campus/campus.repository'),
  getCampusValueContext: jest.fn(),
}));
jest.mock('../../shared/lib/entitlement/entitlement.service', () => ({
  ...jest.requireActual('../../shared/lib/entitlement/entitlement.service'),
  resolveForCampus: jest.fn(),
}));

const request = require('supertest');
const jwt = require('../helpers/session-token');
const app = require('../../app');
const campusRepo = require('../../modules/campus/campus.repository');
const entitlement = require('../../shared/lib/entitlement/entitlement.service');
const { resolveEntitlement } = require('../../shared/utils/entitlement');
const { clearValueCache } = require('../../modules/campus/campus.value.service');

const A = '507f1f77bcf86cd799439012';
const B = '507f1f77bcf86cd799439013';
const ACTOR = '507f1f77bcf86cd799439011';

const token = (role, campusId) => jwt.sign(
  { id: campusId && role === 'CAMPUS_MANAGER' ? campusId : ACTOR, role, ...(campusId && { campusId }) },
  process.env.JWT_SECRET, { issuer: 'school-management-app' },
);
const get = (campusId, auth, query = {}) => {
  const call = request(app).get(`/api/campus/${campusId}/value`).query(query);
  return auth ? call.auth(auth, { type: 'bearer' }) : call;
};
const spies = [];

beforeEach(() => {
  jest.clearAllMocks();
  clearValueCache();
  campusRepo.getCampusValueContext.mockImplementation(async (id) => ({ _id: id, campus_name: `Campus ${id.slice(-1)}`, createdAt: new Date('2024-01-01') }));
  entitlement.resolveForCampus.mockResolvedValue(resolveEntitlement({ plan: 'premium' }));
  spies.length = 0;
  for (const name of SOURCES) {
    spies.push(jest.spyOn(require(`../../modules/${name}`).service, 'measureValue')
      .mockImplementation(async ({ campusId }) => [{ key: `${name}Metric`, module: name, value: campusId === A ? 10 : 20, previous: 5 }]));
  }
});
afterEach(() => spies.forEach((spy) => spy.mockRestore()));

describe('access', () => {
  test('requires authentication', async () => {
    expect((await get(A)).status).toBe(401);
  });

  test('a campus manager reads their own campus', async () => {
    const res = await get(A, token('CAMPUS_MANAGER', A));
    expect(res.status).toBe(200);
    expect(res.body.data.campus).toEqual({ id: A, name: 'Campus 2' });
    expect(res.body.data.metrics.every((row) => row.value === 10)).toBe(true);
  });

  test('a campus manager can never read another campus — and nothing is measured', async () => {
    const res = await get(B, token('CAMPUS_MANAGER', A));
    expect(res.status).toBe(403);
    expect(campusRepo.getCampusValueContext).not.toHaveBeenCalled();
    expect(spies.every((spy) => spy.mock.calls.length === 0)).toBe(true);
  });

  test.each(['ADMIN', 'DIRECTOR'])('%s reads any campus', async (role) => {
    const res = await get(B, token(role));
    expect(res.status).toBe(200);
    expect(res.body.data.metrics.every((row) => row.value === 20)).toBe(true);
  });

  test.each(['TEACHER', 'STUDENT', 'PARENT', 'PARTNER'])('%s is refused even on their own campus', async (role) => {
    expect((await get(A, token(role, A))).status).toBe(403);
  });

  test('each source is measured for the campus in the URL only', async () => {
    await get(B, token('DIRECTOR'));
    for (const spy of spies) expect(spy.mock.calls.map(([args]) => args.campusId)).toEqual([B]);
  });
});

describe('validation', () => {
  test('defaults to 30 days', async () => {
    expect((await get(A, token('ADMIN'))).body.data.period).toBe('30d');
  });

  test.each(['90d', '365d'])('accepts %s', async (period) => {
    expect((await get(A, token('ADMIN'), { period })).body.data.period).toBe(period);
  });

  test.each([['7d'], ['30'], ['__proto__'], ['toString']])('refuses period=%s with a 400 naming the field', async (period) => {
    const res = await get(A, token('ADMIN'), { period });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((error) => error.field)).toEqual(['period']);
  });

  test('refuses a repeated period parameter', async () => {
    const res = await request(app).get(`/api/campus/${A}/value?period=30d&period=90d`).auth(token('ADMIN'), { type: 'bearer' });
    expect(res.status).toBe(400);
  });

  test('refuses a malformed campus id', async () => {
    const res = await get('not-an-id', token('ADMIN'));
    expect(res.status).toBe(400);
    expect(res.body.errors.map((error) => error.field)).toEqual(['campusId']);
  });

  test('an unknown campus is a 404', async () => {
    campusRepo.getCampusValueContext.mockResolvedValue(null);
    expect((await get(A, token('ADMIN'))).status).toBe(404);
  });
});

describe('entitlement', () => {
  test('a hidden module disappears from the report; a read-only one stays, labelled', async () => {
    entitlement.resolveForCampus.mockResolvedValue(resolveEntitlement({
      plan: 'premium', modules: [{ key: 'partner', state: 'hidden' }, { key: 'finance', state: 'read_only' }],
    }));
    const { metrics } = (await get(A, token('CAMPUS_MANAGER', A))).body.data;
    expect(metrics.map((row) => row.module)).not.toContain('partner');
    expect(metrics.find((row) => row.module === 'finance').state).toBe('read_only');
  });
});
