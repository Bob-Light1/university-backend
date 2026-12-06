'use strict';

/** @file announcement.service.js @description Announcement workflow and nightly maintenance facade. */
const { runExpiryJob } = require('./announcement.expiry.cron');
const repository = require('./announcement.repository');
const { VALUE_METRIC } = require('../../shared/constants/value-metrics.constants');
const { metric } = require('../../shared/utils/value-window');

/**
 * "Value delivered" metrics owned by this module (announcements published,
 * reads recorded — a lower bound, see the repository).
 * @param {{ campusId: string, windows: object }} params — windows from shared/utils/value-window
 * @returns {Promise<Array<{ key: string, module: string, value: number, previous: number }>>}
 */
async function measureValue({ campusId, windows }) {
  const [published, reads] = await Promise.all([
    repository.countPublishedInWindows(campusId, windows),
    repository.countReadsInWindows(campusId, windows),
  ]);
  return [
    metric(VALUE_METRIC.ANNOUNCEMENTS_PUBLISHED, 'announcement', published),
    metric(VALUE_METRIC.ANNOUNCEMENT_READS, 'announcement', reads),
  ];
}

module.exports = { runExpiryJob, measureValue, ...require('./announcement.mutation.service') };
