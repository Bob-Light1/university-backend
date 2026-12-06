'use strict';

/**
 * @file campus.showcase.controller.js
 * @description Public read of the institution showcase (GET /api/campus/showcase).
 *
 * No identity is read on this route — not even optionally — so the response is
 * the same for every visitor of a locale and may be cached by any HTTP cache.
 * The locale comes only from the explicit `?locale=` query, never from
 * Accept-Language, so the cache key is the URL alone. An answer built while a
 * secondary source failed is sent `no-store`: shared caches never keep it.
 */
const { asyncHandler, sendSuccess } = require('../../../shared/utils/response-helpers');
const showcaseService = require('../showcase.service');
const { SHOWCASE_CACHE_CONTROL, SHOWCASE_DEGRADED_CACHE_CONTROL } = require('../showcase.constants');

/**
 * @route   GET /api/campus/showcase?locale=
 * @desc    Establishment presentation payload for the public home page.
 * @access  Public
 */
const getPublicShowcase = asyncHandler(async (req, res) => {
  const payload = await showcaseService.getPublicShowcase(req.query.locale);
  res.set('Cache-Control', showcaseService.isDegradedShowcase(payload) ? SHOWCASE_DEGRADED_CACHE_CONTROL : SHOWCASE_CACHE_CONTROL);
  return sendSuccess(res, 200, 'Showcase retrieved.', payload);
});

module.exports = { getPublicShowcase };
