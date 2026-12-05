'use strict';

/**
 * @file campus-update.test.js
 * @description Role-aware field allowlist on PUT /api/campus/:id.
 *
 * The generic update copied `req.body` into `findByIdAndUpdate` after removing
 * only `password` and `schoolCampus`, so a CAMPUS_MANAGER could rewrite the
 * campus offer (`entitlement.plan`), its status, its public slug or its
 * commission rules. These tests go through the real router, auth and session
 * checks; only the Campus model's persistence calls are replaced.
 */
jest.mock('../../modules/account/session.repository', () => require('../helpers/session-token').repository);

const request = require('supertest');
const jwt = require('../helpers/session-token');
const app = require('../../app');
const Campus = require('../../modules/campus/campus.model');

const A = '507f1f77bcf86cd799439012';
const B = '507f1f77bcf86cd799439013';
const ACTOR = '507f1f77bcf86cd799439011';

const token = (role, campusId) => jwt.sign(
  { id: role === 'CAMPUS_MANAGER' ? campusId : ACTOR, role, ...(campusId ? { campusId } : {}) },
  process.env.JWT_SECRET,
  { issuer: 'school-management-app' },
);

const put = (role, body, { campusId = role === 'CAMPUS_MANAGER' ? A : undefined, target = A } = {}) =>
  request(app).put(`/api/campus/${target}`).auth(token(role, campusId), { type: 'bearer' }).send(body);

let findByIdAndUpdate;

beforeEach(() => {
  jest.restoreAllMocks();
  const stored = { _id: A, email: 'campus.a@fixture.test', toObject() { return { ...this }; } };
  jest.spyOn(Campus, 'findById').mockImplementation(async (id) => ({ ...stored, _id: String(id) }));
  jest.spyOn(Campus, 'findOne').mockResolvedValue(null);
  findByIdAndUpdate = jest.spyOn(Campus, 'findByIdAndUpdate').mockImplementation((id, updates) => ({
    select: async () => ({ ...stored, ...updates, toObject() { return { _id: A, ...updates }; } }),
  }));
});

describe('PUT /api/campus/:id — CAMPUS_MANAGER', () => {
  test.each([
    ['entitlement', { entitlement: { plan: 'premium' } }],
    ['status', { status: 'active' }],
    ['campusSlug', { campusSlug: 'stolen-slug' }],
    ['commissionConfig', { commissionConfig: { ruleType: 'FIXED', fixedAmount: 0 } }],
    ['portalStats', { portalStats: { placementRate: 100 } }],
    ['campus_name', { campus_name: 'Renamed by manager' }],
    ['admissionRequirements', { admissionRequirements: [] }],
  ])('refuses %s with 403 and never writes', async (field, body) => {
    const res = await put('CAMPUS_MANAGER', { manager_name: 'Jane Manager', ...body });
    expect(res.status).toBe(403);
    expect(res.body.errors).toEqual([expect.objectContaining({ field })]);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });

  test('accepts its own contact and location fields', async () => {
    const body = {
      manager_name: 'Jane Manager', manager_phone: '+237 600 000 000', email: 'Campus.A@fixture.test',
      campus_image: 'https://res.cloudinary.com/demo/image/upload/campus.png',
      location: { address: '1 Main Street', city: 'Douala', country: 'Cameroon', coordinates: { lat: 4.05, lng: 9.7 } },
    };
    const res = await put('CAMPUS_MANAGER', body);
    expect(res.status).toBe(200);
    expect(findByIdAndUpdate).toHaveBeenCalledTimes(1);
    expect(Object.keys(findByIdAndUpdate.mock.calls[0][1]).sort())
      .toEqual(['campus_image', 'email', 'location', 'manager_name', 'manager_phone']);
  });

  test('cannot target another campus', async () => {
    const res = await put('CAMPUS_MANAGER', { manager_name: 'Jane Manager' }, { target: B });
    expect(res.status).toBe(403);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });
});

describe('PUT /api/campus/:id — global roles', () => {
  test.each(['ADMIN', 'DIRECTOR'])('%s may edit identity and portal fields', async (role) => {
    const body = {
      campus_name: 'Fixture Campus A', campus_number: 'CAMP-A', campusSlug: 'fixture-campus-a',
      programs: ['Nursing'], nextBatchDate: '2027-01-10T00:00:00.000Z', status: 'inactive',
      portalStats: { studentsTrained: 120, placementRate: 80, partnerCompanies: 12 },
    };
    const res = await put(role, body);
    expect(res.status).toBe(200);
    expect(findByIdAndUpdate.mock.calls[0][1]).toMatchObject({ campusSlug: 'fixture-campus-a', status: 'inactive' });
  });

  test.each(['ADMIN', 'DIRECTOR'])('%s cannot write the offer through the generic update', async (role) => {
    const res = await put(role, { entitlement: { plan: 'premium' } });
    expect(res.status).toBe(403);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });

  test('archiving is not a status edit: it goes through DELETE', async () => {
    const res = await put('ADMIN', { status: 'archived' });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'status' })]);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });
});

describe('PUT /api/campus/:id — payload shape', () => {
  test('an unknown field is a 400, not a silent drop', async () => {
    const res = await put('ADMIN', { campus_name: 'Fixture Campus A', colour: 'red' });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'colour' })]);
    expect(findByIdAndUpdate).not.toHaveBeenCalled();
  });

  test.each([
    ['location.timezone', { location: { timezone: 'UTC' } }],
    ['location.coordinates.alt', { location: { coordinates: { lat: 1, alt: 2 } } }],
    ['portalStats.revenue', { portalStats: { revenue: 1 } }],
  ])('an unknown nested key %s is a 400', async (field, body) => {
    const res = await put('ADMIN', body);
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([expect.objectContaining({ field })]);
  });

  test.each([
    'http://example.com/pixel.gif',
    'javascript:alert(1)',
    'https://user:pass@example.com/a.png',
  ])('campus_image %s is refused: only credential-free https URLs reach public pages', async (url) => {
    const res = await put('ADMIN', { campus_image: url });
    expect(res.status).toBe(400);
    expect(res.body.errors).toEqual([expect.objectContaining({ field: 'campus_image' })]);
  });

  test('campus_image may be cleared', async () => {
    expect((await put('ADMIN', { campus_image: null })).status).toBe(200);
  });

  test('an empty body is refused', async () => {
    expect((await put('ADMIN', {})).status).toBe(400);
  });

  test('a non-object body is refused', async () => {
    const res = await request(app).put(`/api/campus/${A}`).auth(token('ADMIN'), { type: 'bearer' })
      .set('Content-Type', 'application/json').send('[]');
    expect(res.status).toBe(400);
  });
});
