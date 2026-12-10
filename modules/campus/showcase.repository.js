'use strict';

/**
 * @file showcase.repository.js
 * @description Persistence of the institution showcase singleton.
 */
const InstitutionShowcase = require('./models/institution-showcase.model');
const { SHOWCASE_KEY } = require('./showcase.constants');

/** The persisted configuration, or null on a deployment nobody configured. */
const findConfig = ({ session } = {}) => {
  const query = InstitutionShowcase.findOne({ key: SHOWCASE_KEY });
  if (session) query.session(session);
  return query.lean();
};

/** Run the owning service callback with automatic transaction retries and guaranteed cleanup. */
const withTransaction = async (callback) => {
  const session = await InstitutionShowcase.db.startSession();
  try { return await session.withTransaction(() => callback(session)); }
  finally { await session.endSession(); }
};

/**
 * Write the next configuration only if nobody saved since `expectedRevision`.
 *
 * Revision 0 means "no document yet": the write is then an upsert, and a
 * concurrent first save loses on the singleton's unique key (E11000) instead
 * of overwriting. Any other revision must match exactly.
 *
 * @param {{ _id: import('mongoose').Types.ObjectId, expectedRevision: number,
 *           fields: object, updatedBy: string|null }} params
 * @param {import('mongoose').ClientSession} session
 * @returns {Promise<object|null>} the persisted document, or null on a stale revision.
 */
const saveConfig = ({ _id, expectedRevision, fields, updatedBy }, session) =>
  InstitutionShowcase.findOneAndUpdate(
    { key: SHOWCASE_KEY, revision: expectedRevision },
    {
      $set: { ...fields, updatedBy },
      $inc: { revision: 1 },
      $setOnInsert: { _id },
    },
    {
      returnDocument: 'after', upsert: expectedRevision === 0, runValidators: true, session, setDefaultsOnInsert: true,
    },
  ).lean();

module.exports = { findConfig, withTransaction, saveConfig };
