require('dotenv').config();

const mongoose = require('mongoose');
const path = require('path');

const { shutdownPool }         = require('./modules/document').service;
const { shutdownAcademicPool, drainPrintQueue } = require('./modules/academic-print').service;
const { shutdownQueue: shutdownGaetQueue } = require('./modules/gaet').service;
const { shutdownIngestionQueue }           = require('./modules/public-portal').service;
const { shutdownRateLimiter }              = require('./shared/middleware/rate-limiter');
const { assertPersistentStorage }          = require('./shared/utils/storage-preflight');
const { createGracefulShutdown }           = require('./shared/lib/graceful-shutdown');

// ========================================
// ENVIRONMENT VALIDATION
// ========================================
const requiredEnvVars = ['MONGODB_URI', 'JWT_SECRET'];
if (process.env.NODE_ENV === 'production') {
  requiredEnvVars.push('CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET');
}
const missingEnvVars = requiredEnvVars.filter(varName => !process.env[varName]);

if (missingEnvVars.length > 0) {
  console.error(`❌ Missing required environment variables: ${missingEnvVars.join(', ')}`);
  process.exit(1);
}

// Application Express (middlewares + montage des routes) — sans effet de bord.
const app = require('./app');

// ========================================
// DATABASE CONNECTION
// ========================================
// Kept so that shutdown waits for the boot-time work below (GAET zombie recovery)
// instead of closing the connection under it.
const startupWork = mongoose
  .connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 15000, // Give Atlas up to 15 s to respond (cold start)
    socketTimeoutMS: 120000,         // Keep idle sockets alive for 2 min
    connectTimeoutMS: 20000,         // Initial TCP connection timeout
    heartbeatFrequencyMS: 10000,     // Ping Atlas every 10 s to keep connection alive
    minPoolSize: 1,                  // Always maintain at least 1 connection
    maxPoolSize: 5,                  // Cap connections (sufficient for Render free tier)
  })
  .then(async () => {
    const dbName = mongoose.connection.name;
    console.log('✅ MongoDB connected successfully');
    console.log(`📦 Database: ${dbName}`);
    if (dbName === 'test' && process.env.NODE_ENV === 'production') {
      console.error('❌ FATAL: Connected to the "test" database in production.');
      console.error('   Set a database name in MONGODB_URI: mongodb+srv://...cluster.net/<dbName>');
      process.exit(1);
    }

    // ── GAET zombie recovery ──────────────────────────────────────────────────
    // Any GaetConstraint that was left in GENERATING status when the server
    // crashed / restarted is a zombie job.  Recover them to FAILED so the
    // campus manager can re-trigger generation cleanly.
    try {
      const recovered = await require('./modules/gaet').service.recoverZombieJobs();
      if (recovered > 0) {
        console.warn(`⚠️  [GAET] Recovered ${recovered} zombie generation job(s) → FAILED.`);
      }
    } catch (gaetErr) {
      console.error('❌ [GAET] Zombie recovery failed:', gaetErr.message);
    }
  })
  .catch((error) => {
    console.error('❌ MongoDB connection error:', error.message);
    process.exit(1);
  });

// MongoDB connection event handlers
mongoose.connection.on('disconnected', () => {
  if (isShuttingDown()) return; // closed on purpose, not lost
  console.warn('⚠️ MongoDB disconnected. Attempting to reconnect...');
});

mongoose.connection.on('error', (error) => {
  console.error('❌ MongoDB error:', error.message);
});

// ========================================
// GRACEFUL SHUTDOWN
// ========================================
// Order, deadline and idempotence live in shared/lib/graceful-shutdown.js: stop
// taking work (HTTP, cron, print and GAET workers), let what is in flight finish,
// then release the pools and queues, then close MongoDB. `httpServer` and
// `cronJobs` are assigned below.
let httpServer = null;
let cronJobs = null;

const { shutdown: gracefulShutdown, isShuttingDown } = createGracefulShutdown({
  getServer: () => httpServer,
  // Boot work, cron runs, print jobs (finish the current target, then back to
  // PENDING) and GAET generations (queued → FAILED, running → awaited).
  stopJobs: () => Promise.all([
    startupWork,
    cronJobs && cronJobs.stop(),
    drainPrintQueue(),
    shutdownGaetQueue(),
  ]),
  // Puppeteer pools + public-portal ingestion queue + rate-limit Redis
  releaseResources: () => Promise.all([
    shutdownPool(),
    shutdownAcademicPool(),
    shutdownIngestionQueue(),
    shutdownRateLimiter(),
  ]),
  closeDatabase: () => mongoose.connection.close(),
});

// Listen for termination signals
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// A crash still shuts down in order, but exits 1: the supervisor must see a failure.
process.on('uncaughtException', (error) => {
  console.error('❌ Uncaught Exception:', error);
  gracefulShutdown('uncaughtException', 1);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('❌ Unhandled Rejection at:', promise, 'reason:', reason);
  gracefulShutdown('unhandledRejection', 1);
});

// ========================================
// CRON JOBS
// ========================================
// Each job is loaded and registered under its own guard (shared/lib/register-jobs.js):
// a module that fails to load costs exactly one job, not all seven, and the reason
// logged is the real error rather than a guess.
try {
  const cron = require('node-cron');
  const { registerJobs, projectJobs, CRON_TIMEZONE } = require('./shared/lib/register-jobs');

  cronJobs = registerJobs(cron, projectJobs(), { timezone: CRON_TIMEZONE });
  const { scheduled, failed } = cronJobs;

  console.log(`⏰ Cron jobs registered: ${scheduled.length}/${scheduled.length + failed.length} (timezone: ${CRON_TIMEZONE})`);
  if (failed.length > 0) {
    console.error(`❌ ${failed.length} cron job(s) NOT registered: ${failed.map((f) => f.name).join(', ')}`);
  }
} catch (err) {
  // Only reached if node-cron itself cannot be loaded — the one cause this
  // message is now entitled to name.
  console.warn('⚠️  node-cron not available — cron jobs disabled:', err.message);
}

// ========================================
// START SERVER
// ========================================
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  // Storage preflight — runs BEFORE accepting traffic. The GED now writes through a
  // provider-dispatching storage service (Cloudinary in production, local disk
  // otherwise); this asserts that the backend actually selected survives a redeploy,
  // and refuses to start otherwise. Losing every document on the next deploy used to
  // happen silently (B8-①).
  await assertPersistentStorage();
  if (isShuttingDown()) return null; // a signal arrived during the preflight

  const server = app.listen(PORT, () => {
    console.log('🚀 ========================================');
    console.log(`🚀 Server running on http://localhost:${PORT}`);
    console.log(`🌍 Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`📁 Static files: ${path.join(__dirname, 'uploads')}`);
    console.log('🚀 ========================================');
  });

  httpServer = server;

  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(`❌ Port ${PORT} is already in use`);
      process.exit(1);
    } else {
      console.error('❌ Server error:', error);
      process.exit(1);
    }
  });

  return server;
};

startServer();

module.exports = app; // Export for testing
