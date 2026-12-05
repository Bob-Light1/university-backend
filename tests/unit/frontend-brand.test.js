'use strict';

/**
 * @file frontend-brand.test.js
 * @description Executes the SPA's real `resolveBrand()` (brick 2) and pins the
 *   commercial destination rules.
 *
 * The resolver fell back to a hard-coded personal mailbox when
 * `VITE_SALES_EMAIL` was unset, so every deployment that never configured a
 * sales channel — including an institution's own showcase — published a
 * "Request a demo" link to an address nobody at that institution owns.
 *
 * The SPA has no test runner, so the backend executes the source: it is
 * compiled with the frontend's own esbuild (`import.meta.env` → injected
 * object) and run in a VM. When the sibling checkout is absent the suite skips
 * visibly rather than passing (precedent: entitlement.frontend-keys.test.js).
 */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const FRONTEND = path.resolve(__dirname, '../../../frontend');
const BRAND_SOURCE = path.join(FRONTEND, 'src/config/brand.js');
const ESBUILD = path.join(FRONTEND, 'node_modules/esbuild');
const available = fs.existsSync(BRAND_SOURCE) && fs.existsSync(ESBUILD);

/** Compile and evaluate brand.js against a given Vite environment. */
const loadBrand = (env) => {
  const esbuild = require(ESBUILD);
  const { code } = esbuild.transformSync(fs.readFileSync(BRAND_SOURCE, 'utf8'), {
    format: 'cjs', loader: 'js', define: { 'import.meta.env': '__viteEnv' },
  });
  const module = { exports: {} };
  vm.runInNewContext(code, { module, exports: module.exports, URL, __viteEnv: env });
  return module.exports;
};

(available ? describe : describe.skip)('frontend resolveBrand()', () => {
  test('publishes no sales destination when none is configured', () => {
    const { resolveBrand } = loadBrand({});
    const brand = resolveBrand({});
    expect(brand.salesHref).toBe('');
    expect(JSON.stringify(brand)).not.toMatch(/@gmail\.com/i);
  });

  test('uses a configured, valid sales email', () => {
    const { resolveBrand } = loadBrand({});
    expect(resolveBrand({ VITE_SALES_EMAIL: 'sales@example.edu' }).salesHref).toBe('mailto:sales@example.edu');
  });

  test('prefers a valid https sales URL over the email', () => {
    const { resolveBrand } = loadBrand({});
    expect(resolveBrand({ VITE_SALES_URL: 'https://example.edu/demo', VITE_SALES_EMAIL: 'sales@example.edu' }).salesHref)
      .toBe('https://example.edu/demo');
  });

  test('exposes the portal base without a trailing slash', () => {
    const { resolveBrand } = loadBrand({});
    expect(resolveBrand({ VITE_PORTAL_URL: 'https://portal.example.edu/' }).portal).toBe('https://portal.example.edu');
  });

  test('publishes no portal link when the portal is not configured', () => {
    const { resolveBrand } = loadBrand({});
    expect(resolveBrand({}).portal).toBe('');
  });

  test.each(['http://portal.example.edu', 'javascript:alert(1)'])('refuses portal base %s', (value) => {
    const { resolveBrand } = loadBrand({});
    expect(resolveBrand({ VITE_PORTAL_URL: value }).portal).toBe('');
  });

  test('ignores an invalid email instead of linking to it', () => {
    const { resolveBrand } = loadBrand({});
    expect(resolveBrand({ VITE_SALES_EMAIL: 'not-an-email' }).salesHref).toBe('');
  });
});

if (!available) {
  test.skip(`frontend checkout or its esbuild not found at ${FRONTEND} — brand resolver not executed`, () => {});
}
