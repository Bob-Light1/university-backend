'use strict';

/**
 * @file referral.js
 * @description Single source of truth for partner referral URLs and QR targets.
 *
 * The referral link is DERIVED from the partnerCode at read time — never
 * persisted as an authoritative value — so changing the portal base URL
 * re-points every existing partner's link without a data migration, and stale
 * stored values can never be served.
 *
 * Canonical funnel: the public marketing portal (PORTAL_URL). Partners share a
 * short, re-pointable `/r/{code}` link (QR codes encode `/r/{code}?src=qr`); the
 * portal's redirector forwards it to its landing as `?ref=CODE` (+ `src` to tell
 * a scanned QR from a shared link). Keeping the link short and indirect means the
 * landing path can change without reissuing any printed material or QR code.
 */

const { toPublicUrl } = require('./public-url');

const DEFAULT_PORTAL_BASE = 'http://localhost:3000';

/**
 * Normalizes a base URL: trims and drops any trailing slash(es) so callers can
 * always append a path that starts with '/'. Prevents the `//path` double-slash
 * bug that arises when the env value ends with a slash.
 * @param {string} url
 * @returns {string}
 */
const normalizeBaseUrl = (url) => String(url || '').trim().replace(/\/+$/, '');

/**
 * Resolves the public portal base URL from the environment. PORTAL_URL is the
 * Next.js marketing portal — the single canonical pre-registration funnel.
 *
 * PORTAL_URL doubles as a CORS allowlist and app.js accepts a comma-separated
 * list there (apex + www, staging…). Links use the FIRST entry: concatenating
 * the list produced an unusable URL on every referral link and QR code.
 * @returns {string}
 */
const getPortalBase = () => {
  const first = String(process.env.PORTAL_URL || '').split(',').map((entry) => entry.trim()).find(Boolean);
  return normalizeBaseUrl(first || DEFAULT_PORTAL_BASE);
};

/**
 * The portal base a page read by visitors may link to, or null. Same resolution
 * as getPortalBase(), but refuses anything that is not credential-free https
 * (loopback http is tolerated outside production), so a deployment that forgot
 * PORTAL_URL publishes no link rather than a link to `localhost`.
 * @returns {string|null}
 */
const getPublicPortalBase = () => {
  const base = toPublicUrl(getPortalBase());
  return base ? normalizeBaseUrl(base) : null;
};

/**
 * Builds the public short referral URL a partner shares to drive pre-registrations:
 * `${PORTAL}/r/{CODE}`. Derived solely from the partnerCode; pass `{ src: 'qr' }`
 * for the QR-encoded variant (`?src=qr`) so scan-vs-click attribution can be
 * distinguished downstream. The portal's `/r/{code}` route redirects to its
 * landing carrying `?ref=CODE` (+ `src`).
 *
 * @param {string} code — partnerCode
 * @param {{ src?: string }} [opts]
 * @returns {string|null} null when no code is provided
 */
const buildReferralUrl = (code, { src } = {}) => {
  if (!code) return null;
  const slug = encodeURIComponent(String(code).toUpperCase().trim());
  const query = src ? `?src=${encodeURIComponent(src)}` : '';
  return `${getPortalBase()}/r/${slug}${query}`;
};

module.exports = {
  normalizeBaseUrl,
  getPortalBase,
  getPublicPortalBase,
  buildReferralUrl,
};
