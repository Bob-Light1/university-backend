'use strict';

/**
 * @file print-job.shutdown.test.js
 * @description Shutdown contract of the print queue worker (`drainPrintQueue`).
 *
 * A print job runs outside any HTTP request: `kick()` starts it after the API has
 * answered 202, and the cron sweep picks up the rest. The process shutdown therefore
 * cannot wait for it through the HTTP server. Without a drain, MongoDB and the
 * Puppeteer pool were closed under the job, which stayed PROCESSING until the
 * stale sweep requeued it fifteen minutes later.
 *
 * The drain stops claiming, lets the target being rendered finish, hands the rest
 * of the job back to PENDING (the next process resumes it), and resolves when no
 * job is being processed. The worker state is per process, so every test loads a
 * fresh copy of the module.
 */

jest.mock('../../modules/academic-print/print-job.repository');
jest.mock('../../modules/academic-print/academic-pdf.service', () => ({
  generateAcademicPdf: jest.fn(),
  savePrintPdf:        jest.fn().mockResolvedValue('/tmp/x.pdf'),
}));
jest.mock('../../modules/student', () => ({
  service: { getStudentForPrint: jest.fn(), listClassStudentsForList: jest.fn() },
}));
jest.mock('../../modules/class', () => ({
  service: { getClassName: jest.fn(), getClassNameInCampus: jest.fn() },
}));
jest.mock('../../modules/result', () => ({ service: { getTranscriptForPrint: jest.fn() } }));

let repo;
let pdf;
let processor;

const makeJob = (id = 'job-1') => ({
  _id:      id,
  type:     'STUDENT_CARD',
  campusId: 'campus-1',
  params:   {},
  targets:  [{ id: 's1', name: 'A A' }, { id: 's2', name: 'B B' }, { id: 's3', name: 'C C' }],
  progress: { total: 3, done: 0, failed: 0 },
  results:  [],
});

/** A promise and the function that settles it. */
const deferred = () => {
  let resolve;
  const promise = new Promise((r) => { resolve = r; });
  return { promise, resolve };
};

/** Yields to the event loop until `predicate` holds (bounded). */
const until = async (predicate) => {
  for (let i = 0; i < 100 && !predicate(); i += 1) {
    await new Promise((r) => setImmediate(r));
  }
  if (!predicate()) throw new Error('condition never became true');
};

beforeEach(() => {
  jest.resetModules();
  repo      = require('../../modules/academic-print/print-job.repository');
  pdf       = require('../../modules/academic-print/academic-pdf.service');
  processor = require('../../modules/academic-print/print-job.processor');
  require('../../modules/student').service.getStudentForPrint
    .mockImplementation(async (id) => ({ _id: id, matricule: `M-${id}` }));

  repo.touchProcessing.mockResolvedValue({ status: 'PROCESSING' });
  repo.pushSuccess.mockResolvedValue({});
  repo.pushFailure.mockResolvedValue({});
  repo.finalize.mockResolvedValue({});
  repo.release.mockResolvedValue({});
  repo.requeueStale.mockResolvedValue({});
  pdf.generateAcademicPdf.mockResolvedValue(Buffer.from('%PDF'));
});

describe('drainPrintQueue', () => {
  test('a kicked job finishes its current target, then goes back to PENDING', async () => {
    const render = deferred();
    pdf.generateAcademicPdf.mockReturnValueOnce(render.promise);
    repo.claim.mockResolvedValue(makeJob());

    processor.kick('job-1');
    await until(() => pdf.generateAcademicPdf.mock.calls.length === 1);

    let drained = false;
    const drain = processor.drainPrintQueue().then(() => { drained = true; });
    await new Promise((r) => setImmediate(r));
    expect(drained).toBe(false); // the target being rendered is not abandoned

    render.resolve(Buffer.from('%PDF'));
    await drain;

    expect(repo.pushSuccess).toHaveBeenCalledTimes(1);   // s1 kept
    expect(pdf.generateAcademicPdf).toHaveBeenCalledTimes(1); // s2, s3 left for the next process
    expect(repo.release).toHaveBeenCalledWith('job-1');
    expect(repo.finalize).not.toHaveBeenCalled();
  });

  test('the sweep claims no further job once the drain has started', async () => {
    const render = deferred();
    pdf.generateAcademicPdf.mockReturnValueOnce(render.promise);
    repo.findClaimablePendingIds.mockResolvedValue([{ _id: 'job-1' }, { _id: 'job-2' }]);
    repo.claim.mockImplementation(async (id) => makeJob(id));

    const sweep = processor.runPrintQueueJob();
    await until(() => pdf.generateAcademicPdf.mock.calls.length === 1);

    const drain = processor.drainPrintQueue();
    render.resolve(Buffer.from('%PDF'));
    await Promise.all([drain, sweep]);

    expect(repo.claim).toHaveBeenCalledTimes(1);
    expect(repo.claim).toHaveBeenCalledWith('job-1');
    expect(repo.release).toHaveBeenCalledWith('job-1');
  });

  test('a job kicked after the drain started is left PENDING for the next process', async () => {
    await processor.drainPrintQueue();

    processor.kick('job-3');
    await new Promise((r) => setImmediate(r));

    expect(repo.claim).not.toHaveBeenCalled();
  });

  test('resolves at once when no job is being processed', async () => {
    await expect(processor.drainPrintQueue()).resolves.toBeUndefined();
    expect(repo.release).not.toHaveBeenCalled();
  });
});
