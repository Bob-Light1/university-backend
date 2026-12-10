'use strict';

/**
 * @file graceful-shutdown.test.js
 * @description Ordered, bounded, idempotent shutdown (`shared/lib/graceful-shutdown.js`)
 * and the cron drain it relies on (`registerJobs().stop`).
 *
 * The former `server.js` handler closed the PDF pools and MongoDB while the HTTP server
 * kept accepting requests and every cron schedule kept firing. A print sweep in flight at
 * SIGTERM then failed with `MongoExpiredSessionError`, and an in-flight request was cut by
 * `process.exit`. These tests pin the order that prevents both, with fakes standing in for
 * the server, the scheduler and the database.
 */

const { createGracefulShutdown, SHUTDOWN_TIMEOUT_MS } = require('../../shared/lib/graceful-shutdown');
const { registerJobs } = require('../../shared/lib/register-jobs');

const silent = { log() {}, warn() {}, error() {} };

/** A promise plus the function that settles it, to hold a phase open on purpose. */
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

/** Lets every queued microtask and immediate run. */
const flush = () => new Promise((r) => setImmediate(r));

/** A fake http.Server that records close() and finishes when told to. */
const fakeServer = (events) => {
  const done = deferred();
  return {
    listening: true,
    close(callback) { events.push('server.close'); done.promise.then(() => callback()); },
    closeIdleConnections() { events.push('server.closeIdle'); },
    closeAllConnections() { events.push('server.closeAll'); },
    finish: done.resolve,
  };
};

/** Builds a shutdown whose phases record their order in `events`. */
const build = (overrides = {}) => {
  const events = [];
  const server = fakeServer(events);
  const exit = jest.fn((code) => events.push(`exit:${code}`));
  const { shutdown, isShuttingDown } = createGracefulShutdown({
    getServer: () => server,
    stopJobs: async () => { events.push('jobs.stop'); },
    releaseResources: async () => { events.push('resources.release'); },
    closeDatabase: async () => { events.push('database.close'); },
    exit,
    logger: silent,
    ...overrides,
  });
  return { events, server, exit, shutdown, isShuttingDown };
};

describe('createGracefulShutdown — order', () => {
  test('stops taking work first, then releases resources, then closes the database, then exits 0', async () => {
    const { events, server, shutdown } = build();

    const running = shutdown('SIGTERM');
    await flush();
    server.finish();
    await running;

    expect(events).toEqual([
      'server.close', 'server.closeIdle', 'jobs.stop',
      'resources.release', 'database.close', 'exit:0',
    ]);
  });

  test('an in-flight HTTP request keeps the database open until it has been answered', async () => {
    const { events, server, shutdown } = build();

    const running = shutdown('SIGTERM');
    await flush();
    expect(events).not.toContain('database.close');
    expect(events).not.toContain('resources.release');

    server.finish();
    await running;
    expect(events.indexOf('database.close')).toBeGreaterThan(events.indexOf('server.close'));
  });

  test('an in-flight cron job keeps the database open until it has settled', async () => {
    const job = deferred();
    const { events, server, shutdown } = build({
      stopJobs: async () => { events.push('jobs.stop'); await job.promise; events.push('jobs.drained'); },
    });
    server.finish();

    const running = shutdown('SIGTERM');
    await flush();
    expect(events).not.toContain('database.close');

    job.resolve();
    await running;
    expect(events.indexOf('database.close')).toBeGreaterThan(events.indexOf('jobs.drained'));
  });

  test('works before the HTTP server exists (a signal during the storage preflight)', async () => {
    const { events, shutdown } = build({ getServer: () => null });

    await shutdown('SIGTERM');

    expect(events).toEqual(['jobs.stop', 'resources.release', 'database.close', 'exit:0']);
  });
});

