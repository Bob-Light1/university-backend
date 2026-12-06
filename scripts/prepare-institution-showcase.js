'use strict';

/**
 * @file prepare-institution-showcase.js
 * @description Expand-only preparation of the institution showcase and of the
 *   indexes behind the "value delivered" report (docs/architecture/INSTITUTION_SHOWCASE.md).
 *
 * Dry-run by default: reports what is missing and creates nothing. `--apply`
 * creates only the missing indexes this feature owns, by name; it never drops,
 * rebuilds or rewrites anything, and no business record is read or changed.
 * Index builds on large existing collections (notifications, results,
 * payments) cost I/O: apply outside peak hours.
 */
const mongoose = require('mongoose');
const { prepareIndexes } = require('./lib/index-plan');

/**
 * Indexes this feature owns, per model file. `names: null` means every index
 * the schema declares (the feature owns the whole collection); `exportName`
 * picks the model from a file that exports several.
 */
const TARGETS = Object.freeze([
  { model: '../modules/campus/models/institution-showcase.model', names: null },
  { model: '../modules/notification/models/notification.model', names: ['notification_campus_channel_created'] },
  { model: '../modules/finance/models/feePayment.model', names: ['fee_payment_campus_paid'] },
  { model: '../modules/result/models/result.model', names: ['idx_campus_published'], exportName: 'Result' },
  { model: '../modules/exam/models/exam.submission.model', names: ['exam_submission_campus_submitted'] },
  { model: '../modules/announcement/models/user-notification.model', names: ['user_notification_campus_read'] },
]);

/** `[key, options]` pairs owned by the feature for one target. */
function declaredFor(Model, names) {
  const all = Model.schema.indexes();
  if (!names) return all;
  const owned = all.filter(([, options]) => names.includes(options.name));
  if (owned.length !== names.length) throw new Error(`${Model.modelName} does not declare every owned index.`);
  return owned;
}

/**
 * @param {{ apply?: boolean }} [options]
 * @returns {Promise<object>} Collection and index names only; no business data.
 */
async function prepareInstitutionShowcase({ apply = false } = {}) {
  const collections = [];
  for (const { model, names, exportName } of TARGETS) {
    const Model = exportName ? require(model)[exportName] : require(model);
    const planned = await prepareIndexes({
      collection: Model.collection, declared: declaredFor(Model, names), label: Model.modelName, apply,
    });
    collections.push({ collection: Model.collection.collectionName, planned });
  }
  return { apply, collections };
}

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  (async () => {
    const args = process.argv.slice(2);
    if (args.some((arg) => arg !== '--apply')) throw new Error('Usage: prepare-institution-showcase.js [--apply]');
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
    console.log(JSON.stringify(await prepareInstitutionShowcase({ apply: args.includes('--apply') })));
  })().catch(() => {
    // Connection errors can carry the URI host: report nothing beyond the failure.
    console.error('Showcase preparation failed; inspect target indexes and configuration privately.');
    process.exitCode = 1;
  }).finally(() => mongoose.disconnect());
}

module.exports = { prepareInstitutionShowcase, TARGETS };
