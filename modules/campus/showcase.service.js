'use strict';

/**
 * @file showcase.service.js
 * @description Institution showcase: ADMIN configuration and the public payload
 *   behind the page at `/` (docs/architecture/INSTITUTION_SHOWCASE.md).
 *
 * The public payload is identical for every visitor of a given locale — no
 * identity is read — so it is cached in process and by HTTP caches. It never
 * carries personal data: campus identity is name, city, country and logo; the
 * optional figures are institution-wide totals, floored and suppressed below a
 * privacy floor.
 *
 * A failing secondary source (figures, campus list) degrades its own section
 * to empty; only an unreadable configuration fails the request. The SPA then
 * renders its minimal sign-in view, never the full showcase, so an
 * establishment that asked for the page to be removed never sees it reappear.
 */
const mongoose = require('mongoose');
const { isDeepStrictEqual } = require('node:util');

const repository = require('./showcase.repository');
const campusRepo = require('./campus.repository');
const { source, project } = require('./showcase.audit');
const { validateShowcasePatch } = require('./validations/showcase.schema');
const {
  SHOWCASE_MODE,
  SHOWCASE_SECTIONS,
  SHOWCASE_COPY_KEYS,
  SHOWCASE_FIGURES,
  FIGURE_FLOORS,
  SHOWCASE_CACHE_TTL_MS,
  SHOWCASE_DEGRADED_TTL_MS,
  SHOWCASE_MAX_CAMPUSES,
  SHOWCASE_LOCALES,
  SHOWCASE_DEFAULTS,
  SHOWCASE_ERRORS,
  SHOWCASE_OPERATION,
  PORTAL_LOCALES,
  PORTAL_ACTION,
} = require('./showcase.constants');
const { getInstitutionName, getProductName } = require('../../shared/configs/brand.config');
const { getPublicPortalBase } = require('../../shared/utils/referral');
const { toPublicUrl } = require('../../shared/utils/public-url');
const { FEATURE_STATES } = require('../../shared/constants/features.constants');

/** Lazy facades — campus is a hub; static requires would create cycles. */
const audit = () => require('../audit');
const studentSvc = () => require('../student').service;
const teacherSvc = () => require('../teacher').service;
const portalSvc = () => require('../public-portal').service;

// ── Effective configuration ──────────────────────────────────────────────────

/**
 * Persisted document (or null) → the complete configuration in force. Every
 * key is always present, so callers never re-implement defaults.
 * @param {object|null} doc
 */
function effectiveConfig(doc) {
  const sections = Object.fromEntries(SHOWCASE_SECTIONS.map((section) => [
    section, typeof doc?.sections?.[section] === 'boolean' ? doc.sections[section] : SHOWCASE_DEFAULTS.sections[section],
  ]));
  const copy = {};
  for (const locale of SHOWCASE_LOCALES) {
    const texts = Object.fromEntries(SHOWCASE_COPY_KEYS
      .map((key) => [key, doc?.copy?.[locale]?.[key]])
      .filter(([, text]) => typeof text === 'string' && text.trim()));
    if (Object.keys(texts).length) copy[locale] = texts;
  }
  return {
    mode:          doc?.mode ?? SHOWCASE_DEFAULTS.mode,
    sections,
    figureKeys:    SHOWCASE_FIGURES.filter((key) => (doc?.figureKeys ?? SHOWCASE_DEFAULTS.figureKeys).includes(key)),
    defaultLocale: doc?.defaultLocale ?? SHOWCASE_DEFAULTS.defaultLocale,
    copy,
    revision:      doc?.revision ?? SHOWCASE_DEFAULTS.revision,
    updatedAt:     doc?.updatedAt ?? SHOWCASE_DEFAULTS.updatedAt,
  };
}

