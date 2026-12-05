'use strict';

/**
 * @file showcase.journey.js
 * @description Institution showcase and "value delivered" report against a
 *   real, owned replica set: HTTP authorization, transactional audit append,
 *   redaction, optimistic concurrency, rollback on audit failure, cache
 *   invalidation, the expand-only preparation script, and the value figures
 *   checked against independent counts on the deterministic fixture.
 *   `npm run test:showcase`.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs'); const path = require('node:path'); const crypto = require('node:crypto');

if (process.env.NODE_ENV === 'production') throw new Error('Showcase journey refuses production');
const previousDirectory = process.cwd();
const runtime = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'erp-showcase-'));
process.chdir(runtime);
Object.assign(process.env, {
  NODE_ENV: 'test', JWT_SECRET: crypto.randomBytes(48).toString('hex'), REDIS_URL: '', AI_SERVICE_URL: '',
  DOC_STORAGE_PROVIDER: 'local', UPLOAD_DIR: path.join(runtime, 'uploads'),
  PORTAL_URL: 'https://portal.fixture.test', BRAND_NAME: 'Fixture Institute',
});
for (const key of Object.keys(process.env)) if (/SMTP|WHATSAPP|CLOUDINARY|MAIL_|TWILIO|SENDGRID|RESEND/.test(key)) process.env[key] = '';

const mongoose = require('mongoose'); const request = require('supertest');
const { seed, startEphemeralDatabase } = require('./seed');
const { assertTestDatabaseUri, ANCHOR_DATE } = require('./seed.config');
const { readAccounts } = require('./exports');
const { prepareAuditJournal } = require('../../scripts/prepare-audit-journal');
const { prepareAuthSessions } = require('../../scripts/prepare-auth-sessions');
const { prepareInstitutionShowcase } = require('../../scripts/prepare-institution-showcase');
const { constants: { MODE, SCOPE, ACTOR } } = require('../../modules/audit');
const AuditEvent = require('../../modules/audit/models/audit-event.model');
const InstitutionShowcase = require('../../modules/campus/models/institution-showcase.model');
const { TARGETS } = require('../../scripts/prepare-institution-showcase');
const { getCampusValue, clearValueCache } = require('../../modules/campus/campus.value.service');
const { VALUE_METRIC } = require('../../shared/constants/value-metrics.constants');

let passed = 0;
/** Record only assertion labels, never accounts, tokens or fixture data. */
function record(label) { passed += 1; console.log(`PASS ${label}`); }

