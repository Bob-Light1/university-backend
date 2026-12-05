'use strict';

/**
 * @file showcase.test.js
 * @description Institution showcase through the real app: public read (cache
 *   headers, no personal data, identity-independent, own rate budget) and the
 *   ADMIN-only configuration routes.
 *
 * Persistence is mocked at the repositories; the transactional audit append is
 * exercised against a real replica set by tests/fixtures/showcase.journey.js.
 */
jest.mock('../../modules/account/session.repository', () => require('../helpers/session-token').repository);
jest.mock('../../modules/campus/showcase.repository', () => ({
  findConfig: jest.fn(),
  withTransaction: jest.fn(async (callback) => callback({ fake: 'session' })),
  saveConfig: jest.fn(),
}));
jest.mock('../../modules/campus/campus.repository', () => ({
  ...jest.requireActual('../../modules/campus/campus.repository'),
  listActiveCampusesForShowcase: jest.fn(),
  countActiveCampuses: jest.fn(),
}));
jest.mock('../../shared/lib/entitlement/entitlement.service', () => ({
  ...jest.requireActual('../../shared/lib/entitlement/entitlement.service'),
  resolveForCampus: jest.fn(),
}));
jest.mock('../../modules/audit', () => {
  const actual = jest.requireActual('../../modules/audit');
  return { ...actual, service: { ...actual.service, appendMutation: jest.fn() } };
});

const request = require('supertest');
const mongoose = require('mongoose');
const jwt = require('../helpers/session-token');
const app = require('../../app');
const repository = require('../../modules/campus/showcase.repository');
const campusRepo = require('../../modules/campus/campus.repository');
const entitlement = require('../../shared/lib/entitlement/entitlement.service');
const { resolveEntitlement } = require('../../shared/utils/entitlement');
const { clearShowcaseCache } = require('../../modules/campus/showcase.service');
const Campus = require('../../modules/campus/campus.model');

const ACTOR = '507f1f77bcf86cd799439011';
const A = '507f1f77bcf86cd799439012';
const ENV = { PORTAL_URL: process.env.PORTAL_URL, BRAND_NAME: process.env.BRAND_NAME };

const token = (role) => jwt.sign(
  { id: role === 'CAMPUS_MANAGER' ? A : ACTOR, role, ...(role === 'CAMPUS_MANAGER' ? { campusId: A } : {}) },
  process.env.JWT_SECRET, { issuer: 'school-management-app' },
);

/** Every key of a JSON value, recursively. */
const allKeys = (value) => (value && typeof value === 'object'
  ? Object.entries(value).flatMap(([key, child]) => [key, ...allKeys(child)])
  : []);

beforeEach(() => {
  jest.clearAllMocks();
  clearShowcaseCache();
  process.env.PORTAL_URL = 'https://admissions.example.edu';
  process.env.BRAND_NAME = 'Institut Horizon';
  repository.findConfig.mockResolvedValue(null);
  campusRepo.listActiveCampusesForShowcase.mockResolvedValue([{
    _id: new mongoose.Types.ObjectId(A), campus_name: 'Campus Alpha', campusSlug: 'alpha',
    campus_image: null, location: { city: 'Douala', country: 'Cameroon' },
  }]);
  campusRepo.countActiveCampuses.mockResolvedValue(1);
  entitlement.resolveForCampus.mockResolvedValue(resolveEntitlement({ plan: 'premium' }));
});

