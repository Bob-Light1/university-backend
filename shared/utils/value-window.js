'use strict';

/**
 * @file value-window.js
 * @description Rolling UTC windows and windowed counts for the "value
 *   delivered" report. Shared by the source modules' `measureValue()` so every
 *   metric is measured over exactly the same interval.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/**
 * The current window and the one before it, both `days` long, ending at the
 * start of the current UTC hour. Aligning on the hour makes two requests in the
 * same hour measure the same interval, which is what lets the report be cached.
 *
 * @param {number} days
 * @param {Date} [now]
 * @returns {{ current: { from: Date, to: Date }, previous: { from: Date, to: Date } }}
 */
function buildWindows(days, now = new Date()) {
  if (!Number.isInteger(days) || days <= 0) throw new Error('buildWindows: days must be a positive integer');
  const to = new Date(Math.floor(now.getTime() / HOUR_MS) * HOUR_MS);
  const from = new Date(to.getTime() - days * DAY_MS);
  return Object.freeze({
    current: Object.freeze({ from, to }),
    previous: Object.freeze({ from: new Date(from.getTime() - days * DAY_MS), to: from }),
  });
}

/** `{ $gte, $lt }` for one window — half-open, so adjacent windows never share a record. */
const inWindow = ({ from, to }) => ({ $gte: from, $lt: to });

/**
 * Count the documents matching `filter` whose `dateField` falls in each window.
 * Both counts run in parallel.
 *
 * @param {import('mongoose').Model} Model
 * @param {object} filter — already campus-scoped and deletion-filtered by the caller
 * @param {string} dateField
 * @param {ReturnType<typeof buildWindows>} windows
 * @returns {Promise<{ value: number, previous: number }>}
 */
async function countInWindows(Model, filter, dateField, windows) {
  const [value, previous] = await Promise.all([windows.current, windows.previous]
    .map((window) => Model.countDocuments({ ...filter, [dateField]: inWindow(window) })));
  return { value, previous };
}

/**
 * One metric row, attributed to the entitlement module that governs it.
 * @returns {{ key: string, module: string, value: number, previous: number }}
 */
const metric = (key, module, counts) => ({ key, module, value: counts.value, previous: counts.previous });

module.exports = { buildWindows, inWindow, countInWindows, metric, DAY_MS };
