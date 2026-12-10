'use strict';

/**
 * @file audit-deletion-guards.test.js
 * @description Real Mongoose middleware must stop ledger deletion before any driver call.
 */

const mongoose = require('mongoose');
const DocumentAudit = require('../../modules/document/models/document.audit.model');
const DeletionAudit = require('../../shared/lib/hard-delete/deletion-audit.model');
const { auditLedgerRecord } = require('../helpers/audit-ledger-records');

const target = new mongoose.Types.ObjectId();
const MODELS = [DocumentAudit, DeletionAudit];

/** `[label, driver method, invoke(Model, options)]` — `options` reaches the operation itself. */
const DELETIONS = [
  ['model deleteOne', 'deleteOne', (Model, opts) => Model.deleteOne({ _id: target }, opts)],
  ['model deleteMany', 'deleteMany', (Model, opts) => Model.deleteMany({ _id: target }, opts)],
  ['findOneAndDelete', 'findOneAndDelete', (Model, opts) => Model.findOneAndDelete({ _id: target }, opts)],
  ['findByIdAndDelete', 'findOneAndDelete', (Model, opts) => Model.findByIdAndDelete(target, opts)],
  ['instance deleteOne', 'deleteOne', (Model, opts) => Model.hydrate({ _id: target }).deleteOne(opts)],
  ['ordered bulk deleteOne', 'bulkWrite', (Model, opts) => Model.bulkWrite([
    { deleteOne: { filter: { _id: target } } },
  ], { ...opts })],
  ['unordered bulk deleteMany', 'bulkWrite', (Model, opts) => Model.bulkWrite([
    { deleteMany: { filter: {} } },
  ], { ordered: false, ...opts })],
  ['mixed unordered bulk', 'bulkWrite', (Model, opts) => Model.bulkWrite([
    { insertOne: { document: auditLedgerRecord(Model, 'mixed-probe') } },
    { deleteOne: { filter: { _id: target } } },
  ], { ordered: false, ...opts })],
];

/**
 * Mongoose ≥ 9.2 lets a caller skip every application hook with either form below;
 * the guards are mandatory middleware and must still refuse.
 */
const SKIP_MIDDLEWARE = [
  ['middleware: false', { middleware: false }],
  ['middleware.pre: false', { middleware: { pre: false } }],
];

afterEach(() => jest.restoreAllMocks());

describe.each(MODELS.map((Model) => [Model.modelName, Model]))('%s audit retention', (_name, Model) => {
  test.each(DELETIONS)('%s is refused before the driver', async (_label, method, invoke) => {
    const driver = jest.spyOn(Model.collection, method).mockResolvedValue({ deletedCount: 1 });
    await expect(invoke(Model, undefined)).rejects.toThrow(`${Model.modelName} records are immutable`);
    expect(driver).not.toHaveBeenCalled();
  });

  describe.each(SKIP_MIDDLEWARE)('with %s', (_skip, opts) => {
    test.each(DELETIONS)('%s is still refused before the driver', async (_label, method, invoke) => {
      const driver = jest.spyOn(Model.collection, method).mockResolvedValue({ deletedCount: 1 });
      await expect(invoke(Model, opts)).rejects.toThrow(`${Model.modelName} records are immutable`);
      expect(driver).not.toHaveBeenCalled();
    });
  });
});
