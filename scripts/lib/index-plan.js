'use strict';

/**
 * @file index-plan.js
 * @description Expand-only index planning shared by the `prepare-*` scripts.
 *
 * Inspection never creates a namespace; a conflicting installed definition
 * (same name or same keys with different options) or an unexpected TTL stops
 * the preparation for human review instead of being replaced.
 */
const { isDeepStrictEqual } = require('node:util');

/** Read installed indexes without creating a namespace during inspection. */
async function listIndexes(collection) {
  try { return await collection.listIndexes().toArray(); }
  catch (error) { if (error.code === 26) return []; throw error; }
}

/**
 * The declared indexes still missing from `installed`.
 * @param {Array<object>} installed — from listIndexes()
 * @param {Array<[object, object]>} declared — `[key, options]` pairs, as `schema.indexes()` returns them
 * @param {string} label — what is being prepared, for the refusal message
 * @returns {Array<object>} `{ key, ...options }` per missing index
 */
function planIndexes(installed, declared, label) {
  if (installed.some((index) => index.expireAfterSeconds !== undefined)) {
    throw new Error(`Unexpected ${label} TTL; review before preparation.`);
  }
  const missing = [];
  for (const [key, options] of declared) {
    const matches = installed.filter((index) => index.name === options.name
      || isDeepStrictEqual(Object.entries(index.key), Object.entries(key)));
    if (matches.some((index) => !isDeepStrictEqual(Object.entries(index.key), Object.entries(key))
      || Boolean(index.unique) !== Boolean(options.unique) || index.sparse || index.partialFilterExpression
      || index.collation || index.hidden)) {
      throw new Error(`Conflicting ${label} index; review before preparation.`);
    }
    if (!matches.length) missing.push({ key, ...options });
  }
  return missing;
}

/**
 * Plan, and with `apply` create, the declared indexes of one collection.
 * @returns {Promise<string[]>} names of the indexes that were missing.
 */
async function prepareIndexes({ collection, declared, label, apply }) {
  const planned = planIndexes(await listIndexes(collection), declared, label);
  if (apply && planned.length) {
    await collection.createIndexes(planned.map(({ background: _background, ...index }) => index));
    if (planIndexes(await listIndexes(collection), declared, label).length) {
      throw new Error(`${label} indexes remain incomplete.`);
    }
  }
  return planned.map((index) => index.name);
}

module.exports = { listIndexes, planIndexes, prepareIndexes };
