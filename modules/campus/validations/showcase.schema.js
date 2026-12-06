'use strict';

/**
 * @file showcase.schema.js
 * @description Validation of an ADMIN showcase update (PATCH /api/admin/showcase).
 *
 * Body: {
 *   revision:       integer ≥ 0 — the revision the operator last read (required);
 *   mode?:          one of SHOWCASE_MODE;
 *   sections?:      { <section>: boolean };
 *   figureKeys?:    subset of SHOWCASE_FIGURES;
 *   defaultLocale?: one of the supported locales;
 *   copy?:          { <locale>: { <key>: string | null } } — null or '' clears a text.
 * }
 * Unknown keys are refused rather than ignored, so a client never believes a
 * setting was saved when it was dropped.
 */
const {
  SHOWCASE_MODE,
  SHOWCASE_SECTIONS,
  SHOWCASE_FIGURES,
  SHOWCASE_COPY_LIMITS,
  SHOWCASE_LOCALES,
} = require('../showcase.constants');

const TOP_LEVEL = Object.freeze(['revision', 'mode', 'sections', 'figureKeys', 'defaultLocale', 'copy']);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

/**
 * @param {unknown} body
 * @param {{ requireChange?: boolean }} [options] — a preview may quote the
 *   configuration unchanged; a save must change something.
 * @returns {Array<{ field: string, message: string }>} empty when valid.
 */
function validateShowcasePatch(body, { requireChange = true } = {}) {
  if (!isPlainObject(body)) return [{ field: 'body', message: 'Body must be an object.' }];
  const errors = [];
  const fail = (field, message) => errors.push({ field, message });

  for (const key of Object.keys(body)) {
    if (!TOP_LEVEL.includes(key)) fail(key, `${key} is not a showcase setting.`);
  }

  if (!Number.isInteger(body.revision) || body.revision < 0) {
    fail('revision', 'revision must be the non-negative integer last read from the server.');
  }

  if ('mode' in body && !Object.values(SHOWCASE_MODE).includes(body.mode)) {
    fail('mode', `mode must be one of: ${Object.values(SHOWCASE_MODE).join(', ')}.`);
  }

  if ('sections' in body) {
    if (!isPlainObject(body.sections)) fail('sections', 'sections must be an object.');
    else {
      for (const [section, value] of Object.entries(body.sections)) {
        if (!SHOWCASE_SECTIONS.includes(section)) fail(`sections.${section}`, `${section} is not a showcase section.`);
        else if (typeof value !== 'boolean') fail(`sections.${section}`, 'A section is switched on or off with a boolean.');
      }
    }
  }

  if ('figureKeys' in body) {
    const keys = body.figureKeys;
    if (!Array.isArray(keys) || keys.some((key) => !SHOWCASE_FIGURES.includes(key)) || new Set(keys).size !== keys.length) {
      fail('figureKeys', `figureKeys must list distinct values among: ${SHOWCASE_FIGURES.join(', ')}.`);
    }
  }

  if ('defaultLocale' in body && !SHOWCASE_LOCALES.includes(body.defaultLocale)) {
    fail('defaultLocale', `defaultLocale must be one of: ${SHOWCASE_LOCALES.join(', ')}.`);
  }

  if ('copy' in body) {
    if (!isPlainObject(body.copy)) fail('copy', 'copy must be an object keyed by locale.');
    else {
      for (const [locale, texts] of Object.entries(body.copy)) {
        if (!SHOWCASE_LOCALES.includes(locale)) { fail(`copy.${locale}`, `${locale} is not a supported locale.`); continue; }
        if (!isPlainObject(texts)) { fail(`copy.${locale}`, 'Each locale maps text keys to strings.'); continue; }
        for (const [key, text] of Object.entries(texts)) {
          const field = `copy.${locale}.${key}`;
          if (!Object.hasOwn(SHOWCASE_COPY_LIMITS, key)) fail(field, `${key} is not an editable text.`);
          else if (text !== null && typeof text !== 'string') fail(field, 'A text is a string, or null to clear it.');
          else if (typeof text === 'string' && text.trim().length > SHOWCASE_COPY_LIMITS[key]) {
            fail(field, `${key} must not exceed ${SHOWCASE_COPY_LIMITS[key]} characters.`);
          }
        }
      }
    }
  }

  if (requireChange && errors.length === 0 && Object.keys(body).length === 1) {
    fail('body', 'Provide at least one setting to change.');
  }
  return errors;
}

module.exports = { validateShowcasePatch };
