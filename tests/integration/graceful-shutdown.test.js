'use strict';

/**
 * @file graceful-shutdown.test.js
 * @description The shutdown order against the real libraries: a real `http` server
 * with a request in flight on a keep-alive connection, and real node-cron firing a job
 * every second. Only the database is a stand-in — it records when it is closed.
 *
 * The job outlasts the request on purpose (1200 ms against 300 ms): the HTTP drain
 * then cannot hide a missing cron drain.
 *
 * What it proves, all of it in wall-clock order:
 *   - the request already in flight is answered, a new connection is refused;
 *   - the cron run already started finishes before the database closes, and no new
 *     run starts once shutdown has begun;
 *   - a keep-alive socket does not hold the shutdown open after its response.
 */

const http = require('http');
const cron = require('node-cron');

const { createGracefulShutdown } = require('../../shared/lib/graceful-shutdown');
const { registerJobs } = require('../../shared/lib/register-jobs');

const silent = { log() {}, warn() {}, error() {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const waitFor = async (predicate, timeoutMs = 5000) => {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('condition not met in time');
    await sleep(20);
  }
};

describe('graceful shutdown with a real http server and real node-cron', () => {
  jest.setTimeout(20000);

  test('drains the request and the cron run, then closes the database, then exits 0', async () => {
    const timeline = [];
    const mark = (event) => timeline.push({ event, at: Date.now() });

    const server = http.createServer((req, res) => {
      mark('request.start');
      setTimeout(() => { mark('request.end'); res.end('ok'); }, 300);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const { port } = server.address();

    const job = async () => {
      mark('job.start');
      await sleep(1200);
      mark('job.end');
    };
    const jobs = registerJobs(cron, [
      { name: 'test-every-second', schedule: '* * * * * *', load: () => job },
    ], { logger: silent });

    const exit = jest.fn();
    const { shutdown } = createGracefulShutdown({
      getServer: () => server,
      stopJobs: () => jobs.stop(),
      releaseResources: async () => mark('resources.release'),
      closeDatabase: async () => mark('database.close'),
      exit,
      logger: silent,
    });

    const agent = new http.Agent({ keepAlive: true });
    const get = () => new Promise((resolve) => {
      http.get({ host: '127.0.0.1', port, agent }, (res) => {
        let body = '';
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => resolve({ status: res.statusCode, body }));
      }).on('error', (error) => resolve({ error: error.code }));
    });

    try {
      // A run and a request are both in flight when the signal arrives.
      await waitFor(() => timeline.some((t) => t.event === 'job.start'));
      const inFlight = get();
      await waitFor(() => timeline.some((t) => t.event === 'request.start'));

      mark('shutdown');
      const stopping = shutdown('SIGTERM');
      const late = await get();
      const answered = await inFlight;
      await stopping;
      await sleep(1200); // a stopped schedule must not fire again

      const at = (event) => timeline.find((t) => t.event === event)?.at;
      const lastJobEnd = Math.max(...timeline.filter((t) => t.event === 'job.end').map((t) => t.at));

      expect(answered).toEqual({ status: 200, body: 'ok' });
      expect(late).toEqual({ error: 'ECONNREFUSED' });
      expect(at('database.close')).toBeGreaterThanOrEqual(at('request.end'));
      expect(at('database.close')).toBeGreaterThanOrEqual(lastJobEnd);
      expect(at('resources.release')).toBeLessThanOrEqual(at('database.close'));
      expect(timeline.filter((t) => t.event === 'job.start' && t.at > at('shutdown'))).toEqual([]);
      expect(exit).toHaveBeenCalledWith(0);
      // Nothing else held the shutdown: in particular the keep-alive socket closed
      // after its response instead of waiting out its 5 s keep-alive timeout.
      expect(at('database.close') - lastJobEnd).toBeLessThan(1000);
    } finally {
      agent.destroy();
      await jobs.stop();
      if (server.listening) server.close();
    }
  });
});
