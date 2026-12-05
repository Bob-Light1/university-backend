'use strict';

/**
 * @file campus.value.controller.js
 * @description GET /api/campus/:campusId/value — the "value delivered" report
 *   (docs/architecture/INSTITUTION_SHOWCASE.md).
 */

const {
  sendSuccess, sendForbidden, sendNotFound, sendValidationError, asyncHandler,
} = require('../../../shared/utils/response-helpers');
const { isValidObjectId, canAccessCampus } = require('../../../shared/utils/validation-helpers');
const { VALUE_PERIODS, DEFAULT_VALUE_PERIOD } = require('../../../shared/constants/value-metrics.constants');
const { getCampusValue } = require('../campus.value.service');

/**
 * @route   GET /api/campus/:campusId/value?period=30d|90d|365d
 * @access  ADMIN, DIRECTOR (any campus) · CAMPUS_MANAGER (own campus only)
 */
const getCampusValueReport = asyncHandler(async (req, res) => {
  const { campusId } = req.params;
  const period = req.query.period ?? DEFAULT_VALUE_PERIOD;

  const errors = [];
  if (!isValidObjectId(campusId)) errors.push({ field: 'campusId', message: 'Invalid campus id' });
  if (typeof period !== 'string' || !Object.hasOwn(VALUE_PERIODS, period)) {
    errors.push({ field: 'period', message: `period must be one of: ${Object.keys(VALUE_PERIODS).join(', ')}` });
  }
  if (errors.length) return sendValidationError(res, errors);

  // The id in the URL is checked against the token, never trusted on its own (CLAUDE.md §2).
  if (!canAccessCampus(req.user, campusId)) {
    return sendForbidden(res, 'You can only view the value report of your own campus');
  }

  const report = await getCampusValue(campusId, period);
  if (!report) return sendNotFound(res, 'Campus');
  return sendSuccess(res, 200, 'OK', report);
});

module.exports = { getCampusValueReport };