afterAll(() => {
  for (const [key, value] of Object.entries(ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('GET /api/campus/showcase', () => {
  test('anonymous visitors get a cacheable payload', async () => {
    const res = await request(app).get('/api/campus/showcase').query({ locale: 'fr' });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toMatch(/public/);
    expect(res.headers.vary ?? '').not.toMatch(/accept-language|authorization|cookie/i);
    expect(res.body.data).toMatchObject({ mode: 'full', locale: 'fr', institutionName: 'Institut Horizon' });
    expect(res.body.data.campuses[0].portal.url).toBe('https://admissions.example.edu/fr?slug=alpha#inscription');
  });

  test('never carries personal or contact data', async () => {
    const res = await request(app).get('/api/campus/showcase');
    const keys = allKeys(res.body.data);
    for (const forbidden of ['email', 'manager_name', 'manager_phone', 'password', 'entitlement', 'campusSlug', '_id']) {
      expect(keys).not.toContain(forbidden);
    }
    expect(JSON.stringify(res.body.data)).not.toMatch(/@/);
  });

  test('the answer does not depend on who asks — body and cache headers alike', async () => {
    const anonymous = await request(app).get('/api/campus/showcase').query({ locale: 'en' });
    const admin = await request(app).get('/api/campus/showcase').query({ locale: 'en' }).auth(token('ADMIN'), { type: 'bearer' });
    expect(admin.body.data).toEqual(anonymous.body.data);
    // A shared cache keys on the URL: an identity-dependent response must never be cacheable as public.
    expect(admin.headers['cache-control']).toBe(anonymous.headers['cache-control']);
    expect(admin.headers.vary ?? '').not.toMatch(/authorization|cookie/i);
  });

  test('a whole building behind one IP does not exhaust the general API budget', async () => {
    for (let i = 0; i < 110; i += 1) {
      expect((await request(app).get('/api/campus/showcase')).status).toBe(200);
    }
    jest.spyOn(Campus, 'find').mockReturnValue({
      select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; },
      lean: async () => [],
    });
    jest.spyOn(Campus, 'countDocuments').mockResolvedValue(0);
    expect((await request(app).get('/api/campus/all')).status).toBe(200);
  });

  test('an unreadable configuration is an error, not a default showcase', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    repository.findConfig.mockRejectedValue(new Error('db down'));
    const res = await request(app).get('/api/campus/showcase');
    expect(res.status).toBe(500);
    expect(res.headers['cache-control'] ?? '').not.toMatch(/public/);
    console.error.mockRestore();
  });

  test('a degraded answer is never stored by shared caches', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    campusRepo.listActiveCampusesForShowcase.mockRejectedValue(new Error('db blip'));
    const res = await request(app).get('/api/campus/showcase?locale=en');
    expect(res.status).toBe(200);
    expect(res.body.data.campuses).toEqual([]);
    expect(res.headers['cache-control']).toBe('no-store');
    console.error.mockRestore();
  });
});

describe('ADMIN showcase configuration', () => {
  test('requires authentication', async () => {
    expect((await request(app).get('/api/admin/showcase')).status).toBe(401);
    expect((await request(app).patch('/api/admin/showcase').send({ revision: 0, mode: 'login' })).status).toBe(401);
  });

  test.each(['DIRECTOR', 'CAMPUS_MANAGER', 'TEACHER', 'PARENT'])('%s may neither read nor change it', async (role) => {
    expect((await request(app).get('/api/admin/showcase').auth(token(role), { type: 'bearer' })).status).toBe(403);
    const patch = await request(app).patch('/api/admin/showcase').auth(token(role), { type: 'bearer' })
      .send({ revision: 0, mode: 'login' });
    expect(patch.status).toBe(403);
    expect(repository.saveConfig).not.toHaveBeenCalled();
  });

  test('ADMIN reads the configuration in force with its revision', async () => {
    const res = await request(app).get('/api/admin/showcase').auth(token('ADMIN'), { type: 'bearer' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ mode: 'full', revision: 0, sections: { figures: false } });
  });

  test('ADMIN saves a change', async () => {
    repository.saveConfig.mockImplementation(async ({ _id, fields }) => ({ _id, ...fields, revision: 1 }));
    const res = await request(app).patch('/api/admin/showcase').auth(token('ADMIN'), { type: 'bearer' })
      .send({ revision: 0, mode: 'institution' });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ mode: 'institution', revision: 1 });
  });

  test('an invalid change is a 400 listing each refused field', async () => {
    const res = await request(app).patch('/api/admin/showcase').auth(token('ADMIN'), { type: 'bearer' })
      .send({ revision: 0, mode: 'banner', colour: 'red' });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((error) => error.field).sort()).toEqual(['colour', 'mode']);
  });

  test('a stale revision is a 409 with a stable code', async () => {
    repository.findConfig.mockResolvedValue({ _id: new mongoose.Types.ObjectId(), mode: 'full', revision: 5 });
    const res = await request(app).patch('/api/admin/showcase').auth(token('ADMIN'), { type: 'bearer' })
      .send({ revision: 4, mode: 'login' });
    expect(res.status).toBe(409);
    expect(res.body.errors).toEqual({ code: 'SHOWCASE_REVISION_CONFLICT' });
  });
});

describe('POST /api/admin/showcase/preview', () => {
  const preview = (role, body, locale = 'fr') => {
    const call = request(app).post('/api/admin/showcase/preview').query({ locale }).send(body);
    return role ? call.auth(token(role), { type: 'bearer' }) : call;
  };

  test('requires an ADMIN session', async () => {
    expect((await preview(null, { revision: 0 })).status).toBe(401);
    for (const role of ['DIRECTOR', 'CAMPUS_MANAGER', 'PARENT']) {
      expect((await preview(role, { revision: 0 })).status).toBe(403);
    }
  });

  test('builds the public payload with the draft applied, through the public builder', async () => {
    const res = await preview('ADMIN', {
      revision: 0, mode: 'institution', sections: { faq: false },
      copy: { fr: { heroTitle: 'Bienvenue à Horizon' }, en: { closingTitle: 'Join us' }, de: { closingBody: 'Willkommen' } },
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      mode: 'institution', locale: 'fr', productName: null, sections: { faq: false },
      copy: { heroTitle: { text: 'Bienvenue à Horizon', locale: 'fr' } },
    });
    // The default locale (en) is the only fallback, and says where the text comes from.
    expect(res.body.data.copy.closingTitle).toEqual({ text: 'Join us', locale: 'en' });
    expect(res.body.data.copy.closingBody).toBeUndefined();
    expect(res.body.data.campuses[0].portal.url).toBe('https://admissions.example.edu/fr?slug=alpha#inscription');
  });

  test('writes, audits and caches nothing', async () => {
    const before = await request(app).get('/api/campus/showcase').query({ locale: 'fr' });
    clearShowcaseCache();
    expect((await preview('ADMIN', { revision: 0, mode: 'login' })).status).toBe(200);
    expect(repository.withTransaction).not.toHaveBeenCalled();
    expect(repository.saveConfig).not.toHaveBeenCalled();
    const after = await request(app).get('/api/campus/showcase').query({ locale: 'fr' });
    expect(after.body.data).toEqual(before.body.data);
    expect(after.body.data.mode).toBe('full');
  });

  test('an unchanged draft is a valid preview, even with a stale revision', async () => {
    repository.findConfig.mockResolvedValue({ _id: new mongoose.Types.ObjectId(), mode: 'institution', revision: 7 });
    const res = await preview('ADMIN', { revision: 3 });
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('institution');
  });

  test('an invalid draft is a 400 listing each refused field', async () => {
    const res = await preview('ADMIN', { revision: 0, mode: 'banner', copy: { fr: { heroTitle: 'x'.repeat(121) } } });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((error) => error.field).sort()).toEqual(['copy.fr.heroTitle', 'mode']);
  });
});
