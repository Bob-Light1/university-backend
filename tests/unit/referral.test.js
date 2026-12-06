'use strict';

/**
 * @file referral.test.js
 * @description Portal base resolution shared by referral links, admission
 *   access links and the public showcase.
 *
 * PORTAL_URL is also the CORS allowlist, and app.js accepts a comma-separated
 * list there. Concatenating that list into a link produced
 * `https://a.example,https://b.example/r/CODE` — a dead link printed on QR codes.
 */
const { getPortalBase, getPublicPortalBase, buildReferralUrl } = require('../../shared/utils/referral');

const ORIGINAL = { PORTAL_URL: process.env.PORTAL_URL, NODE_ENV: process.env.NODE_ENV };

afterEach(() => {
  for (const [key, value] of Object.entries(ORIGINAL)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('getPortalBase', () => {
  test('uses the first entry of a comma-separated PORTAL_URL', () => {
    process.env.PORTAL_URL = ' https://portal.example.edu/ , https://www.portal.example.edu ';
    expect(getPortalBase()).toBe('https://portal.example.edu');
    expect(buildReferralUrl('ab12')).toBe('https://portal.example.edu/r/AB12');
  });

  test('keeps the local development default when unset', () => {
    delete process.env.PORTAL_URL;
    expect(getPortalBase()).toBe('http://localhost:3000');
  });
});

describe('getPublicPortalBase — the base a public page may link to', () => {
  test('returns an https base', () => {
    process.env.PORTAL_URL = 'https://portal.example.edu/';
    expect(getPublicPortalBase()).toBe('https://portal.example.edu');
  });

  test('refuses the localhost default in production', () => {
    delete process.env.PORTAL_URL;
    process.env.NODE_ENV = 'production';
    expect(getPublicPortalBase()).toBeNull();
  });

  test('accepts loopback http outside production', () => {
    delete process.env.PORTAL_URL;
    process.env.NODE_ENV = 'test';
    expect(getPublicPortalBase()).toBe('http://localhost:3000');
  });

  test.each(['http://portal.example.edu', 'https://user:secret@portal.example.edu', 'javascript:alert(1)'])(
    'refuses %s', (value) => {
      process.env.PORTAL_URL = value;
      process.env.NODE_ENV = 'production';
      expect(getPublicPortalBase()).toBeNull();
    },
  );
});