/** Apply a validated patch to an effective configuration (pure). */
function applyPatch(current, patch) {
  const next = {
    ...current,
    sections: { ...current.sections, ...(patch.sections ?? {}) },
    copy: Object.fromEntries(Object.entries(current.copy).map(([locale, texts]) => [locale, { ...texts }])),
  };
  if (patch.mode !== undefined) next.mode = patch.mode;
  if (patch.defaultLocale !== undefined) next.defaultLocale = patch.defaultLocale;
  if (patch.figureKeys !== undefined) next.figureKeys = SHOWCASE_FIGURES.filter((key) => patch.figureKeys.includes(key));
  for (const [locale, texts] of Object.entries(patch.copy ?? {})) {
    const merged = { ...(next.copy[locale] ?? {}) };
    for (const [key, text] of Object.entries(texts)) {
      const value = typeof text === 'string' ? text.trim() : '';
      if (value) merged[key] = value;
      else delete merged[key];
    }
    if (Object.keys(merged).length) next.copy[locale] = merged;
    else delete next.copy[locale];
  }
  return next;
}

/** The persisted shape of an effective configuration. */
const persistable = (config) => ({
  mode: config.mode,
  sections: config.sections,
  figureKeys: config.figureKeys,
  defaultLocale: config.defaultLocale,
  copy: config.copy,
});

/** A stable 4xx error the controllers translate through the response helpers. */
const httpError = (statusCode, code, message, errors) =>
  Object.assign(new Error(message), { statusCode, code, ...(errors ? { errors } : {}) });

// ── Public payload cache ─────────────────────────────────────────────────────

/** locale → { expiresAt, promise } — the promise dedupes concurrent misses. */
const cache = new Map();

/** Drop every cached payload (after a change, and in tests). */
function clearShowcaseCache() {
  cache.clear();
}

// ── ADMIN configuration ──────────────────────────────────────────────────────

/** The configuration in force, with the revision an update must quote. */
async function getShowcaseConfig() {
  return effectiveConfig(await repository.findConfig());
}

/**
 * Validate and save an ADMIN change, recording it in the shared audit journal
 * in the same transaction. A no-op change writes nothing.
 *
 * @param {object} patch — request body (see validations/showcase.schema.js)
 * @param {{ id: string, role: string }} user — authenticated ADMIN
 * @returns {Promise<object>} the configuration in force after the call.
 * @throws {Error} statusCode 400 (validation) or 409 (stale revision).
 */
async function updateShowcaseConfig(patch, user) {
  const errors = validateShowcasePatch(patch);
  if (errors.length) throw httpError(400, SHOWCASE_ERRORS.VALIDATION, 'Invalid showcase settings.', errors);

  const { service: auditService, constants: { ACTION, ACTOR, SCOPE } } = audit();
  const conflict = () => httpError(409, SHOWCASE_ERRORS.REVISION_CONFLICT,
    'The showcase was changed by someone else. Reload it before saving again.');
  // Allocated outside the transaction so a retried callback keeps one identity.
  const newId = new mongoose.Types.ObjectId();
  let mutation;

  let result;
  try {
    result = await repository.withTransaction(async (session) => {
      const stored = await repository.findConfig({ session });
      const before = effectiveConfig(stored);
      if (before.revision !== patch.revision) throw conflict();

      const next = applyPatch(before, patch);
      if (isDeepStrictEqual(project(before), project(next))) return before;

      const entityId = stored?._id ?? newId;
      mutation ||= auditService.createMutation(source, {
        entityId, scope: SCOPE.GLOBAL, schoolCampus: null,
        operation: SHOWCASE_OPERATION.CONFIGURE, action: ACTION.CONFIGURE,
        actor: { kind: ACTOR.USER, id: user.id, role: user.role, source: SHOWCASE_OPERATION.CONFIGURE },
      });
      const saved = await repository.saveConfig({
        _id: entityId, expectedRevision: before.revision, fields: persistable(next), updatedBy: user.id,
      }, session);
      if (!saved) throw conflict();

      const after = effectiveConfig(saved);
      await auditService.appendMutation(mutation, { before: project(before), after: project(after), session });
      return after;
    });
  } catch (error) {
    // Two first-ever saves race on the singleton's unique key.
    if (error?.code === 11000) throw conflict();
    throw error;
  }

  clearShowcaseCache();
  return result;
}

