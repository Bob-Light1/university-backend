'use strict';

/**
 * @file showcase.service.test.js
 * @description Institution showcase rules: effective configuration, patching,
 *   public payload (modes, locales, portal links, figures), cache and
 *   degradation. Persistence and neighbouring facades are mocked; the real
 *   transaction and audit append are exercised by tests/fixtures/showcase.journey.js.
 */
jest.mock('../../modules/campus/showcase.repository', () => ({
  findConfig: jest.fn(),
  withTransaction: jest.fn(async (callback) => callback({ fake: 'session' })),
  saveConfig: jest.fn(),
}));
jest.mock('../../modules/campus/campus.repository', () => ({
  listActiveCampusesForShowcase: jest.fn(),
  countActiveCampuses: jest.fn(),
}));
jest.mock('../../modules/student', () => ({ service: { countStudents: jest.fn() } }));
jest.mock('../../modules/teacher', () => ({ service: { countTeachersByStatus: jest.fn() } }));
jest.mock('../../modules/public-portal', () => ({ service: { portalState: jest.fn() } }));
jest.mock('../../modules/audit', () => {
  const actual = jest.requireActual('../../modules/audit');
  return { ...actual, service: { ...actual.service, createMutation: jest.fn(() => ({})), appendMutation: jest.fn() } };
});

const mongoose = require('mongoose');
const repository = require('../../modules/campus/showcase.repository');
const campusRepo = require('../../modules/campus/campus.repository');
const { service: students } = require('../../modules/student');
const { service: teachers } = require('../../modules/teacher');
const { service: portal } = require('../../modules/public-portal');
const { service: audit } = require('../../modules/audit');
const showcase = require('../../modules/campus/showcase.service');
const {
  SHOWCASE_MODE, SHOWCASE_SECTIONS, SHOWCASE_CACHE_CONTROL, SHOWCASE_CACHE_TTL_MS, SHOWCASE_DEGRADED_TTL_MS,
} = require('../../modules/campus/showcase.constants');

const ENV = { BRAND_NAME: process.env.BRAND_NAME, PORTAL_URL: process.env.PORTAL_URL, NODE_ENV: process.env.NODE_ENV };
const ADMIN = { id: '507f1f77bcf86cd799439011', role: 'ADMIN' };
const campusA = { _id: new mongoose.Types.ObjectId(), campus_name: 'Campus Alpha', campusSlug: 'alpha', campus_image: 'https://cdn.example.edu/a.png', location: { city: 'Douala', country: 'Cameroon' } };
const campusB = { _id: new mongoose.Types.ObjectId(), campus_name: 'Campus Beta', campusSlug: 'beta', campus_image: 'http://tracker.example.com/p.gif', location: { city: 'Yaoundé', country: 'Cameroon' } };
const campusC = { _id: new mongoose.Types.ObjectId(), campus_name: 'Campus Gamma', campusSlug: null, campus_image: null, location: {} };

beforeEach(() => {
  jest.clearAllMocks();
  showcase.clearShowcaseCache();
  process.env.BRAND_NAME = 'Institut Horizon';
  process.env.PORTAL_URL = 'https://admissions.example.edu';
  process.env.NODE_ENV = 'production';
  repository.findConfig.mockResolvedValue(null);
  campusRepo.listActiveCampusesForShowcase.mockResolvedValue([campusA, campusB, campusC]);
  campusRepo.countActiveCampuses.mockResolvedValue(3);
  students.countStudents.mockResolvedValue(1248);
  teachers.countTeachersByStatus.mockResolvedValue(87);
  portal.portalState.mockImplementation(async (id) => (String(id) === String(campusA._id) ? 'enabled' : 'read_only'));
});

