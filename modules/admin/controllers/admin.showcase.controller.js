'use strict';

/**
 * @file admin.showcase.controller.js
 * @description ADMIN configuration of the institution showcase (the public home).
 *
 * The showcase belongs to the deployment, not to a campus. Only ADMIN — the
 * platform operator — may change it: an establishment asks, the operator
 * applies, and every change lands in the shared audit journal. Persistence and
 * rules live in the campus module, reached through its facade.
 */
const {
  asyncHandler, sendSuccess, sendError, sendValidationError,
} = require('../../../shared/utils/response-helpers');

/** Lazy facade: campus is a hub module (see campus.service.js). */
const campusSvc = () => require('../../campus').service;

/**
 * @route   GET /api/admin/showcase
 * @desc    The showcase configuration in force, with the revision to quote on update.
 * @access  ADMIN
 */
const getShowcase = asyncHandler(async (_req, res) => {
  const config = await campusSvc().getShowcaseConfig();
  return sendSuccess(res, 200, 'Showcase configuration retrieved.', config);
});

/**
 * @route   PATCH /api/admin/showcase
 * @desc    Change mode, sections, published figures, default locale or texts.
 *          Body must quote the `revision` last read; a stale one answers 409.
 * @access  ADMIN
 */
const updateShowcase = asyncHandler(async (req, res) => {
  try {
    const config = await campusSvc().updateShowcaseConfig(req.body, { id: req.user.id, role: req.user.role });
    return sendSuccess(res, 200, 'Showcase configuration saved.', config);
  } catch (error) {
    if (error.statusCode === 400) return sendValidationError(res, error.errors);
    if (error.statusCode === 409) return sendError(res, 409, error.message, { code: error.code });
    throw error;
  }
});

/**
 * @route   POST /api/admin/showcase/preview?locale=
 * @desc    The public payload the home page would serve with this draft
 *          applied — same body as PATCH, nothing stored, audited or cached.
 *          Feeds the live preview of the configuration screen.
 * @access  ADMIN
 */
const previewShowcase = asyncHandler(async (req, res) => {
  try {
    const payload = await campusSvc().previewShowcase(req.body, req.query.locale);
    return sendSuccess(res, 200, 'Showcase preview built.', payload);
  } catch (error) {
    if (error.statusCode === 400) return sendValidationError(res, error.errors);
    throw error;
  }
});

module.exports = { getShowcase, updateShowcase, previewShowcase };
