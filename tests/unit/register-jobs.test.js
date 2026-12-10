'use strict';

/**
 * @file register-jobs.test.js
 * @description shared/lib/register-jobs — background job registration (B9-① / B9-②).
 *
 * The block this replaced in server.js wrapped fifteen independent operations in a
 * single `try`. The tests below therefore cover ISOLATION (one failure cannot reach
 * the next job), the TRUTH of the reported reason, and the fact that the trigger
 * clock is written in the code rather than inherited from the container's time zone.
 */

const { registerJobs, projectJobs, JOB_FAILURE, CRON_TIMEZONE } = require('../../shared/lib/register-jobs');

/** Minimal node-cron double: records registrations and reproduces the real validate(). */
function fakeCron() {
  const registered = [];
  return {
    registered,
    validate: (expr) => /^[\d*,/\-\s]+$/.test(expr) && expr.trim().split(/\s+/).length === 5,
    schedule: (expr, fn, opts) => { registered.push({ expr, fn, opts }); return { stop() {} }; },
  };
}

const silent = { error() {}, warn() {}, log() {} };

describe('registerJobs — failure isolation (B9-①)', () => {
  test('a loader that throws does not stop the other jobs from registering', () => {
    const cron = fakeCron();

    const { scheduled, failed } = registerJobs(cron, [
      { name: 'a', schedule: '0 2 * * 0', load: () => () => {} },
      { name: 'b', schedule: '0 6 * * *', load: () => { throw new Error("Cannot find module './nope'"); } },
      { name: 'c', schedule: '0 3 * * *', load: () => () => {} },
    ], { logger: silent });

    // The historical server.js block would have registered NONE.
    expect(scheduled).toEqual(['a', 'c']);
    expect(failed).toHaveLength(1);
    expect(failed[0]).toMatchObject({ name: 'b', reason: JOB_FAILURE.LOAD_THREW });
  });

  test('the historical single-try block would have registered NONE (bug baseline)', () => {
    // Reproduction of the shape removed from server.js: fifteen operations, one try.
    const cron = fakeCron();
    let warned = null;

    try {
      const a = (() => () => {})();
      const b = (() => { throw new Error("Cannot find module './nope'"); })();
      const c = (() => () => {})();
      cron.schedule('0 2 * * 0', a);
      cron.schedule('0 6 * * *', b);
      cron.schedule('0 3 * * *', c);
    } catch {
      warned = 'node-cron not available — cron jobs disabled.';
    }

    // The require of `b` throws BEFORE the first cron.schedule: all three jobs are lost.
    expect(cron.registered).toHaveLength(0);
    // …and the message blames node-cron, which loaded without any problem.
    expect(warned).toMatch(/node-cron not available/);
  });

  test('the reported reason carries the real error, never a guessed cause', () => {
    const cron = fakeCron();
    const logger = { ...silent, error: jest.fn() };

    const { failed } = registerJobs(cron, [
      { name: 'finance-overdue', schedule: '0 6 * * *', load: () => { throw new Error("Cannot find module './modules/nonexistent'"); } },
    ], { logger });

    expect(failed[0].error).toMatch(/nonexistent/);
    // The sentence the old handler printed without checking it.
    expect(failed[0].error).not.toMatch(/node-cron/);
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('nonexistent'));
  });

  test('a loader returning undefined is a named failure, not a scheduled task', () => {
    const cron = fakeCron();

    const { scheduled, failed } = registerJobs(cron, [
      { name: 'finance-overdue', schedule: '0 6 * * *', load: () => undefined },
    ], { logger: silent });

    expect(scheduled).toEqual([]);
    expect(failed[0].reason).toBe(JOB_FAILURE.NOT_A_FUNCTION);
    expect(cron.registered).toHaveLength(0); // undefined must never reach cron.schedule
  });

  test('an invalid cron expression is its own failure reason', () => {
    const cron = fakeCron();

    const { failed } = registerJobs(cron, [
      { name: 'typo', schedule: '0 2 * *', load: () => () => {} }, // four fields, not five
    ], { logger: silent });

    expect(failed[0].reason).toBe(JOB_FAILURE.BAD_SCHEDULE);
    expect(cron.registered).toHaveLength(0);
  });

  test('a scheduler that refuses the registration is isolated as well', () => {
    const cron = fakeCron();
    cron.schedule = jest.fn(() => { throw new Error('scheduler refused'); });

    const { scheduled, failed } = registerJobs(cron, [
      { name: 'x', schedule: '0 2 * * 0', load: () => () => {} },
    ], { logger: silent });

    expect(scheduled).toEqual([]);
    expect(failed[0].reason).toBe(JOB_FAILURE.SCHEDULE_THREW);
  });

  test('the manifest lets the caller decide what a partial registration means', () => {
    const cron = fakeCron();

    const manifest = registerJobs(cron, [
      { name: 'print-queue-sweep', schedule: '*/2 * * * *', load: () => () => {} },
      { name: 'finance-overdue',   schedule: '0 6 * * *',   load: () => { throw new Error('boom'); } },
    ], { logger: silent });

    expect(manifest.scheduled).toEqual(['print-queue-sweep']);
    expect(manifest.failed.map((f) => f.name)).toEqual(['finance-overdue']);
  });
});

