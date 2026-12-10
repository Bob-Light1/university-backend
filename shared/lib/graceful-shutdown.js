'use strict';

/**
 * @file graceful-shutdown.js
 * @description Ordered, bounded and idempotent process shutdown for `server.js`.
 *
 * The order is the point. Work in flight — an HTTP request, a cron run — still needs
 * the PDF pools, the queues and MongoDB, so those close last:
 *
 *   1. stop taking work: the HTTP server refuses new connections, every cron
 *      schedule stops and the background workers (print queue, GAET queue) claim
 *      nothing more; requests, runs and jobs already started are allowed to finish;
 *   2. release the resources that work was using (Puppeteer pools, queues, Redis);
 *   3. close MongoDB;
 *   4. exit — 0 for a signal, 1 for a crash or a failed phase.
 *
 * The former handler closed the pools and MongoDB while the server kept accepting
 * requests and the schedules kept firing: a print sweep in flight at SIGTERM failed
 * with `MongoExpiredSessionError`, and an in-flight request was cut by `process.exit`.
 *
 * A deadline bounds the whole sequence. A hosting platform sends SIGKILL some time
 * after SIGTERM (30 s by default on Render); exiting on our own first leaves a logged
 * reason instead of a silent kill.
 */

/** Below the 30 s a hosting platform typically waits between SIGTERM and SIGKILL. */
const SHUTDOWN_TIMEOUT_MS = 25000;

/** How often idle keep-alive sockets are swept while the server drains. */
const IDLE_SWEEP_MS = 100;

/**
 * Stops accepting connections and resolves once every open one has ended.
 *
 * `server.close()` closes the keep-alive sockets that are idle at that moment, but a
 * socket whose request was in flight becomes idle only after its response — and Node
 * then keeps it open for `keepAliveTimeout` (5 s by default), holding the close. The
 * sweep closes each one as soon as it has answered.
 *
 * @param {import('http').Server|null} server
 * @returns {Promise<void>}
 */
const closeServer = (server) => new Promise((resolve) => {
  if (!server || !server.listening) {
    resolve();
    return;
  }
  const sweep = setInterval(() => server.closeIdleConnections(), IDLE_SWEEP_MS);
  sweep.unref();
  server.close(() => {
    clearInterval(sweep);
    resolve();
  });
  server.closeIdleConnections();
});

/**
 * Builds the process shutdown handler.
 *
 * @param {object} deps
 * @param {() => (import('http').Server|null)} deps.getServer  read at shutdown time: the
 *   server is created after the handlers are installed
 * @param {() => Promise<void>} deps.stopJobs          stops the schedules and background
 *   workers, resolves when the runs and jobs in flight have settled
 * @param {() => Promise<void>} deps.releaseResources  pools, queues, rate-limit store
 * @param {() => Promise<void>} deps.closeDatabase
 * @param {(code: number) => void} [deps.exit=process.exit]
 * @param {Pick<Console, 'log'|'warn'|'error'>} [deps.logger=console]
 * @param {number} [deps.timeoutMs=SHUTDOWN_TIMEOUT_MS]
 * @returns {{ shutdown: (reason: string, exitCode?: number) => Promise<void>, isShuttingDown: () => boolean }}
 */
const createGracefulShutdown = ({
  getServer,
  stopJobs,
  releaseResources,
  closeDatabase,
  exit = (code) => process.exit(code),
  logger = console,
  timeoutMs = SHUTDOWN_TIMEOUT_MS,
}) => {
  let running = null;

  const run = async (reason, exitCode) => {
    logger.log(`\n⚠️ ${reason} received. Starting graceful shutdown...`);

    const deadline = setTimeout(() => {
      logger.error(`❌ Shutdown did not finish within ${timeoutMs} ms — forcing exit.`);
      getServer()?.closeAllConnections();
      exit(1);
    }, timeoutMs);
    deadline.unref();

    let failed = false;
    const phase = async (label, fn) => {
      try {
        await fn();
      } catch (error) {
        failed = true;
        logger.error(`❌ Shutdown phase "${label}" failed:`, error);
      }
    };

    await Promise.all([
      phase('http', () => closeServer(getServer())),
      phase('jobs', () => stopJobs()),
    ]);
    logger.log('✅ HTTP server and background jobs drained');

    await phase('resources', () => releaseResources());
    logger.log('✅ Puppeteer pools + queues + rate-limit store closed');

    await phase('database', () => closeDatabase());
    logger.log('✅ MongoDB connection closed');

    clearTimeout(deadline);
    exit(failed ? 1 : exitCode);
  };

  return {
    /**
     * Runs the shutdown once; later calls return the same promise.
     * @param {string} reason      signal or event name, logged
     * @param {number} [exitCode=0] exit status when every phase succeeds
     */
    shutdown: (reason, exitCode = 0) => {
      if (running) {
        logger.warn(`⚠️ ${reason} received during shutdown — already in progress.`);
        return running;
      }
      running = run(reason, exitCode);
      return running;
    },
    isShuttingDown: () => running !== null,
  };
};

module.exports = { createGracefulShutdown, SHUTDOWN_TIMEOUT_MS };
