'use strict';

/**
 * @file gaet.queue.test.js
 * @description Shutdown contract of the in-process GAET generation queue.
 *
 * The controller marks a constraint GENERATING before it enqueues the job, so a
 * job lost at shutdown leaves a constraint that refuses every new generation
 * (409) until the boot-time zombie sweep ages it past 15 minutes. The former
 * in-process shutdown was a no-op: queued jobs evaporated and a running
 * generation was cut when MongoDB closed.
 *
 * Now the shutdown refuses new jobs (the controller then restores the status and
 * answers 503), marks the jobs still waiting FAILED so they can be re-triggered at
 * once, and waits for running generations — each is bounded by the engine's
 * GAET_MAX_DURATION_MS — so their result is persisted.
 *
 * worker_threads is replaced by a controllable fake; the queue state is per
 * process, so every test loads a fresh copy of the module.
 */

const mockThreads = [];

jest.mock('worker_threads', () => {
  const { EventEmitter } = require('events');
  class FakeWorker extends EventEmitter {
    constructor(file, options) {
      super();
      this.constraintId = options.workerData.constraintId;
      mockThreads.push(this);
    }
  }
  return { Worker: FakeWorker };
});

jest.mock('../../modules/gaet/gaet.repository', () => ({
  applyWorkerResult: jest.fn().mockResolvedValue({}),
  markFailed:        jest.fn().mockResolvedValue({}),
}));

let queue;
let repo;

const job = (constraintId) => ({ constraintId, actorId: 'actor-1', generationVersion: 2 });
const result = { status: 'GENERATED', sessions: [], report: {} };
const tick = () => new Promise((resolve) => setImmediate(resolve));

beforeEach(() => {
  jest.resetModules();
  mockThreads.length = 0;
  delete process.env.REDIS_URL;
  process.env.GAET_MAX_CONCURRENCY = '1';
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  repo  = require('../../modules/gaet/gaet.repository');
  queue = require('../../modules/gaet/gaet.queue');
  repo.applyWorkerResult.mockClear();
  repo.markFailed.mockClear();
});

afterEach(() => {
  delete process.env.GAET_MAX_CONCURRENCY;
  jest.restoreAllMocks();
});

describe('heldConstraintIds — what the zombie sweep must not touch', () => {
  test('lists the constraints queued or running in this process, and forgets finished ones', async () => {
    await queue.enqueueGeneration(job('c-1')); // runs (cap 1)
    await queue.enqueueGeneration(job('c-2')); // waits

    expect((await queue.heldConstraintIds()).sort()).toEqual(['c-1', 'c-2']);

    mockThreads[0].emit('message', result);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(await queue.heldConstraintIds()).toEqual(['c-2']); // c-2 now running

    mockThreads[1].emit('message', result);
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));
    expect(await queue.heldConstraintIds()).toEqual([]);
  });
});

describe('in-process GAET queue shutdown', () => {
  test('waits for a running generation and persists its result', async () => {
    await queue.enqueueGeneration(job('c-1'));
    expect(mockThreads).toHaveLength(1);

    let closed = false;
    const shutdown = queue.shutdownQueue().then(() => { closed = true; });
    await tick();
    expect(closed).toBe(false);

    mockThreads[0].emit('message', result);
    await shutdown;

    expect(repo.applyWorkerResult).toHaveBeenCalledWith('c-1', expect.objectContaining({ status: 'GENERATED' }));
    expect(repo.markFailed).not.toHaveBeenCalled();
  });

  test('marks the jobs still waiting FAILED and never starts them', async () => {
    await queue.enqueueGeneration(job('c-1')); // runs (cap 1)
    await queue.enqueueGeneration(job('c-2')); // waits
    await queue.enqueueGeneration(job('c-3')); // waits

    const shutdown = queue.shutdownQueue();
    mockThreads[0].emit('message', result);
    await shutdown;

    expect(mockThreads).toHaveLength(1);
    expect(repo.markFailed.mock.calls.map(([id]) => id).sort()).toEqual(['c-2', 'c-3']);
    expect(repo.applyWorkerResult).toHaveBeenCalledTimes(1);
  });

  test('refuses a job enqueued once the shutdown has started', async () => {
    const shutdown = queue.shutdownQueue();

    await expect(queue.enqueueGeneration(job('c-9'))).rejects.toThrow(/shutting down/);
    await shutdown;

    expect(mockThreads).toHaveLength(0);
    expect(repo.markFailed).not.toHaveBeenCalled();
  });
});

describe('heldConstraintIds — the shared BullMQ queue', () => {
  // No Redis server in CI: bullmq and ioredis are replaced. What is pinned is the
  // set of states asked for (a state left out is a live job the sweep can fail)
  // and that a Redis error reaches the caller instead of reading as "nothing held".
  let getJobs;

  beforeEach(() => {
    jest.resetModules();
    process.env.REDIS_URL = 'redis://127.0.0.1:6379';
    getJobs = jest.fn();
    jest.doMock('ioredis', () => jest.fn().mockImplementation(() => ({ disconnect: jest.fn() })));
    jest.doMock('bullmq', () => ({
      Queue:  jest.fn().mockImplementation(() => ({ getJobs, add: jest.fn(), close: jest.fn() })),
      Worker: jest.fn().mockImplementation(() => ({ on: jest.fn(), close: jest.fn() })),
    }));
    queue = require('../../modules/gaet/gaet.queue');
  });

  afterEach(() => {
    delete process.env.REDIS_URL;
    jest.dontMock('ioredis');
    jest.dontMock('bullmq');
  });

  test('covers every state a job waits or runs in, across instances', async () => {
    getJobs.mockResolvedValue([
      { data: { constraintId: 'c-1' } },
      null, // a job removed between the range read and its fetch
      { data: { constraintId: 'c-2' } },
    ]);

    await expect(queue.heldConstraintIds()).resolves.toEqual(['c-1', 'c-2']);
    expect(getJobs.mock.calls[0][0]).toEqual(expect.arrayContaining([
      'active', 'waiting', 'delayed', 'prioritized', 'paused', 'waiting-children',
    ]));
  });

  test('a Redis error propagates, so the sweep does not run blind', async () => {
    getJobs.mockRejectedValue(new Error('ECONNREFUSED'));

    await expect(queue.heldConstraintIds()).rejects.toThrow('ECONNREFUSED');
  });
});
