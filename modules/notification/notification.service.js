'use strict';

/**
 * @file notification.service.js — public API of the notifications foundation.
 *
 * This is the ONLY entry point for the other modules:
 *   require('../notification').service.notify({ ... })
 *
 * Responsibilities:
 *   - render a template per channel/locale (templates/index.js);
 *   - persist one Notification row per channel (repository);
 *   - attempt delivery of external channels best-effort (never throws);
 *   - expose the in-app inbox + the admin log + the retry.
 *
 * Decoupling: the caller provides the recipient's contact details (email/phone)
 * — the foundation NEVER queries the models of other modules (facade §3).
 */

const repo      = require('./notification.repository');
const channels  = require('./channels');
const templates = require('./templates');
const config    = require('../../shared/configs/general.config');
const privateContent = require('./notification.private');
const whatsapp = require('./whatsapp.service');
const { normalizePhone, REASONS } = require('../../shared/constants/whatsapp.constants');
const { featureOfTemplate, TEMPLATE_FEATURES } = require('./notification.features');
const { VALUE_METRIC } = require('../../shared/constants/value-metrics.constants');
const { metric } = require('../../shared/utils/value-window');
// Lazy: the entitlement service reaches the campus facade, which is a module hub.
const entitlementJobs = () => require('../../shared/lib/entitlement').jobs;

const Notification = require('./models/notification.model');
const CHANNELS = Notification.CHANNELS;

// Contact detail required per channel (inapp has none).
const contactFor = (channel, recipient) => {
  if (channel === 'email')    return recipient.email || null;
  if (channel === 'whatsapp') return normalizePhone(recipient.phone);
  return null;
};

/**
 * Sends a multi-channel notification to a recipient.
 *
 * @param {Object} params
 * @param {Object} params.recipient   { id, model, email?, phone?, campusId?, locale?, prefs? }
 *   `prefs` ({ inapp, email, whatsapp }) — email opt-outs are honoured when
 *   supplied (in-app is never gated). WhatsApp always uses
 *   current phone-bound consent instead of the legacy actor flag.
 * @param {string[]} [params.channels] subset of ['inapp','email','whatsapp'] (default ['inapp'])
 * @param {string} params.template     template key (see templates/index.js)
 * @param {Object} [params.data]       render variables
 * @param {string} [params.locale]     overrides the recipient's locale
 * @param {string} [params.groupKey]   optional grouping key
 * @returns {Promise<Object[]>} the created notifications (lean rows enriched with
 *   the status) — EMPTY when the sending module is not active on the recipient's
 *   campus (§9.4).
 */
async function notify({ recipient, channels: chans, template, data = {}, locale, groupKey = null, session = null }) {
  if (!recipient || !recipient.id || !recipient.model) {
    throw new Error('notify: recipient { id, model } is required');
  }
  if (!template || !templates.has(template)) {
    throw new Error(`notify: unknown template '${template}'`);
  }

  // Per-campus entitlement (design doc §9.4). Placed HERE, ahead of the render
  // and the persistence, so a suppressed emission leaves no row behind: an
  // in-app notification is as much an emission as an email — it appears in the
  // recipient's inbox under the name of a module their campus was told is off.
  // A missing campus, an unattributable template or an unreadable entitlement
  // all send (fail-open, §4.3): the foundation is a delivery backbone, and
  // silence is the one failure mode nobody reports.
  const feature = featureOfTemplate(template);
  if (feature && recipient.campusId
      && !(await entitlementJobs().isEmissionAllowed(recipient.campusId, feature))) {
    return [];
  }

  let requested = (Array.isArray(chans) && chans.length ? chans : ['inapp'])
    .filter((c) => CHANNELS.includes(c));
  if (!requested.length) throw new Error('notify: no valid channel requested');

  // Honour the recipient's notification preferences when the caller supplies them.
  // Per the facade rule (§3) the foundation never queries the recipient's model —
  // the emitter passes `prefs` in alongside the contact details. The in-app inbox
  // is the baseline and is NEVER gated. Email follows this legacy flag;
  // WhatsApp is gated by current consent at delivery, even without `prefs`.
  const prefs = recipient.prefs;
  if (prefs && typeof prefs === 'object') {
    requested = requested.filter((c) => c === 'inapp' || c === 'whatsapp' || prefs[c] !== false);
    if (!requested.length) requested = ['inapp']; // always keep an inbox copy
  }

  const useLocale = locale || recipient.locale || templates.DEFAULT_LOCALE;
  const maxAttempts = config.notification.maxAttempts;

  // 1) Build + persist one row per channel (snapshot of the render).
  const rows = requested.map((channel) => {
    const { subject, body } = templates.render(template, channel, data, useLocale);
    return privateContent.protect({
      recipientId:    recipient.id,
      recipientModel: recipient.model,
      schoolCampus:   recipient.campusId || null,
      channel,
      template,
      locale: useLocale,
      data,
      subject,
      body,
      to: contactFor(channel, recipient),
      status: session && channel === 'inapp' ? 'sent' : 'pending',
      attempts: 0,
      maxAttempts,
      groupKey,
    });
  });

  const created = await (session ? repo.createMany(rows, { session }) : repo.createMany(rows));

  // 2) Deliver (best-effort, never throws to the caller).
  const statuses = session ? null : await Promise.all(created.map(async (doc) => {
    if (doc.channel !== 'whatsapp') return deliver(doc);
    const claimed = await repo.claimForSend(doc._id);
    return claimed ? deliver(claimed) : 'sending';
  }));

  return created.map((doc, index) => ({
    ...privateContent.publicRow(doc), ...(statuses && { status: statuses[index] }),
  }));
}