afterAll(() => {
  for (const [key, value] of Object.entries(ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('effectiveConfig', () => {
  test('a deployment nobody configured gets the full showcase without figures', () => {
    const config = showcase.effectiveConfig(null);
    expect(config.mode).toBe(SHOWCASE_MODE.FULL);
    expect(config.sections.figures).toBe(false);
    for (const section of SHOWCASE_SECTIONS.filter((s) => s !== 'figures')) expect(config.sections[section]).toBe(true);
    expect(config.revision).toBe(0);
    expect(config.copy).toEqual({});
  });

  test('blank texts are not part of the configuration', () => {
    const config = showcase.effectiveConfig({ copy: { fr: { heroTitle: '   ', heroBody: 'Bienvenue' } } });
    expect(config.copy).toEqual({ fr: { heroBody: 'Bienvenue' } });
  });
});

describe('applyPatch', () => {
  test('merges sections and texts, trims, and clears a text with null or blank', () => {
    const current = showcase.effectiveConfig({ copy: { fr: { heroTitle: 'Ancien', heroBody: 'Garder' } } });
    const next = showcase.applyPatch(current, {
      sections: { faq: false },
      copy: { fr: { heroTitle: null }, en: { heroTitle: '  Welcome  ', heroBody: '' } },
    });
    expect(next.sections.faq).toBe(false);
    expect(next.sections.trust).toBe(true);
    expect(next.copy).toEqual({ fr: { heroBody: 'Garder' }, en: { heroTitle: 'Welcome' } });
    expect(current.copy.fr.heroTitle).toBe('Ancien');
  });

  test('figure keys keep the canonical order', () => {
    const next = showcase.applyPatch(showcase.effectiveConfig(null), { figureKeys: ['campuses', 'students'] });
    expect(next.figureKeys).toEqual(['students', 'campuses']);
  });
});

describe('floorFigure', () => {
  test.each([
    [49, 50, null],
    [50, 50, { value: 50, approximate: false }],
    [87, 50, { value: 87, approximate: false }],
    [1248, 50, { value: 1200, approximate: true }],
    [1200, 50, { value: 1200, approximate: false }],
    [98765, 50, { value: 98000, approximate: true }],
  ])('%i with floor %i → %j', (count, floor, expected) => {
    expect(showcase.floorFigure(count, floor)).toEqual(expected);
  });

  test('a published figure is never larger than the real count', () => {
    for (let count = 50; count < 20000; count += 37) {
      expect(showcase.floorFigure(count, 50).value).toBeLessThanOrEqual(count);
    }
  });
});

describe('normalizeLocale', () => {
  test.each([['fr', 'fr'], ['ZH-cn', 'zh-CN'], ['zh', 'zh-CN'], ['xx', null], [undefined, null], [['fr'], null]])(
    '%p → %p', (input, expected) => expect(showcase.normalizeLocale(input)).toBe(expected),
  );
});

describe('getPublicShowcase', () => {
  test('lists active campuses with links matching each portal state, never an unsafe logo', async () => {
    const payload = await showcase.getPublicShowcase('fr');
    expect(payload.institutionName).toBe('Institut Horizon');
    expect(payload.productName).toBeTruthy();
    const [alpha, beta, gamma] = payload.campuses;
    expect(alpha.portal).toEqual({ action: 'enroll', url: 'https://admissions.example.edu/fr?slug=alpha#inscription' });
    expect(beta.portal).toEqual({ action: 'visit', url: 'https://admissions.example.edu/fr?slug=beta' });
    expect(gamma.portal).toBeNull();
    expect(alpha.logoUrl).toBe('https://cdn.example.edu/a.png');
    expect(beta.logoUrl).toBeNull();
    expect(payload.enrollment).toEqual([{ name: 'Campus Alpha', url: alpha.portal.url }]);
    expect(portal.portalState).toHaveBeenCalledTimes(2);
  });

  test('a hidden portal publishes no link', async () => {
    portal.portalState.mockResolvedValue('hidden');
    const payload = await showcase.getPublicShowcase('fr');
    expect(payload.campuses.every((campus) => campus.portal === null)).toBe(true);
    expect(payload.enrollment).toEqual([]);
  });

  test('no portal origin in production → no link at all, never localhost', async () => {
    delete process.env.PORTAL_URL;
    const payload = await showcase.getPublicShowcase('fr');
    expect(JSON.stringify(payload)).not.toMatch(/localhost/);
    expect(payload.campuses.every((campus) => campus.portal === null)).toBe(true);
    expect(portal.portalState).not.toHaveBeenCalled();
  });

  test('portal links use the portal locale closest to the visitor locale', async () => {
    const payload = await showcase.getPublicShowcase('ja');
    expect(payload.campuses[0].portal.url).toBe('https://admissions.example.edu/en?slug=alpha#inscription');
    expect((await showcase.getPublicShowcase('zh-CN')).campuses[0].portal.url).toContain('/zh?slug=alpha');
  });

  test('figures are off by default and never computed', async () => {
    const payload = await showcase.getPublicShowcase('en');
    expect(payload.figures).toBeNull();
    expect(students.countStudents).not.toHaveBeenCalled();
    expect(teachers.countTeachersByStatus).not.toHaveBeenCalled();
  });

  test('opted-in figures count active people only, floored and suppressed below the floor', async () => {
    repository.findConfig.mockResolvedValue({ sections: { figures: true }, figureKeys: ['students', 'teachers', 'campuses'] });
    teachers.countTeachersByStatus.mockResolvedValue(12);
    const payload = await showcase.getPublicShowcase('en');
    expect(students.countStudents).toHaveBeenCalledWith({ status: 'active' });
    expect(teachers.countTeachersByStatus).toHaveBeenCalledWith({ status: 'active' });
    expect(payload.figures).toEqual({ students: { value: 1200, approximate: true }, campuses: { value: 3, approximate: false } });
  });

  test('establishment text falls back to the default locale and says which locale it is in', async () => {
    repository.findConfig.mockResolvedValue({
      defaultLocale: 'fr',
      copy: { fr: { heroTitle: 'Bienvenue', closingTitle: 'À bientôt' }, en: { heroTitle: 'Welcome' } },
    });
    const english = await showcase.getPublicShowcase('en');
    expect(english.copy).toEqual({
      heroTitle: { text: 'Welcome', locale: 'en' },
      closingTitle: { text: 'À bientôt', locale: 'fr' },
    });
    const unknown = await showcase.getPublicShowcase('xx');
    expect(unknown.locale).toBe('fr');
  });

  test('login mode publishes nothing beyond the mode, locale and institution name', async () => {
    repository.findConfig.mockResolvedValue({ mode: SHOWCASE_MODE.LOGIN, copy: { en: { heroTitle: 'Hidden' } } });
    const payload = await showcase.getPublicShowcase('en');
    expect(payload).toEqual({ mode: 'login', locale: 'en', institutionName: 'Institut Horizon' });
    expect(campusRepo.listActiveCampusesForShowcase).not.toHaveBeenCalled();
  });

  test('institution mode carries no product name', async () => {
    repository.findConfig.mockResolvedValue({ mode: SHOWCASE_MODE.INSTITUTION });
    expect((await showcase.getPublicShowcase('en')).productName).toBeNull();
  });

  test('without a configured name, a single-campus establishment is named after its campus', async () => {
    delete process.env.BRAND_NAME;
    campusRepo.listActiveCampusesForShowcase.mockResolvedValue([campusA]);
    expect((await showcase.getPublicShowcase('en')).institutionName).toBe('Campus Alpha');
    showcase.clearShowcaseCache();
    campusRepo.listActiveCampusesForShowcase.mockResolvedValue([campusA, campusB]);
    expect((await showcase.getPublicShowcase('en')).institutionName).toBeNull();
  });

  test('a campus list switched off still feeds the enrollment action', async () => {
    repository.findConfig.mockResolvedValue({ sections: { campuses: false } });
    const payload = await showcase.getPublicShowcase('en');
    expect(payload.campuses).toEqual([]);
    expect(payload.enrollment).toHaveLength(1);
  });

  test('a failing secondary source degrades its section, not the page', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    repository.findConfig.mockResolvedValue({ sections: { figures: true } });
    campusRepo.listActiveCampusesForShowcase.mockRejectedValue(new Error('boom'));
    students.countStudents.mockRejectedValue(new Error('boom'));
    const payload = await showcase.getPublicShowcase('en');
    expect(payload.campuses).toEqual([]);
    expect(payload.figures).toBeNull();
    console.error.mockRestore();
  });

  test('a degraded payload is cached only briefly: the section comes back on its own', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const now = jest.spyOn(Date, 'now').mockReturnValue(1_000_000);
    campusRepo.listActiveCampusesForShowcase.mockRejectedValueOnce(new Error('db blip'));
    const degraded = await showcase.getPublicShowcase('en');
    expect(degraded.campuses).toEqual([]);
    expect(showcase.isDegradedShowcase(degraded)).toBe(true);
    // Still served from cache for a moment, so a failing source is not hammered…
    now.mockReturnValue(1_000_000 + SHOWCASE_DEGRADED_TTL_MS - 1);
    expect((await showcase.getPublicShowcase('en')).campuses).toEqual([]);
    // …then rebuilt long before the normal lifetime of a healthy payload.
    now.mockReturnValue(1_000_000 + SHOWCASE_DEGRADED_TTL_MS + 1);
    const healed = await showcase.getPublicShowcase('en');
    expect(healed.campuses).toHaveLength(3);
    expect(showcase.isDegradedShowcase(healed)).toBe(false);
    expect(SHOWCASE_DEGRADED_TTL_MS).toBeLessThan(SHOWCASE_CACHE_TTL_MS);
    now.mockRestore();
    console.error.mockRestore();
  });

  test('an unreadable configuration fails the request and is not cached', async () => {
    repository.findConfig.mockRejectedValueOnce(new Error('db down'));
    await expect(showcase.getPublicShowcase('en')).rejects.toThrow('db down');
    await expect(showcase.getPublicShowcase('en')).resolves.toMatchObject({ mode: 'full' });
  });

  test('payloads are cached per locale and concurrent misses share one build', async () => {
    await Promise.all([showcase.getPublicShowcase('en'), showcase.getPublicShowcase('EN'), showcase.getPublicShowcase('en')]);
    await showcase.getPublicShowcase('fr');
    expect(repository.findConfig).toHaveBeenCalledTimes(2);
  });

  test('cache directives allow shared caches', () => {
    expect(SHOWCASE_CACHE_CONTROL).toMatch(/public/);
    expect(SHOWCASE_CACHE_CONTROL).toMatch(/s-maxage=\d+/);
  });
});

describe('updateShowcaseConfig', () => {
  const saved = (fields, revision) => ({ _id: new mongoose.Types.ObjectId(), revision, ...fields });

  test('refuses an invalid patch before touching the database', async () => {
    await expect(showcase.updateShowcaseConfig({ revision: 0, mode: 'banner' }, ADMIN))
      .rejects.toMatchObject({ statusCode: 400, errors: [expect.objectContaining({ field: 'mode' })] });
    expect(repository.withTransaction).not.toHaveBeenCalled();
  });

  test('refuses a stale revision with 409', async () => {
    repository.findConfig.mockResolvedValue(saved({ mode: 'full' }, 4));
    await expect(showcase.updateShowcaseConfig({ revision: 3, mode: 'login' }, ADMIN))
      .rejects.toMatchObject({ statusCode: 409, code: 'SHOWCASE_REVISION_CONFLICT' });
    expect(repository.saveConfig).not.toHaveBeenCalled();
  });

  test('a lost optimistic write (no document matched) is a 409', async () => {
    repository.saveConfig.mockResolvedValue(null);
    await expect(showcase.updateShowcaseConfig({ revision: 0, mode: 'login' }, ADMIN))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  test('two first saves racing on the singleton key end in 409, not 500', async () => {
    repository.saveConfig.mockRejectedValue(Object.assign(new Error('E11000'), { code: 11000 }));
    await expect(showcase.updateShowcaseConfig({ revision: 0, mode: 'login' }, ADMIN))
      .rejects.toMatchObject({ statusCode: 409 });
  });

  test('saves, audits in the same transaction and invalidates the public cache', async () => {
    await showcase.getPublicShowcase('en');
    repository.saveConfig.mockImplementation(async ({ _id, fields }) => saved({ ...fields, _id }, 1));
    const result = await showcase.updateShowcaseConfig({ revision: 0, mode: 'institution' }, ADMIN);
    expect(result).toMatchObject({ mode: 'institution', revision: 1 });

    const [saveArgs, session] = repository.saveConfig.mock.calls[0];
    expect(saveArgs).toMatchObject({ expectedRevision: 0, updatedBy: ADMIN.id });
    expect(session).toEqual({ fake: 'session' });
    const [, metadata] = audit.createMutation.mock.calls[0];
    expect(metadata).toMatchObject({ scope: 'global', schoolCampus: null, action: 'configure', operation: 'configure' });
    expect(metadata.actor).toEqual({ kind: 'user', id: ADMIN.id, role: 'ADMIN', source: 'configure' });
    const [, { before, after, session: auditSession }] = audit.appendMutation.mock.calls[0];
    expect(before.mode).toBe('full');
    expect(after.mode).toBe('institution');
    expect(auditSession).toBe(session);

    repository.findConfig.mockResolvedValue(saved({ mode: 'institution' }, 1));
    expect((await showcase.getPublicShowcase('en')).productName).toBeNull();
  });

  test('a change that changes nothing writes nothing and records nothing', async () => {
    repository.findConfig.mockResolvedValue(saved({ mode: 'full' }, 2));
    const result = await showcase.updateShowcaseConfig({ revision: 2, mode: 'full' }, ADMIN);
    expect(result.revision).toBe(2);
    expect(repository.saveConfig).not.toHaveBeenCalled();
    expect(audit.appendMutation).not.toHaveBeenCalled();
  });
});
