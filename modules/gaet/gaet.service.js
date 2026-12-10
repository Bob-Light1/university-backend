/**
 * @file gaet.service.js
 * @description Public API of the GAET module for the rest of the application.
 *  (Architecture rule: other modules / server.js NEVER touch this module's
 *   models directly — see MODULAR_MONOLITH_MIGRATION.md §3.)
 *
 *  All persistence goes through gaet.repository (step 0 of the pre-Postgres prep).
 */

const gaetRepo = require('./gaet.repository');
const { VALUE_METRIC } = require('../../shared/constants/value-metrics.constants');
const { metric } = require('../../shared/utils/value-window');
const { shutdownQueue, heldConstraintIds } = require('./gaet.queue');

const ZOMBIE_THRESHOLD_MS = 15 * 60 * 1000; // 15 minutes

/**
 * Recovers zombie generation jobs (left in GENERATING after a server
 * crash/restart) and moves them to FAILED so the campus manager can cleanly
 * relaunch. Called by server.js at startup, once the MongoDB connection is
 * established, and every five minutes by the `gaet-zombie-sweep` cron: a boot-only
 * sweep left a claim younger than the threshold at the restart stuck until the
 * next one (course 12.4, finding ⑬).
 *
 * The constraints the queue still holds (queued or running) are excluded: a
 * periodic sweep meets live jobs, and a long queue can age a live claim past the
 * threshold. If the queue cannot answer, the sweep does not run.
 *
 * A recovery is logged here rather than by each caller: from the cron it is the
 * only trace that a generation was lost to a crash.
 *
 * @returns {Promise<number>} number of jobs recovered
 */
async function recoverZombieJobs() {
  const held = await heldConstraintIds();
  const recovered = await gaetRepo.recoverZombies(ZOMBIE_THRESHOLD_MS, held);
  if (recovered > 0) {
    console.warn(`⚠️  [GAET] Recovered ${recovered} zombie generation job(s) → FAILED.`);
  }
  return recovered;
}

/**
 * "Value delivered" metrics owned by this module (timetables published and the sessions they placed).
 * @param {{ campusId: string, windows: object }} params — windows from shared/utils/value-window
 * @returns {Promise<Array<{ key: string, module: string, value: number, previous: number }>>}
 */
async function measureValue({ campusId, windows }) {
  const { timetables, sessions } = await gaetRepo.measurePublishedInWindows(campusId, windows);
  return [
    metric(VALUE_METRIC.TIMETABLES_PUBLISHED, 'gaet', timetables),
    metric(VALUE_METRIC.SESSIONS_SCHEDULED, 'gaet', sessions),
  ];
}

module.exports = {
  measureValue,
  recoverZombieJobs,
  shutdownQueue,
};