async function main() {
  const handle = await startEphemeralDatabase();
  try {
    assertTestDatabaseUri(handle.uri);
    await mongoose.connect(handle.uri, { autoIndex: false, autoCreate: false });
    await seed({}); await prepareAuthSessions({ apply: true }); await prepareAuditJournal({ apply: true });

    const owned = TARGETS.flatMap(({ names }) => names ?? ['institution_showcase_singleton']).sort();
    const targetModels = TARGETS.map(({ model, exportName }) => (exportName
      ? require(`../../scripts/${model}`)[exportName] : require(`../../scripts/${model}`)));
    const indexNames = async () => (await Promise.all(targetModels.map((Model) => Model.collection.listIndexes()
      .toArray().then((rows) => rows.map((row) => row.name), () => [])))).flat();
    // The seed builds every declared index; an existing deployment has none of the owned ones yet.
    for (const Model of targetModels) {
      for (const name of await indexNames()) {
        if (owned.includes(name)) await Model.collection.dropIndex(name).catch(() => {});
      }
    }
    const dryRun = await prepareInstitutionShowcase();
    assert.deepEqual(dryRun.collections.flatMap((row) => row.planned).sort(), owned);
    assert.equal(await InstitutionShowcase.collection.listIndexes().toArray().then(() => true, () => false), false);
    const beforeApply = await indexNames();
    assert.ok(owned.every((name) => !beforeApply.includes(name)));
    record('dry-run reports the six owned indexes and creates nothing');
    await prepareInstitutionShowcase({ apply: true });
    assert.deepEqual((await prepareInstitutionShowcase({ apply: true })).collections.flatMap((row) => row.planned), []);
    const installed = await indexNames();
    assert.ok(owned.every((name) => installed.includes(name)));
    record('apply creates exactly the owned indexes and is idempotent');

    const app = require('../../app'); app.set('trust proxy', 'loopback');
    const catalog = readAccounts(); const accounts = Object.values(catalog.accounts).flat();
    const tokens = {}; let ip = 1;
    for (const [key, role, campus] of [['admin', 'ADMIN'], ['director', 'DIRECTOR'], ['manager', 'CAMPUS_MANAGER', catalog.campuses.A.id]]) {
      const actor = accounts.find((row) => row.role === role && (!campus || row.campusId === campus));
      const response = await request(app).post(actor.endpoint.split(' ')[1]).set('X-Forwarded-For', `192.0.2.${ip++}`)
        .send({ [actor.loginField]: actor.login, password: actor.password });
      assert.equal(response.status, 200); tokens[key] = { token: response.body.data.token, id: actor.id };
    }
    const Campus = mongoose.model('Campus');
    for (const campus of [catalog.campuses.A.id, catalog.campuses.B.id]) {
      await Campus.updateOne({ _id: campus }, { $set: { 'entitlement.plan': 'premium', 'entitlement.modules': [] } });
    }
    require('../../shared/lib/entitlement').cache.clear();

    const publicRead = (locale) => request(app).get('/api/campus/showcase').query({ locale });
    const patch = (who, body) => request(app).patch('/api/admin/showcase').auth(tokens[who].token, { type: 'bearer' }).send(body);
    const events = () => AuditEvent.find({ entityType: 'InstitutionShowcase' }).sort({ createdAt: 1, _id: 1 }).lean();

    const initial = await publicRead('fr');
    assert.equal(initial.status, 200);
    assert.equal(initial.body.data.mode, 'full'); assert.equal(initial.body.data.figures, null);
    assert.equal(initial.body.data.institutionName, 'Fixture Institute');
    assert.ok(initial.body.data.campuses.length >= 2);
    assert.ok(initial.body.data.campuses.every((campus) => campus.portal?.url.startsWith('https://portal.fixture.test/fr?slug=')));
    assert.equal(await InstitutionShowcase.countDocuments(), 0);
    record('an unconfigured deployment serves the default showcase without writing');

    assert.equal((await patch('director', { revision: 0, mode: 'login' })).status, 403);
    assert.equal((await patch('manager', { revision: 0, mode: 'login' })).status, 403);
    assert.equal(await InstitutionShowcase.countDocuments(), 0); assert.equal((await events()).length, 0);
    record('only ADMIN may change the showcase; refusals write nothing');

    const secret = 'Synthetic establishment headline';
    const saved = await patch('admin', { revision: 0, mode: 'institution', copy: { fr: { heroTitle: secret } } });
    assert.equal(saved.status, 200); assert.equal(saved.body.data.revision, 1);
    let rows = await events(); assert.equal(rows.length, 1);
    assert.equal(rows[0].scope, SCOPE.GLOBAL); assert.equal(rows[0].schoolCampus, null); assert.equal(rows[0].module, 'campus');
    assert.equal(rows[0].actor.kind, ACTOR.USER); assert.equal(String(rows[0].actor.id), tokens.admin.id);
    assert.deepEqual(rows[0].changes.find((change) => change.field === 'copy_fr_heroTitle'), { field: 'copy_fr_heroTitle', mode: MODE.REDACTED });
    assert.deepEqual(rows[0].changes.find((change) => change.field === 'mode'),
      { field: 'mode', mode: MODE.VALUE, hasBefore: true, hasAfter: true, before: 'full', after: 'institution' });
    assert.ok(!JSON.stringify(rows).includes(secret));
    record('a change commits with one global, redacted journal event');

    const after = await publicRead('fr');
    assert.equal(after.body.data.mode, 'institution'); assert.equal(after.body.data.productName, null);
    assert.deepEqual(after.body.data.copy.heroTitle, { text: secret, locale: 'fr' });
    record('the public payload reflects the change immediately in this process');

    const stale = await patch('admin', { revision: 0, mode: 'full' });
    assert.equal(stale.status, 409); assert.equal((await events()).length, 1);
    record('a stale revision is refused without a write or an event');

    const race = await Promise.all([
      patch('admin', { revision: 1, sections: { faq: false } }),
      patch('admin', { revision: 1, sections: { trust: false } }),
    ]);
    assert.deepEqual(race.map((response) => response.status).sort(), [200, 409]);
    assert.equal((await InstitutionShowcase.findOne().lean()).revision, 2); assert.equal((await events()).length, 2);
    record('concurrent saves from the same revision: exactly one wins');

    const before = await InstitutionShowcase.findOne().lean();
    const originalInsert = AuditEvent.collection.insertOne;
    AuditEvent.collection.insertOne = async () => { throw new Error('Synthetic journal failure'); };
    try {
      const failed = await patch('admin', { revision: 2, mode: 'login' });
      assert.equal(failed.status, 500);
    } finally { AuditEvent.collection.insertOne = originalInsert; }
    assert.deepEqual(await InstitutionShowcase.findOne().lean(), before); assert.equal((await events()).length, 2);
    record('a journal failure rolls the configuration change back');

    const noop = await patch('admin', { revision: 2, mode: 'institution' });
    assert.equal(noop.status, 200); assert.equal(noop.body.data.revision, 2); assert.equal((await events()).length, 2);
    record('a change that changes nothing writes nothing');

    assert.equal((await patch('admin', { revision: 2, mode: 'login' })).status, 200);
    const login = await publicRead('en');
    assert.deepEqual(Object.keys(login.body.data).sort(), ['institutionName', 'locale', 'mode']);
    record('login mode publishes nothing beyond mode, locale and name');

    // ── Value delivered ────────────────────────────────────────────────────
    const campusA = catalog.campuses.A.id; const campusB = catalog.campuses.B.id;
    const value = (who, campus, query = {}) => request(app).get(`/api/campus/${campus}/value`).query(query)
      .auth(tokens[who].token, { type: 'bearer' });
    assert.equal((await value('manager', campusB)).status, 403);
    const own = await value('manager', campusA);
    assert.equal(own.status, 200); assert.equal(own.body.data.campus.id, campusA); assert.equal(own.body.data.incomplete, false);
    assert.deepEqual(own.body.data.metrics.map((row) => row.key).sort(), Object.values(VALUE_METRIC).sort());
    assert.equal((await value('director', campusB, { period: '365d' })).status, 200);
    record('value report: a manager reads their own campus only; a director reads any');

    // Independent oracle: hand-written counts on the fixture, at the anchor date.
    clearValueCache();
    const now = new Date(ANCHOR_DATE.getTime() + 24 * 3600 * 1000);
    const report = await getCampusValue(campusA, '90d', { now });
    const range = { $gte: report.window.from, $lt: report.window.to };
    const oid = (id) => new mongoose.Types.ObjectId(id);
    const db = mongoose.connection.db;
    const expected = {
      [VALUE_METRIC.PAYMENTS_RECORDED]: await db.collection('feepayments').countDocuments({ schoolCampus: oid(campusA), paidAt: range }),
      [VALUE_METRIC.RESULTS_PUBLISHED]: await db.collection('results').countDocuments({ schoolCampus: oid(campusA), isDeleted: false, publishedAt: range }),
      [VALUE_METRIC.FAMILY_NOTIFICATIONS]: await db.collection('notifications').countDocuments({ schoolCampus: oid(campusA), channel: 'inapp', status: { $in: ['sent', 'read'] }, recipientModel: { $in: ['Student', 'Parent'] }, createdAt: range }),
      [VALUE_METRIC.ANNOUNCEMENTS_PUBLISHED]: await db.collection('announcements').countDocuments({ schoolCampus: oid(campusA), deletedAt: null, publishedAt: range }),
      [VALUE_METRIC.EXAM_SUBMISSIONS]: await db.collection('examsubmissions').countDocuments({ schoolCampus: oid(campusA), isDeleted: false, submittedAt: range }),
    };
    const measured = Object.fromEntries(report.metrics.map((row) => [row.key, row.value]));
    for (const [key, count] of Object.entries(expected)) {
      assert.ok(count > 0, `fixture must exercise ${key}`);
      assert.equal(measured[key], count, key);
    }
    const bothCampuses = await db.collection('feepayments').countDocuments({ paidAt: range });
    assert.ok(bothCampuses > measured[VALUE_METRIC.PAYMENTS_RECORDED]);
    record('value figures equal independent counts on real data, scoped to one campus');

    const plan = await mongoose.model('FeePayment').find({ schoolCampus: campusA, paidAt: range }).explain('queryPlanner');
    assert.match(JSON.stringify(plan.queryPlanner.winningPlan), /fee_payment_campus_paid/);
    record('the value count uses its owned index');

    await Campus.updateOne({ _id: campusA }, { $set: { 'entitlement.modules': [{ key: 'exam', state: 'hidden', setBy: 'admin' }] } });
    require('../../shared/lib/entitlement').cache.clear();
    const hidden = await value('manager', campusA);
    assert.equal(hidden.status, 200);
    assert.ok(!hidden.body.data.metrics.some((row) => row.module === 'exam'));
    record('a hidden module disappears from the value report at once');

    console.log(`Showcase journey: ${passed}/${passed} checks passed`);
  } finally {
    await require('../../shared/middleware/rate-limiter').shutdownRateLimiter();
    await mongoose.disconnect(); await handle.stop(); process.chdir(previousDirectory);
    fs.rmSync(runtime, { recursive: true, force: true });
  }
}

main().catch((error) => { console.error('Showcase journey failed:', error.message); process.exitCode = 1; });
