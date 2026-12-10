'use strict';

/**
 * @file session.repository.test.js
 * @description Builds the lockout counter's real query against the real model.
 *
 * `auth-session.test.js` mocks this repository whole, so a query Mongoose refuses
 * to build passed every unit test: Mongoose 9 rejects an update pipeline unless the
 * call sets `updatePipeline`, and every wrong password then ended in an error
 * instead of a 401, with no failure counted toward the lockout. Only query
 * execution is stubbed here; building the query is real.
 */
const mongoose = require('mongoose');
const LoginState = require('../../modules/account/login-state.model');
const { recordFailure } = require('../../modules/account/session.repository');

const USER = new mongoose.Types.ObjectId().toString();
const CAMPUS = new mongoose.Types.ObjectId().toString();

describe('session.repository.recordFailure', () => {
  let exec;

  beforeEach(() => {
    exec = jest.spyOn(mongoose.Query.prototype, 'exec').mockResolvedValue({ failures: 1 });
  });
  afterEach(() => jest.restoreAllMocks());

  it('builds its atomic counter as an update pipeline Mongoose accepts', async () => {
    await expect(recordFailure('Student', USER, CAMPUS, new Date())).resolves.toEqual({ failures: 1 });

    const query = exec.mock.contexts[0];
    expect(query.model).toBe(LoginState);
    expect(query.op).toBe('findOneAndUpdate');
    expect(Array.isArray(query.getUpdate())).toBe(true);
    // Mongoose consumes `updatePipeline` while building, so the opt-in is proven by the
    // call resolving at all; the update must still be the pipeline, not an object.
    expect(query.getOptions()).toMatchObject({ upsert: true, returnDocument: 'after' });
  });

  it('retries the same pipeline without upsert after a concurrent first insert', async () => {
    exec.mockRejectedValueOnce(Object.assign(new Error('duplicate key'), { code: 11000 }));

    await expect(recordFailure('Student', USER, null, new Date())).resolves.toEqual({ failures: 1 });

    const retry = exec.mock.contexts[1];
    expect(Array.isArray(retry.getUpdate())).toBe(true);
    expect(retry.getOptions()).toMatchObject({ returnDocument: 'after' });
    expect(retry.getOptions().upsert).toBeUndefined();
  });
});