// ── Public payload ───────────────────────────────────────────────────────────

/** A supported locale from a query value, case-insensitively; null otherwise. */
function normalizeLocale(value) {
  if (typeof value !== 'string') return null;
  const wanted = value.trim().toLowerCase();
  if (wanted === 'zh') return 'zh-CN';
  return SHOWCASE_LOCALES.find((locale) => locale.toLowerCase() === wanted) ?? null;
}

/**
 * Floor a headcount to two significant digits so a published figure is never
 * overstated nor exact enough to track; null below the privacy floor.
 * @returns {{ value: number, approximate: boolean }|null}
 */
function floorFigure(count, floor) {
  if (!Number.isFinite(count) || count < floor) return null;
  if (count < 100) return { value: count, approximate: false };
  const magnitude = 10 ** (Math.floor(Math.log10(count)) - 1);
  const value = Math.floor(count / magnitude) * magnitude;
  return { value, approximate: value < count };
}

/** Institution-wide figures selected by the operator, each floored. */
async function buildFigures(keys) {
  const counters = {
    students: () => studentSvc().countStudents({ status: 'active' }),
    teachers: () => teacherSvc().countTeachersByStatus({ status: 'active' }),
    campuses: () => campusRepo.countActiveCampuses(),
  };
  const entries = await Promise.all(keys.map(async (key) => [key, floorFigure(await counters[key](), FIGURE_FLOORS[key])]));
  const figures = Object.fromEntries(entries.filter(([, figure]) => figure));
  return Object.keys(figures).length ? figures : null;
}

/** Active campuses with their portal link, as the portal entitlement allows. */
async function buildCampuses(locale) {
  const campuses = await campusRepo.listActiveCampusesForShowcase(SHOWCASE_MAX_CAMPUSES);
  const portalBase = getPublicPortalBase();
  const portalLocale = PORTAL_LOCALES[locale];
  const states = await Promise.all(campuses.map((campus) => (
    portalBase && campus.campusSlug ? portalSvc().portalState(campus._id) : null
  )));

  return campuses.map((campus, index) => {
    const state = states[index];
    let portal = null;
    if (state === FEATURE_STATES.ENABLED || state === FEATURE_STATES.READ_ONLY) {
      const enroll = state === FEATURE_STATES.ENABLED;
      portal = {
        action: enroll ? PORTAL_ACTION.ENROLL : PORTAL_ACTION.VISIT,
        url: `${portalBase}/${portalLocale}?slug=${encodeURIComponent(campus.campusSlug)}${enroll ? '#inscription' : ''}`,
      };
    }
    return {
      name: campus.campus_name,
      city: campus.location?.city || null,
      country: campus.location?.country || null,
      logoUrl: toPublicUrl(campus.campus_image, { allowLoopbackHttp: false }),
      portal,
    };
  });
}

/**
 * Payloads built while a secondary source was failing. Kept out of the payload
 * itself (visitors never see the flag) and weakly held (no cleanup needed).
 */
const degradedPayloads = new WeakSet();

/** True when the payload was built with a section degraded to empty. */
const isDegradedShowcase = (payload) => degradedPayloads.has(payload);

/**
 * Resolve a degradable section, logging its failure instead of failing the page.
 * @param {{ degraded: boolean }} state — set when the fallback is used
 */
async function degrade(label, task, fallback, state) {
  try { return await task(); }
  catch (error) {
    console.error(`[showcase] ${label} unavailable:`, error.message);
    state.degraded = true;
    return fallback;
  }
}