describe('registerJobs — trigger clock (B9-②)', () => {
  test('the trigger clock is UTC, written in the code', () => {
    // The host TZ is set nowhere in this repository. The jobs compute in UTC
    // (competition.closing.cron: getUTCFullYear/getUTCMonth): letting node-cron
    // match on the container's local time closes every monthly competition a
    // month late west of Greenwich.
    expect(CRON_TIMEZONE).toBe('UTC');
  });

  test('NONE of the nine real jobs is registered without a time zone', () => {
    const cron = fakeCron();

    registerJobs(cron, projectJobs(), { timezone: CRON_TIMEZONE, logger: silent });

    expect(cron.registered).toHaveLength(9);
    for (const r of cron.registered) expect(r.opts.timezone).toBe('UTC');
  });

  test('the time zone is applied to EVERY registration', () => {
    const cron = fakeCron();

    registerJobs(cron, [
      { name: 'competition-closing', schedule: '5 0 1 * *', load: () => () => {} },
      { name: 'exam-anticheat',      schedule: '0 3 * * *', load: () => () => {} },
    ], { timezone: 'UTC', logger: silent });

    expect(cron.registered).toHaveLength(2);
    for (const r of cron.registered) expect(r.opts.timezone).toBe('UTC');
  });

  test('every task is named, so node-cron never logs an anonymous job', () => {
    const cron = fakeCron();

    registerJobs(cron, [
      { name: 'document-retention', schedule: '0 2 * * 0', load: () => () => {} },
    ], { logger: silent });

    expect(cron.registered[0].opts.name).toBe('document-retention');
  });
});

describe('projectJobs — the platform\'s nine real jobs', () => {
  test('all nine load from their facades and register', () => {
    const cron = fakeCron();

    const { scheduled, failed } = registerJobs(cron, projectJobs(), { timezone: 'UTC', logger: silent });

    expect(failed).toEqual([]);
    expect(scheduled).toHaveLength(9);
    expect(scheduled).toEqual(expect.arrayContaining([
      'document-retention', 'exam-anticheat', 'announcement-expiry',
      'competition-closing', 'notification-retry', 'finance-overdue',
      'finance-due-soon', 'print-queue-sweep', 'gaet-zombie-sweep',
    ]));
  });

  test('the nine schedules match the ones documented in CLAUDE.md §11', () => {
    const byName = Object.fromEntries(projectJobs().map((j) => [j.name, j.schedule]));

    expect(byName).toEqual({
      'document-retention':  '0 2 * * 0',
      'exam-anticheat':      '0 3 * * *',
      'announcement-expiry': '0 1 * * *',
      'competition-closing': '5 0 1 * *',
      'notification-retry':  '*/10 * * * *',
      'finance-overdue':     '0 6 * * *',
      // 07:00: after the 06:00 past-due transition, never before.
      'finance-due-soon':    '0 7 * * *',
      'print-queue-sweep':   '*/2 * * * *',
      // Course 12.4, finding ⑬: the boot sweep alone left young claims stuck.
      'gaet-zombie-sweep':   '*/5 * * * *',
    });
  });
});
