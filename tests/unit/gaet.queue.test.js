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
