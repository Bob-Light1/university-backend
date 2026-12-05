'use strict';

/**
 * @file prepare-audit-journal.js
 * @description Inspect journal indexes by default; --apply adds only missing indexes.
 * No source eligibility rewrite, ledger replay, index removal or event mutation.
 */
const mongoose = require('mongoose');
const AuditEvent = require('../modules/audit/models/audit-event.model');
const { prepareIndexes } = require('./lib/index-plan');

/**
 * Prepare only the new journal collection/indexes; dry-run is read-only and repeatable.
 * @param {{ apply?: boolean, collection?: object }} [options]
 * @returns {Promise<object>} Counts and index names only; no event or source data.
 */
async function prepareAuditJournal({ apply = false, collection = AuditEvent.collection } = {}) {
  const planned = await prepareIndexes({ collection, declared: AuditEvent.schema.indexes(), label: 'journal', apply });
  return {
    apply, collection: collection.collectionName, planned,
    sourceEligibilityPrepared: false, historicalCoverageCertified: false,
  };
}

if (require.main === module) {
  require('dotenv').config({ quiet: true });
  (async () => {
    const args = process.argv.slice(2);
    if (args.some(arg => arg !== '--apply')) throw new Error('Usage: prepare-audit-journal.js [--apply]');
    if (!process.env.MONGODB_URI) throw new Error('MONGODB_URI is required.');
    await mongoose.connect(process.env.MONGODB_URI, { autoIndex: false, autoCreate: false, serverSelectionTimeoutMS: 10000 });
    console.log(JSON.stringify(await prepareAuditJournal({ apply: args.includes('--apply') })));
  })().catch(() => { console.error('Journal preparation failed; inspect target indexes and configuration privately.'); process.exitCode = 1; })
    .finally(() => mongoose.disconnect());
}

module.exports = { prepareAuditJournal };
