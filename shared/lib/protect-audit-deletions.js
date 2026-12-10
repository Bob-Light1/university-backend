'use strict';

/**
 * @file protect-audit-deletions.js
 * @description Protects permanent audit history through Mongoose deletion middleware.
 * Every guard is mandatory (`mandatory-middleware.js`): a caller passing
 * `{ middleware: false }` does not switch it off.
 */

const { mandatory } = require('./mandatory-middleware');

/**
 * Installs query, document and whole-batch deletion guards before model compilation.
 * Existing insertion and update behavior is deliberately preserved.
 *
 * @param {import('mongoose').Schema} schema
 * @param {{ errorFactory?: Function }} [options] Optional domain-specific deletion error.
 * @returns {void}
 */
const protectAuditDeletions = (schema, options = {}) => {
  const deletionError = options.errorFactory || ((modelName) =>
    new Error(`${modelName} records are immutable — deletion is not permitted`));

  /** @returns {never} Rejects an individual ledger deletion before database access. */
  const refuseDeletion = mandatory(function () {
    const modelName = this.model?.modelName || this.constructor.modelName;
    throw deletionError(modelName);
  });

  schema.pre('deleteOne', { document: true, query: true }, refuseDeletion);
  schema.pre('deleteMany', refuseDeletion);
  schema.pre('findOneAndDelete', refuseDeletion);

  // Model.bulkWrite bypasses individual query/document hooks. Refuse the whole
  // batch before casting or dispatch, so unordered writes cannot partially run.
  schema.pre('bulkWrite', mandatory(function (operations) {
    if (operations.some((operation) => operation.deleteOne || operation.deleteMany)) {
      throw deletionError(this.modelName);
    }
  }));
};

module.exports = protectAuditDeletions;
