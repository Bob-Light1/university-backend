'use strict';

/**
 * @file gaet.zombie-sweep.test.js
 * @description The GAET zombie sweep as a periodic job (course 12.4, finding ⑬).
 *
 * The sweep used to run once, at boot. A generation claimed less than 15 minutes
 * before a crash was still GENERATING when the next boot ran it, and nothing
 * looked at it again until another restart: the constraint refused every new
 * generation (409) for hours or days. It now also runs every five minutes.
 *
 * A periodic sweep meets live jobs, which a boot sweep never did: a generation
 * still queued or running in this process (or in the shared BullMQ queue) can be
 * older than the threshold. The sweep therefore excludes the constraints the
 * queue still holds; age alone no longer decides.
 */

jest.mock('../../modules/gaet/gaet-constraint.model', () => {
  // The real enums, so the facade (routes, validation) loads for the schedule test.
  const { GAET_STATUS, ROOM_TYPE } = jest.requireActual('../../modules/gaet/gaet-constraint.model');
  return {
    GAET_STATUS,
    ROOM_TYPE,
    updateMany: jest.fn(() => Promise.resolve({ modifiedCount: 2 })),
  };
});
jest.mock('../../modules/gaet/gaet.queue', () => ({
  heldConstraintIds: jest.fn(),
  shutdownQueue:     jest.fn(),
}));

const GaetConstraint = require('../../modules/gaet/gaet-constraint.model');
const queue = require('../../modules/gaet/gaet.queue');
const repo = require('../../modules/gaet/gaet.repository');
const service = require('../../modules/gaet/gaet.service');
const { projectJobs } = require('../../shared/lib/register-jobs');
const { FEATURE_CRONS, CRON_NATURE } = require('../../shared/constants/features.constants');

const HELD = ['64b000000000000000000001', '64b000000000000000000002'];

beforeEach(() => jest.clearAllMocks());

describe('recoverZombies — repository', () => {
  test('leaves the constraints the queue still holds out of the update', async () => {
    await repo.recoverZombies(15 * 60 * 1000, HELD);

    const [filter, update] = GaetConstraint.updateMany.mock.calls[0];
    expect(filter.status).toBe('GENERATING');
    expect(filter.generatingStartedAt.$lt).toBeInstanceOf(Date);
    expect(filter._id).toEqual({ $nin: HELD });
    expect(update.$set.status).toBe('FAILED');
  });

  test('with nothing held, the filter is the boot-time one', async () => {
    await repo.recoverZombies(15 * 60 * 1000);

    const [filter] = GaetConstraint.updateMany.mock.calls[0];
    expect(filter._id).toEqual({ $nin: [] });
  });
});

describe('recoverZombieJobs — service', () => {
  test('asks the queue what it holds before sweeping, and reports the count', async () => {
    queue.heldConstraintIds.mockResolvedValue(HELD);

    const recovered = await service.recoverZombieJobs();

    expect(queue.heldConstraintIds).toHaveBeenCalledTimes(1);
    expect(GaetConstraint.updateMany.mock.calls[0][0]._id).toEqual({ $nin: HELD });
    expect(recovered).toBe(2);
  });

  test('logs a recovery itself: from the cron it is the only trace of a lost generation', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    queue.heldConstraintIds.mockResolvedValue([]);

    await service.recoverZombieJobs();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('Recovered 2 zombie'));

    warn.mockClear();
    GaetConstraint.updateMany.mockResolvedValueOnce({ modifiedCount: 0 });
    await service.recoverZombieJobs();
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });

  test('does not sweep when the queue cannot say what it holds', async () => {
    // A Redis outage must not turn every long-queued generation into a FAILED one.
    queue.heldConstraintIds.mockRejectedValue(new Error('Redis unreachable'));

    await expect(service.recoverZombieJobs()).rejects.toThrow('Redis unreachable');
    expect(GaetConstraint.updateMany).not.toHaveBeenCalled();
  });
});

describe('gaet-zombie-sweep — schedule', () => {
  test('runs every five minutes, through the GAET facade', () => {
    const job = projectJobs().find((entry) => entry.name === 'gaet-zombie-sweep');

    expect(job).toBeDefined();
    expect(job.schedule).toBe('*/5 * * * *');
    expect(job.load()).toBe(require('../../modules/gaet').service.recoverZombieJobs);
  });

  test('is hygiene: it keeps running for a campus whose GAET module is off', () => {
    const entry = FEATURE_CRONS.find((cron) => cron.name === 'gaet-zombie-sweep');

    expect(entry).toMatchObject({ feature: 'gaet', nature: CRON_NATURE.HYGIENE });
  });
});
