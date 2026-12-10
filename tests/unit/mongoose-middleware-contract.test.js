'use strict';

/**
 * @file mongoose-middleware-contract.test.js
 * @description Pins the Mongoose 9 middleware contract across every schema on disk.
 *
 * Mongoose 9 no longer passes `next` to pre middleware: the first argument is now the
 * operation's own argument (save options, insertMany documents, bulkWrite operations).
 * A Mongoose 8 hook written `function (next) { …; next(); }` therefore throws
 * "next is not a function" on every save of its model — and nothing else fails, because
 * unit tests mock `save()`. This scan reads every application pre hook (built-in Mongoose
 * middleware excluded) and refuses one whose first parameter is still named `next`.
 */

const mongoose = require('mongoose');
const { loadAllModels } = require('../helpers/model-files');

/** Mongoose marks its own middleware with this registered symbol. */
const BUILT_IN = Symbol.for('mongoose:built-in-middleware');

/** First declared parameter of a function, or null. */
const firstParameter = (fn) => {
  const source = Function.prototype.toString.call(fn);
  const match = /^(?:async\s*)?(?:function\b[^(]*)?\(?\s*([A-Za-z_$][\w$]*)/.exec(source);
  return match ? match[1] : null;
};

/** `{ model, hook, parameter }` for every application pre hook on every compiled model. */
const applicationPreHooks = () => {
  loadAllModels();
  const hooks = [];
  for (const name of mongoose.modelNames()) {
    for (const [hook, list] of mongoose.model(name).schema.s.hooks._pres) {
      for (const { fn } of list) {
        if (!fn[BUILT_IN]) hooks.push({ model: name, hook, parameter: firstParameter(fn) });
      }
    }
  }
  return hooks;
};

const hooks = applicationPreHooks();

test('the scan reaches the application hooks (not only Mongoose built-ins)', () => {
  expect(hooks.length).toBeGreaterThan(20);
  expect(hooks).toContainEqual(expect.objectContaining({ model: 'ExamSession', hook: 'validate' }));
});

test('no pre hook still declares a `next` callback', () => {
  const legacy = hooks.filter((h) => h.parameter === 'next').map((h) => `${h.model}.pre('${h.hook}')`);
  expect(legacy).toEqual([]);
});

test('a refusing pre hook still refuses with its own error', async () => {
  const ExamSession = mongoose.model('ExamSession');
  const startTime = new Date('2026-01-10T09:00:00Z');
  const session = new ExamSession({ startTime, endTime: new Date(startTime.getTime() - 60000) });
  await expect(session.validate()).rejects.toThrow('endTime must be strictly after startTime.');
});
