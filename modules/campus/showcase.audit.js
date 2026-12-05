'use strict';

/**
 * @file showcase.audit.js
 * @description Audit-journal projection of the institution showcase.
 *
 * Every showcase change is published the moment it is saved, so every change is
 * journal-eligible. The journal stores scalars only: the mode and the locale as
 * enums, each section and published figure as a boolean, and every piece of
 * establishment-written text as REDACTED — the event records that a given
 * locale's given text changed, never the text itself.
 */
const { service: audit, constants: { TYPE } } = require('../audit');
const {
  SHOWCASE_MODE,
  SHOWCASE_SECTIONS,
  SHOWCASE_FIGURES,
  SHOWCASE_COPY_KEYS,
  SHOWCASE_LOCALES,
  SHOWCASE_OPERATION,
} = require('./showcase.constants');

const sectionField = (section) => `section_${section}`;
const figureField = (figure) => `figure_${figure}`;
const copyField = (locale, key) => `copy_${locale}_${key}`;

const FIELDS = Object.freeze({
  mode: { type: TYPE.ENUM, values: Object.values(SHOWCASE_MODE) },
  defaultLocale: { type: TYPE.ENUM, values: [...SHOWCASE_LOCALES] },
  ...Object.fromEntries(SHOWCASE_SECTIONS.map((section) => [sectionField(section), { type: TYPE.BOOLEAN }])),
  ...Object.fromEntries(SHOWCASE_FIGURES.map((figure) => [figureField(figure), { type: TYPE.BOOLEAN }])),
  ...Object.fromEntries(SHOWCASE_LOCALES.flatMap((locale) =>
    SHOWCASE_COPY_KEYS.map((key) => [copyField(locale, key), { type: TYPE.REDACTED }]))),
});

const source = audit.defineSource({
  entityType: 'InstitutionShowcase',
  operations: Object.values(SHOWCASE_OPERATION),
  fields: FIELDS,
});

/**
 * Project an effective configuration (persisted or default) onto journal fields.
 * A text that is not written is absent, so writing it the first time reads as an
 * addition and clearing it as a removal.
 * @param {object} config — the effective configuration (see showcase.service).
 * @returns {object}
 */
function project(config) {
  const result = { mode: config.mode, defaultLocale: config.defaultLocale };
  for (const section of SHOWCASE_SECTIONS) result[sectionField(section)] = config.sections[section] === true;
  for (const figure of SHOWCASE_FIGURES) result[figureField(figure)] = config.figureKeys.includes(figure);
  for (const locale of SHOWCASE_LOCALES) {
    for (const key of SHOWCASE_COPY_KEYS) {
      const text = config.copy?.[locale]?.[key];
      if (text) result[copyField(locale, key)] = text;
    }
  }
  return result;
}

module.exports = { source, project, FIELDS };