/**
 * Attempts delivery of ONE row and updates its status. Never throws.
 * @param {Object} doc  Notification document/lean (must have _id, channel, to, subject, body)
 */
async function deliver(doc) {
  const channel = channels.get(doc.channel);
  try {
    const feature = featureOfTemplate(doc.template);
    if (feature && doc.schoolCampus && !(await entitlementJobs().isEmissionAllowed(doc.schoolCampus, feature))) {
      await repo.markSkipped(doc._id, doc.channel === 'whatsapp' ? REASONS.MODULE : 'The emitting module is not enabled');
      return 'skipped';
    }
    if (!channel) {
      await repo.markSkipped(doc._id, `Unknown channel '${doc.channel}'`);
      return 'skipped';
    }
    // in-app: persistence is enough → sent. External: skip if not configured.
    if (doc.channel !== 'inapp' && !channel.isConfigured()) {
      await repo.markSkipped(doc._id, doc.channel === 'whatsapp' ? REASONS.CONFIG : `Channel '${doc.channel}' not configured`);
      return 'skipped';
    }
    if (doc.channel !== 'inapp' && !doc.to) {
      await repo.markSkipped(doc._id, doc.channel === 'whatsapp' ? REASONS.PHONE : `No ${doc.channel} address for recipient`);
      return 'skipped';
    }
    if (doc.channel === 'whatsapp') {
      const prepared = await whatsapp.prepare(doc);
      if (prepared.reason) {
        await repo.markSkipped(doc._id, prepared.reason);
        return 'skipped';
      }
      const fence = await repo.startWhatsappSubmission(doc._id, config.notification.whatsapp.phoneNumberId, normalizePhone(doc.to));
      if (fence.modifiedCount !== 1) return 'sending';
      const accepted = await channel.send({ to: doc.to, template: prepared.template, notificationId: doc._id });
      await repo.acceptWhatsapp(doc._id, accepted.messageId);
      return 'sent';
    }
    const rendered = privateContent.reveal(doc);
    if (doc.template === 'admission.access') {
      const token = new URLSearchParams(new URL(rendered.data.link).hash.slice(1)).get('access');
      try { await require('../partner').service.admissionAccess.authenticate(token); } catch (error) {
        if (error.statusCode !== 410) throw error;
        await repo.markSkipped(doc._id, 'Private dossier access is no longer valid');
        return 'skipped';
      }
    }
    await channel.send({ to: doc.to, subject: rendered.subject, body: rendered.body });
    await repo.markSent(doc._id);
    return 'sent';
  } catch (err) {
    await repo.markFailed(doc._id, doc.channel === 'whatsapp' ? REASONS.FAILED
      : doc.privatePayload ? 'Private notification delivery failed' : (err.message || String(err)));
    return 'failed';
  }
}

// ── In-app inbox (consumed by the controllers) ───────────────────────────────

const getInbox = async ({ recipientId, unreadOnly = false, page = 1, limit = 20 }) => {
  const skip = (Math.max(1, page) - 1) * limit;
  const [data, total] = await Promise.all([
    repo.findInbox({ recipientId, unreadOnly, skip, limit }),
    repo.countInbox({ recipientId, unreadOnly }),
  ]);
  return {
    data: data.map((row) => {
      try { return privateContent.publicRow(privateContent.reveal(row)); } catch {
        return privateContent.publicRow(row);
      }
    }),
    total, page: Math.max(1, page), limit,
  };
};

const getUnreadCount = (recipientId) => repo.countUnread(recipientId);
const markRead       = async (id, recipientId) => (await repo.markRead(id, recipientId)).modifiedCount > 0;
const markAllRead    = async (recipientId) => (await repo.markAllRead(recipientId)).modifiedCount;

// ── Admin log + manual retry ──────────────────────────────────────────────────

const getLog = ({ campusFilter, channel, status, recipientId, search, page = 1, limit = 20 }) => {
  const skip = (Math.max(1, page) - 1) * limit;
  return repo.paginateLog({ campusFilter, channel, status, recipientId, search, skip, limit });
};

