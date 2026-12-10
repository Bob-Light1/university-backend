'use strict';

/**
 * @file mandatory-middleware.js
 * @description Marks a schema hook as one a caller cannot switch off.
 *
 * Since Mongoose 9.2 every operation accepts `{ middleware: false }` (or
 * `{ middleware: { pre: false } }`), which skips all application middleware and
 * keeps only Mongoose's own. A guard that refuses a mutation would be skipped with
 * it, so an immutable ledger would accept a deletion simply because the caller asked
 * for no middleware. Mongoose recognises its own middleware by the registered symbol
 * below and runs a function carrying it even when the caller opts out.
 *
 * The symbol is a Mongoose convention rather than a documented API, which is why the
 * guards' own tests issue each refused operation with `{ middleware: false }` against
 * the installed Mongoose: if the convention changes, they fail.
 *
 * Mongoose also drops built-in middleware for a hook whose method the schema
 * overrides in `schema.methods`; a guarded schema must not override the guarded method.
 */

const BUILT_IN_MIDDLEWARE = Symbol.for('mongoose:built-in-middleware');

/**
 * Returns `fn`, marked so that `{ middleware: false }` does not skip it.
 *
 * @template {Function} T
 * @param {T} fn Pre or post hook body.
 * @returns {T}
 */
const mandatory = (fn) => {
  fn[BUILT_IN_MIDDLEWARE] = true;
  return fn;
};

module.exports = { mandatory };
