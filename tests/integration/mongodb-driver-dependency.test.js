'use strict';

/**
 * @file mongodb-driver-dependency.test.js
 * @description Real-driver regressions for the MongoDB Node.js driver advisories
 * fixed in 7.8.0, exercised through the driver Mongoose itself loads
 * (`mongoose.mongo`), not a second copy.
 *
 * - GHSA-qmhq-mh7j-xr7c: a crafted SRV target ending in the parent domain passed
 *   the same-domain check while the host the driver built stopped at a `/`, so a
 *   `mongodb+srv://` deployment could be redirected to a host the attacker owns
 *   (TLS does not help: the certificate is checked against that host). DNS answers
 *   are stubbed; no network lookup is made.
 * - GHSA-77w5-j825-v4qm: with `timeoutMS` set, a write that timed out after being
 *   sent left its reply on a pooled connection, where the next operation read it.
 *   The fixed driver ignores `timeoutMS`; no source here sets it.
 *
 * Both probes run in a child process. Driver 7 loads `os` through a dynamic
 * `import()`, which Jest's module sandbox refuses: inside Jest the handshake goes
 * out without client metadata and the server rejects it ("Missing required
 * sub-document 'driver'"). Database journeys already run as plain Node scripts.
 */

const path = require('node:path');
const { spawnSync } = require('node:child_process');

/**
 * Runs `body` with `mongoose` in scope in an isolated Node process and returns
 * the JSON value it passes to `report()`.
 *
 * @param {string} body
 * @param {RegExp} [expectedStderr] Warning the probe is expected to print; none otherwise.
 * @returns {any}
 */
const probe = (body, expectedStderr) => {
  const code = `
    const mongoose = require('mongoose');
    const report = (value) => process.stdout.write(JSON.stringify(value));
    Promise.resolve().then(async () => {
      ${body}
    }).catch((error) => {
      console.error(error.stack);
      process.exitCode = 1;
    });
  `;
  const result = spawnSync(process.execPath, ['-e', code], {
    cwd: path.resolve(__dirname, '../..'),
    encoding: 'utf8',
    timeout: 80000,
  });
  expect(result.error).toBeUndefined();
  // An expected warning is the only stderr tolerated, and only on success: a failed
  // probe always shows its stack.
  const tolerated = expectedStderr && result.status === 0 && expectedStderr.test(result.stderr);
  expect({ status: result.status, stderr: tolerated ? '' : result.stderr }).toEqual({ status: 0, stderr: '' });
  if (expectedStderr) expect(result.stderr).toMatch(expectedStderr);
  return JSON.parse(result.stdout);
};

/**
 * Connects through `mongodb+srv://cluster.example.com` with the SRV answer
 * replaced by `target` and reports what the driver did. Both DNS entry points
 * are stubbed: driver 6 calls `resolveSrv` / `resolveTxt`, driver 7 calls
 * `resolve(name, 'SRV' | 'TXT')`.
 *
 * @param {string} target SRV record target served for the cluster name.
 * @returns {{ opened: string[], looked: string[], failed: boolean }}
 */
const connectThroughSrv = (target) => probe(`
  const dns = require('node:dns');
  const looked = [];
  const srv = async () => [{ name: ${JSON.stringify(target)}, port: 27017, priority: 0, weight: 0 }];
  const txt = async () => { throw Object.assign(new Error('no TXT record'), { code: 'ENODATA' }); };
  dns.promises.resolveSrv = srv;
  dns.promises.resolveTxt = txt;
  dns.promises.resolve = async (name, type) => (type === 'SRV' ? srv() : txt());
  dns.lookup = (hostname, options, callback) => {
    looked.push(hostname);
    (typeof options === 'function' ? options : callback)(Object.assign(new Error('offline probe'), { code: 'ENOTFOUND' }));
  };
  const client = new mongoose.mongo.MongoClient('mongodb+srv://cluster.example.com/probe', { serverSelectionTimeoutMS: 500 });
  const opened = [];
  client.on('serverOpening', (event) => opened.push(event.address));
  const failed = await client.connect().then(() => false, () => true);
  await client.close().catch(() => {});
  report({ opened, looked, failed });
`);

describe('MongoDB driver SRV target validation (GHSA-qmhq-mh7j-xr7c)', () => {
  test('a legitimate target under the parent domain is contacted (the DNS stub is live)', () => {
    const outcome = connectThroughSrv('node1.example.com');
    expect(outcome.opened).toEqual(['node1.example.com:27017']);
    expect(outcome.looked).toContain('node1.example.com');
  });

  test('a crafted target that only ends in the parent domain is refused before any connection', () => {
    const outcome = connectThroughSrv('attacker.invalid/.example.com');
    expect(outcome.failed).toBe(true);
    expect(outcome.opened).toEqual([]);
    expect(outcome.looked).toEqual([]);
  });
});

describe('MongoDB driver timeoutMS (GHSA-77w5-j825-v4qm)', () => {
  test('timeoutMS no longer cuts a sent operation short', () => {
    const values = probe(`
      const { MongoMemoryServer } = require('mongodb-memory-server');
      // Same launch budget as the fixture seed: a loaded machine starts mongod slowly.
      const server = await MongoMemoryServer.create({ instance: { launchTimeout: 60000 } });
      try {
        // Seeded without timeoutMS, so the probe below times only the slow read.
        const setup = new mongoose.mongo.MongoClient(server.getUri());
        try { await setup.db('driver_probe').collection('slow').insertOne({ value: 1 }); } finally { await setup.close(); }
        const client = new mongoose.mongo.MongoClient(server.getUri(), { timeoutMS: 100 });
        try {
          // Server-side sleep longer than the budget: the vulnerable driver throws
          // MongoOperationTimeoutError after sending the command; the fixed one
          // ignores timeoutMS and reads the operation's own reply.
          const documents = await client.db('driver_probe').collection('slow').find({ $where: 'sleep(400) || true' }).toArray();
          report(documents.map((document) => document.value));
        } finally { await client.close(); }
      } finally { await server.stop(); }
    `, /timeoutMS has no effect/);
    expect(values).toEqual([1]);
  }, 100000);
});