/**
 * Manually replays a send (admin). Idempotent on terminal states: an already
 * delivered (`sent`/`read`) row is NOT re-sent, preventing duplicate emails /
 * WhatsApp messages from an accidental double click.
 * @returns {Promise<string>} resulting status
 */
const retryOne = async (id, campusFilter = {}) => {
  const doc = await repo.findById(id, campusFilter);
  if (!doc) throw new Error('Notification not found');
  if (doc.channel === 'whatsapp' && doc.whatsapp?.submissionStartedAt) return doc.status;
  if (doc.channel === 'inapp') return doc.status === 'read' ? 'read' : 'sent';
  if (doc.status === 'sent' || doc.status === 'read') return doc.status;
  // Atomic claim so a manual replay never races the cron (or another admin) on the
  // same row. A null claim means the row is already in flight or terminal.
  const claimed = await repo.claimForRetry(id, campusFilter);
  if (!claimed) {
    const current = await repo.findById(id, campusFilter);
    return current ? current.status : 'sent';
  }
  return deliver(claimed);
};

// ── Cron: flush pending / recoverable-failure external sends ───────────────────

// In-process re-entrancy guard: cheap protection against a batch outlasting the
// cron interval within ONE process (node-cron does not serialize runs). The
// cross-instance guarantee comes from the per-row atomic claim below.
let retryJobRunning = false;

// A row stuck in `sending` longer than this was abandoned by a dead worker and is
// requeued to `failed` so it can be retried. Override via env if sends are slow.
const STALE_CLAIM_MS = parseInt(process.env.NOTIFICATION_CLAIM_STALE_MS || String(5 * 60 * 1000), 10);

const runRetryJob = async () => {
  if (retryJobRunning) {
    console.warn('📨 [notifications] retry skipped: previous run still in progress');
    return { processed: 0, sent: 0, failed: 0, skipped: 0, skippedRun: true };
  }
  retryJobRunning = true;
  try {
    // 1) Recover rows abandoned mid-send by a dead worker (status stuck at `sending`).
    await repo.requeueStaleSending(new Date(Date.now() - STALE_CLAIM_MS));

    // 2) Claim + deliver. Under horizontal scaling, only the instance that wins the
    //    atomic claim delivers a given row; the others see null and skip it, so no
    //    duplicate email / WhatsApp is ever sent.
    const candidates = await repo.findDeliverable(50);
    let sent = 0, failed = 0, skipped = 0, processed = 0;
    for (const cand of candidates) {
      const doc = await repo.claimForSend(cand._id);
      if (!doc) continue; // another instance already claimed this row
      processed += 1;
      const r = await deliver(doc);
      if (r === 'sent') sent += 1;
      else if (r === 'failed') failed += 1;
      else skipped += 1;
    }
    if (processed) {
      console.log(`📨 [notifications] retry: ${sent} sent, ${failed} failed, ${skipped} skipped`);
    }
    return { processed, sent, failed, skipped };
  } finally {
    retryJobRunning = false;
  }
};

/** Recipients counted as "students and families" by the value report. */
const FAMILY_RECIPIENTS = Object.freeze(['Student', 'Parent']);

/**
 * Templates attributed to finance — the payment reminders and due notices.
 * Derived from the attribution table so a new finance template is counted
 * without a second list to keep in step.
 */
const FINANCE_TEMPLATES = Object.freeze(Object.keys(TEMPLATE_FEATURES)
  .filter((template) => TEMPLATE_FEATURES[template] === 'finance'));

/**
 * "Value delivered" metrics owned by the notification foundation.
 * Payment reminders are attributed to `finance`: they disappear from the report
 * with the module that emits them.
 *
 * @param {{ campusId: string, windows: object }} params
 * @returns {Promise<Array<{ key: string, module: string, value: number, previous: number }>>}
 */
async function measureValue({ campusId, windows }) {
  const [family, reminders] = await Promise.all([
    repo.countInboxDeliveries({ campusId, recipientModels: FAMILY_RECIPIENTS, windows }),
    repo.countInboxDeliveries({ campusId, recipientModels: FAMILY_RECIPIENTS, templates: FINANCE_TEMPLATES, windows }),
  ]);
  return [
    metric(VALUE_METRIC.FAMILY_NOTIFICATIONS, 'notification', family),
    metric(VALUE_METRIC.PAYMENT_REMINDERS, 'finance', reminders),
  ];
}

module.exports = {
  measureValue,
  notify,
  deliver,
  getInbox,
  getUnreadCount,
  markRead,
  markAllRead,
  getLog,
  retryOne,
  runRetryJob,
  CHANNELS,
  TEMPLATE_KEYS: templates.TEMPLATE_KEYS,
  whatsapp,
};