/** Establishment-written text for a locale, falling back to the default locale. */
function resolveCopy(config, locale) {
  const copy = {};
  for (const key of SHOWCASE_COPY_KEYS) {
    for (const candidate of [locale, config.defaultLocale]) {
      const text = config.copy[candidate]?.[key];
      if (text) { copy[key] = { text, locale: candidate }; break; }
    }
  }
  return copy;
}

/**
 * Build the public payload for one normalized locale (uncached).
 * @param {string|null} requestedLocale
 * @param {object} [config] — effective configuration; the stored one by default
 */
async function buildPublicShowcase(requestedLocale, config) {
  config ??= effectiveConfig(await repository.findConfig());
  const locale = requestedLocale ?? config.defaultLocale;
  const base = { mode: config.mode, locale, institutionName: getInstitutionName() };

  if (config.mode === SHOWCASE_MODE.LOGIN) return base;

  const { sections } = config;
  const state = { degraded: false };
  const [campuses, figures] = await Promise.all([
    degrade('campuses', () => buildCampuses(locale), [], state),
    sections.figures && config.figureKeys.length
      ? degrade('figures', () => buildFigures(config.figureKeys), null, state)
      : null,
  ]);

  const payload = {
    ...base,
    // A single-campus establishment is presented under its campus name when
    // the deployment configured no institution name.
    institutionName: base.institutionName ?? (campuses.length === 1 ? campuses[0].name : null),
    productName: config.mode === SHOWCASE_MODE.FULL ? getProductName() : null,
    sections,
    copy: resolveCopy(config, locale),
    campuses: sections.campuses ? campuses : [],
    // The hero's enrollment action needs the portal links even when the
    // campus list itself is switched off.
    enrollment: campuses.filter((campus) => campus.portal?.action === PORTAL_ACTION.ENROLL)
      .map((campus) => ({ name: campus.name, url: campus.portal.url })),
    figures,
  };
  if (state.degraded) degradedPayloads.add(payload);
  return payload;
}

/**
 * Public payload for a locale query value, served from the in-process cache.
 * @param {unknown} localeQuery — raw `?locale=` value
 */
async function getPublicShowcase(localeQuery) {
  const locale = normalizeLocale(localeQuery);
  const key = locale ?? '*';
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expiresAt > now) return hit.promise;

  const entry = { expiresAt: now + SHOWCASE_CACHE_TTL_MS, promise: null };
  entry.promise = buildPublicShowcase(locale).then((payload) => {
    if (isDegradedShowcase(payload)) entry.expiresAt = now + SHOWCASE_DEGRADED_TTL_MS;
    return payload;
  });
  cache.set(key, entry);
  entry.promise.catch(() => { if (cache.get(key) === entry) cache.delete(key); });
  return entry.promise;
}

/**
 * ADMIN preview: the public payload the page WOULD serve with a draft change
 * applied, built by the same code as the real one and never stored or cached.
 * The revision is validated but not compared — a preview writes nothing.
 *
 * @param {object} patch — same body as an update (validations/showcase.schema.js)
 * @param {unknown} localeQuery — raw `?locale=` value
 * @throws {Error} statusCode 400 on an invalid draft.
 */
async function previewShowcase(patch, localeQuery) {
  const errors = validateShowcasePatch(patch, { requireChange: false });
  if (errors.length) throw httpError(400, SHOWCASE_ERRORS.VALIDATION, 'Invalid showcase settings.', errors);
  const draft = applyPatch(effectiveConfig(await repository.findConfig()), patch);
  return buildPublicShowcase(normalizeLocale(localeQuery), draft);
}

module.exports = {
  getShowcaseConfig,
  updateShowcaseConfig,
  previewShowcase,
  getPublicShowcase,
  isDegradedShowcase,
  clearShowcaseCache,
  // Exported for unit tests.
  effectiveConfig,
  applyPatch,
  floorFigure,
  normalizeLocale,
};
