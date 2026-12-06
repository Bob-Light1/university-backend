'use strict';

/**
 * @file institution-showcase.model.js
 * @description The deployment's public showcase configuration — one document.
 *
 * Global by construction (CLAUDE.md §5): the showcase presents the
 * establishment, which is the deployment, not one campus. It carries no campus
 * path, no deletion marker (it is configuration, never deleted) and no
 * reference to a deletable entity. Written by ADMIN only, through
 * showcase.service, which records every change in the shared audit journal.
 */
const mongoose = require('mongoose');
const {
  SHOWCASE_MODE,
  SHOWCASE_SECTIONS,
  DEFAULT_SECTIONS,
  SHOWCASE_COPY_LIMITS,
  SHOWCASE_FIGURES,
  SHOWCASE_KEY,
  SHOWCASE_LOCALES,
  SHOWCASE_DEFAULTS,
} = require('../showcase.constants');

const { Schema } = mongoose;

/** One locale's establishment-written text; empty means "use the built-in copy". */
const copyLocaleSchema = new Schema(
  Object.fromEntries(Object.entries(SHOWCASE_COPY_LIMITS).map(([key, max]) => [key, {
    type: String, trim: true, maxlength: [max, `${key} must not exceed ${max} characters`],
  }])),
  { _id: false, strict: 'throw' },
);

const institutionShowcaseSchema = new Schema(
  {
    key: {
      type: String, enum: [SHOWCASE_KEY], default: SHOWCASE_KEY, required: true, immutable: true,
    },
    mode: {
      type: String, enum: Object.values(SHOWCASE_MODE), default: SHOWCASE_DEFAULTS.mode, required: true,
    },
    sections: new Schema(
      Object.fromEntries(SHOWCASE_SECTIONS.map((section) => [section, {
        type: Boolean, default: DEFAULT_SECTIONS[section],
      }])),
      { _id: false, strict: 'throw' },
    ),
    figureKeys: {
      type: [{ type: String, enum: SHOWCASE_FIGURES }],
      default: () => [...SHOWCASE_FIGURES],
    },
    defaultLocale: {
      type: String, enum: SHOWCASE_LOCALES, default: SHOWCASE_DEFAULTS.defaultLocale, required: true,
    },
    copy: new Schema(
      Object.fromEntries(SHOWCASE_LOCALES.map((locale) => [locale, { type: copyLocaleSchema, default: undefined }])),
      { _id: false, strict: 'throw' },
    ),
    revision: { type: Number, default: 0, min: 0, required: true },
    updatedBy: { type: Schema.Types.ObjectId, ref: 'Admin', default: null },
  },
  { timestamps: true, strict: 'throw', collection: 'institution_showcases' },
);

institutionShowcaseSchema.index({ key: 1 }, { unique: true, name: 'institution_showcase_singleton' });

module.exports = mongoose.models.InstitutionShowcase
  || mongoose.model('InstitutionShowcase', institutionShowcaseSchema);
