'use strict';

/**
 * @file showcase.constants.js
 * @description Frozen contract of the institution showcase — the public page at
 *   `/` that presents the establishment (docs/architecture/INSTITUTION_SHOWCASE.md).
 *
 * The frontend mirrors these values; the backend is the source of truth.
 */
const { SUPPORTED_LANGUAGES, DEFAULT_LOCALE } = require('../../shared/i18n/languages');

/**
 * Presentation mode, set by ADMIN only.
 *  - full        : establishment showcase, with a discreet "Powered by" product credit;
 *  - institution : establishment showcase, no product promotion anywhere;
 *  - login       : no showcase — `/` is the sign-in entry.
 */
const SHOWCASE_MODE = Object.freeze({ FULL: 'full', INSTITUTION: 'institution', LOGIN: 'login' });

/** Sections an operator may switch off. Order is the page order. */
const SHOWCASE_SECTIONS = Object.freeze(['figures', 'benefits', 'roles', 'campuses', 'trust', 'faq', 'closing']);

/** Sections shown on a fresh deployment. Figures publish headcounts: opt-in only. */
const DEFAULT_SECTIONS = Object.freeze(Object.fromEntries(
  SHOWCASE_SECTIONS.map((section) => [section, section !== 'figures']),
));

/**
 * Establishment-written text, per locale. Key → maximum length. Anything not
 * written falls back to the built-in translated copy of the SPA.
 */
const SHOWCASE_COPY_LIMITS = Object.freeze({
  heroTitle:    120,
  heroBody:     400,
  closingTitle: 120,
  closingBody:  300,
});
const SHOWCASE_COPY_KEYS = Object.freeze(Object.keys(SHOWCASE_COPY_LIMITS));

/** Institution-level live figures that may be published, once opted in. */
const SHOWCASE_FIGURES = Object.freeze(['students', 'teachers', 'campuses']);

/**
 * A figure below its floor is not published: a headcount of 12 identifies a
 * small institution's classes more than it advertises them. Multi-campus is
 * worth stating from two campuses on.
 */
const FIGURE_FLOORS = Object.freeze({ students: 50, teachers: 50, campuses: 2 });

/** Public payload freshness: in-process cache and HTTP cache directives. */
const SHOWCASE_CACHE_TTL_MS = 5 * 60 * 1000;
const SHOWCASE_CACHE_CONTROL = 'public, max-age=60, s-maxage=300, stale-while-revalidate=600';
/**
 * A payload built while a secondary source failed (campus list, figures) is
 * served, but kept briefly and never by shared caches: a database blip must not
 * hide the campuses and enrollment links for the full cache lifetime.
 */
const SHOWCASE_DEGRADED_TTL_MS = 15 * 1000;
const SHOWCASE_DEGRADED_CACHE_CONTROL = 'no-store';

/** At most this many campuses are listed publicly, sorted by name. */
const SHOWCASE_MAX_CAMPUSES = 60;

/**
 * Portal locales (brick 4) for each ERP locale. The portal has no Spanish,
 * Portuguese, Russian or Japanese catalog: English is the closest shared one.
 */
const PORTAL_LOCALES = Object.freeze({
  en: 'en', fr: 'fr', es: 'en', ar: 'ar', 'zh-CN': 'zh', de: 'de', pt: 'en', it: 'it', ru: 'en', ja: 'en',
});

/** What a campus card offers, from the campus' portal entitlement state. */
const PORTAL_ACTION = Object.freeze({ ENROLL: 'enroll', VISIT: 'visit' });

const SHOWCASE_ERRORS = Object.freeze({
  REVISION_CONFLICT: 'SHOWCASE_REVISION_CONFLICT',
  VALIDATION:        'SHOWCASE_VALIDATION',
});

/** Operation names recorded in the shared audit journal. */
const SHOWCASE_OPERATION = Object.freeze({ CONFIGURE: 'configure' });

/** The singleton's fixed business key. */
const SHOWCASE_KEY = 'institution';

/** Effective configuration of a deployment nobody has configured yet. */
const SHOWCASE_DEFAULTS = Object.freeze({
  mode:          SHOWCASE_MODE.FULL,
  sections:      DEFAULT_SECTIONS,
  figureKeys:    SHOWCASE_FIGURES,
  defaultLocale: DEFAULT_LOCALE,
  copy:          Object.freeze({}),
  revision:      0,
  updatedAt:     null,
});

module.exports = Object.freeze({
  SHOWCASE_MODE,
  SHOWCASE_SECTIONS,
  DEFAULT_SECTIONS,
  SHOWCASE_COPY_LIMITS,
  SHOWCASE_COPY_KEYS,
  SHOWCASE_FIGURES,
  FIGURE_FLOORS,
  SHOWCASE_CACHE_TTL_MS,
  SHOWCASE_CACHE_CONTROL,
  SHOWCASE_DEGRADED_TTL_MS,
  SHOWCASE_DEGRADED_CACHE_CONTROL,
  SHOWCASE_MAX_CAMPUSES,
  PORTAL_LOCALES,
  PORTAL_ACTION,
  SHOWCASE_ERRORS,
  SHOWCASE_OPERATION,
  SHOWCASE_KEY,
  SHOWCASE_DEFAULTS,
  SHOWCASE_LOCALES: SUPPORTED_LANGUAGES,
});
