'use strict';

/**
 * @file campus.value.service.js
 * @description "Value delivered" report of one campus — what the platform did
 *   for it over a rolling period, against the period before
 *   (docs/architecture/INSTITUTION_SHOWCASE.md).
 *
 * The campus module only orchestrates: each source module measures its own
 * records behind its facade (`service.measureValue`), with its own campus and
 * deletion filters. Every figure is a count of records the platform holds.
 *
 * Entitlement: a metric whose module is `hidden` for the campus is omitted —
 * the report never advertises what the campus does not have. A `read_only`
 * module keeps its metrics: that history is real. The state is applied AFTER
 * the cache, so a change of offer shows at once.
 */

const campusRepo = require('./campus.repository');
const { buildWindows } = require('../../shared/utils/value-window');
const { VALUE_PERIODS } = require('../../shared/constants/value-metrics.constants');
const { FEATURE_STATES } = require('../../shared/constants/features.constants');
const { getFeatureState } = require('../../shared/utils/entitlement');

/** Lazy: the entitlement service and the source modules all reach back into campus. */
const entitlementSvc = () => require('../../shared/lib/entitlement').service;

/** Source modules, each measured through its public facade. */
const VALUE_SOURCES = Object.freeze({
  notification: () => require('../notification').service,
  finance: () => require('../finance').service,
  result: () => require('../result').service,
  student: () => require('../student').service,
  teacher: () => require('../teacher').service,
  document: () => require('../document').service,
  exam: () => require('../exam').service,
  gaet: () => require('../gaet').service,
  partner: () => require('../partner').service,
  announcement: () => require('../announcement').service,
});

/** Upper bound on cached reports; the oldest entry is dropped beyond it. */
const VALUE_CACHE_MAX = 2000;
/** campusId:period:windowEnd → Promise<measurement>. Window ends are hourly, so keys expire by themselves. */
const cache = new Map();

/** Drop every cached report (tests, and after a data repair). */
const clearValueCache = () => cache.clear();

/**
 * Measure every source in parallel. A failing source is reported as
 * unavailable rather than failing the whole report — and rather than reading as
 * a zero, which would be a figure nobody measured.
 */
async function measureSources(campusId, windows) {
  const names = Object.keys(VALUE_SOURCES);
  const settled = await Promise.allSettled(names.map((name) => VALUE_SOURCES[name]().measureValue({ campusId, windows })));
  const metrics = [];
  const unavailable = [];
  settled.forEach((outcome, index) => {
    if (outcome.status === 'fulfilled') metrics.push(...outcome.value);
    else {
      unavailable.push(names[index]);
      console.error(`[campus-value] source ${names[index]} unavailable:`, outcome.reason?.message);
    }
  });
  return { metrics, unavailable };
}

/** Cached measurement; an incomplete one is never cached, so the next request retries. */
function cachedMeasurement(campusId, period, windows) {
  const key = `${campusId}:${period}:${windows.current.to.getTime()}`;
  if (cache.has(key)) return cache.get(key);
  const pending = measureSources(campusId, windows).then((measurement) => {
    if (measurement.unavailable.length) cache.delete(key);
    return measurement;
  }, (error) => { cache.delete(key); throw error; });
  if (cache.size >= VALUE_CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, pending);
  return pending;
}

/** Effective module states for the campus; unreadable entitlement fails open (§4.3). */
async function moduleStates(campusId) {
  try {
    const resolved = await entitlementSvc().resolveForCampus(String(campusId));
    return (module) => getFeatureState(resolved, module);
  } catch {
    return () => FEATURE_STATES.ENABLED;
  }
}

/**
 * The value report of one campus. Access control is the caller's (controller).
 *
 * @param {string} campusId — validated ObjectId string
 * @param {string} period — a key of VALUE_PERIODS
 * @param {{ now?: Date }} [options]
 * @returns {Promise<object|null>} null when the campus does not exist
 */
async function getCampusValue(campusId, period, { now = new Date() } = {}) {
  const days = VALUE_PERIODS[period];
  if (!days) throw new Error(`getCampusValue: unknown period '${period}'`);

  const campus = await campusRepo.getCampusValueContext(campusId);
  if (!campus) return null;

  const windows = buildWindows(days, now);
  const [measurement, stateOf] = await Promise.all([
    cachedMeasurement(String(campusId), period, windows),
    moduleStates(campusId),
  ]);

  // The previous window is a fair comparison only if the campus existed for all of it.
  const comparable = Boolean(campus.createdAt) && campus.createdAt <= windows.previous.from;
  const metrics = measurement.metrics
    .map((row) => ({ ...row, state: stateOf(row.module), comparable }))
    .filter((row) => row.state !== FEATURE_STATES.HIDDEN);

  return {
    campus: { id: String(campus._id), name: campus.campus_name },
    period,
    window: windows.current,
    previousWindow: windows.previous,
    comparable,
    metrics,
    // A source the campus does not have is not a gap in its report.
    incomplete: measurement.unavailable.some((name) => stateOf(name) !== FEATURE_STATES.HIDDEN),
  };
}

module.exports = { getCampusValue, clearValueCache, VALUE_SOURCES };
