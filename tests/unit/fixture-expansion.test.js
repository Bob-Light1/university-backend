'use strict';

/**
 * @file fixture-expansion.test.js
 * @description Schema and clock regression checks for the eight CH-0 additions.
 */
const { buildAll, createContext } = require('../fixtures/seed');
const { model } = require('../fixtures/models');
const { COUNTS, CAMPUS_KEYS } = require('../fixtures/seed.config');

const COLLECTIONS = {
  GaetConstraint: 'gaetConstraints', Notification: 'notifications',
  UserPreferences: 'userPreferences', PrintJob: 'printJobs',
  FinalTranscript: 'finalTranscripts', DocumentVersion: 'documentVersions',
  DocumentShare: 'documentShares', DocumentTemplate: 'documentTemplates',
};

/**
 * Build through the production fixture entry point, including Mongoose defaults.
 * Uses `validate()` (rejects on the first invalid row): `validateSync()` is
 * deprecated since Mongoose 9 and warns on every call.
 */
const snapshot = async () => Object.fromEntries(await Promise.all(
  buildAll(createContext('synthetic-hash'))
    .filter(group => Object.hasOwn(COLLECTIONS, group.model))
    .map(async group => [group.model, await Promise.all(group.docs.map(async data => {
      const document = new (model(group.model))(data);
      await document.validate();
      return document.toObject({ virtuals: false });
    }))]),
));

describe('CH-0 additional collections', () => {
  afterEach(() => jest.useRealTimers());

  it.each(Object.entries(COLLECTIONS))('seeds schema-valid %s rows on both campuses', async (name, countKey) => {
    const docs = (await snapshot())[name];
    expect(docs).toBeDefined();
    for (const key of CAMPUS_KEYS) {
      expect(COUNTS[key][countKey]).toBeGreaterThan(0);
    }
    expect(docs).toHaveLength(CAMPUS_KEYS.reduce((sum, key) => sum + COUNTS[key][countKey], 0));
  });

  it('keeps nested identifiers and schema-default dates stable across wall clocks', async () => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
    jest.setSystemTime(new Date('2030-01-01T00:00:00Z'));
    const first = await snapshot();
    expect(Object.keys(first)).toHaveLength(Object.keys(COLLECTIONS).length);
    jest.setSystemTime(new Date('2040-01-01T00:00:00Z'));
    expect(await snapshot()).toEqual(first);
  });
});