describe('createGracefulShutdown — exit status', () => {
  test('a crash reason exits 1 even when every phase succeeds', async () => {
    const { server, exit, shutdown } = build();
    server.finish();

    await shutdown('uncaughtException', 1);

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('a phase that throws exits 1, and the database is still closed', async () => {
    const { events, server, exit, shutdown } = build({
      releaseResources: async () => { throw new Error('pool refused to close'); },
    });
    server.finish();

    await shutdown('SIGTERM');

    expect(events).toContain('database.close');
    expect(exit).toHaveBeenCalledWith(1);
  });
});

describe('createGracefulShutdown — idempotence', () => {
  test('a second signal during shutdown runs nothing twice', async () => {
    const { events, server, exit, shutdown, isShuttingDown } = build();

    expect(isShuttingDown()).toBe(false);
    const first = shutdown('SIGTERM');
    const second = shutdown('SIGINT');
    expect(isShuttingDown()).toBe(true);
    await flush();
    server.finish();
    await Promise.all([first, second]);

    expect(events.filter((e) => e === 'database.close')).toHaveLength(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });
});

describe('createGracefulShutdown — deadline', () => {
  afterEach(() => jest.useRealTimers());

  test('defaults below the 30 s a hosting platform waits before SIGKILL', () => {
    expect(SHUTDOWN_TIMEOUT_MS).toBeGreaterThan(0);
    expect(SHUTDOWN_TIMEOUT_MS).toBeLessThan(30000);
  });

  test('a phase that never ends cannot hold the process: exit 1 at the deadline, open sockets cut', async () => {
    jest.useFakeTimers();
    const { events, exit, shutdown } = build({ timeoutMs: 1000 });

    shutdown('SIGTERM'); // the server never finishes
    await Promise.resolve();
    jest.advanceTimersByTime(999);
    expect(exit).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(events).toContain('server.closeAll');
    expect(exit).toHaveBeenCalledWith(1);
  });

  test('a shutdown that finishes in time clears its deadline', async () => {
    jest.useFakeTimers();
    const { server, exit, shutdown } = build({ timeoutMs: 1000 });
    server.finish();

    await shutdown('SIGTERM');
    jest.advanceTimersByTime(5000);

    expect(exit).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledWith(0);
  });
});

describe('registerJobs().stop — the cron drain', () => {
  /** A node-cron stand-in that keeps each task's callback so a test can fire it. */
  const fakeCron = () => {
    const tasks = [];
    return {
      tasks,
      validate: () => true,
      schedule: (expr, fn, opts) => {
        const task = { name: opts.name, fn, stopped: false, stop() { this.stopped = true; } };
        tasks.push(task);
        return task;
      },
    };
  };

  test('stops every schedule', async () => {
    const cron = fakeCron();
    const { stop } = registerJobs(cron, [
      { name: 'a', schedule: '0 2 * * 0', load: () => () => {} },
      { name: 'b', schedule: '0 6 * * *', load: () => () => {} },
    ], { logger: silent });

    await stop();

    expect(cron.tasks.map((t) => t.stopped)).toEqual([true, true]);
  });

  test('resolves only once a run already started has settled', async () => {
    const run = deferred();
    const cron = fakeCron();
    const { stop } = registerJobs(cron, [
      { name: 'print-queue-sweep', schedule: '*/2 * * * *', load: () => () => run.promise },
    ], { logger: silent });

    cron.tasks[0].fn();                 // node-cron fires the job
    let drained = false;
    const stopping = stop().then(() => { drained = true; });
    await flush();
    expect(drained).toBe(false);

    run.resolve();
    await stopping;
    expect(drained).toBe(true);
  });

  test('a run that fails does not make the drain fail', async () => {
    const cron = fakeCron();
    const { stop } = registerJobs(cron, [
      { name: 'x', schedule: '0 2 * * 0', load: () => async () => { throw new Error('job failed'); } },
    ], { logger: silent });

    await expect(cron.tasks[0].fn()).rejects.toThrow('job failed'); // node-cron still sees it
    await expect(stop()).resolves.toBeUndefined();
  });

  test('the job receives node-cron\'s arguments and its result is passed back', async () => {
    const cron = fakeCron();
    const job = jest.fn(async () => 7);
    registerJobs(cron, [{ name: 'x', schedule: '0 2 * * 0', load: () => job }], { logger: silent });

    await expect(cron.tasks[0].fn('context')).resolves.toBe(7);
    expect(job).toHaveBeenCalledWith('context');
  });
});
