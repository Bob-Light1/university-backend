'use strict';

/**
 * @file public-url.js
 * @description Validation of URLs that end up rendered on a page a third party
 *   reads (public showcase, portal links, campus logos).
 *
 * A stored URL is shown to visitors who never chose it: an `http:` asset is
 * mixed content, a `javascript:` value is script, and embedded credentials
 * leak a secret into every page view. Only credential-free `https:` is public;
 * loopback `http:` is tolerated outside production so a local stack works.
 */

const LOOPBACK_HOSTS = Object.freeze(new Set(['localhost', '127.0.0.1', '[::1]']));
const MAX_URL_LENGTH = 2048;

/**
 * Returns the normalized URL when it is safe to publish, otherwise null.
 *
 * @param {unknown} value
 * @param {{ allowLoopbackHttp?: boolean }} [options] — defaults to true outside production
 * @returns {string|null}
 */
const toPublicUrl = (value, { allowLoopbackHttp = process.env.NODE_ENV !== 'production' } = {}) => {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.length > MAX_URL_LENGTH) return null;

  let url;
  try { url = new URL(raw); } catch { return null; }

  if (url.username || url.password) return null;
  if (url.protocol === 'https:') return url.href;
  if (url.protocol === 'http:' && allowLoopbackHttp && LOOPBACK_HOSTS.has(url.hostname)) return url.href;
  return null;
};

module.exports = { toPublicUrl, MAX_URL_LENGTH };
