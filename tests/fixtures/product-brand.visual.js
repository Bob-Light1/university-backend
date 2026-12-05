'use strict';
/* global document, getComputedStyle */

/**
 * @file product-brand.visual.js
 * @description Opt-in deployment-brand browser check against a local Vite instance.
 *
 * Start the frontend on port 5174 with
 *   VITE_BRAND_NAME="Atlas Education" VITE_BRAND_LOGO_URL=/missing-brand.svg
 *   VITE_SALES_URL=https://example.test/demo
 * and no VITE_INSTITUTION_NAME, then run this file. No backend is needed: the
 * page's only public read, GET /api/campus/showcase, is answered here with
 * payloads built from the server's own showcase constants, one per mode:
 *
 *   FULL        the platform is named, its logo falls back to the neutral mark,
 *               the commercial link points to VITE_SALES_URL and the hero's main
 *               action enrolls (campus portal) — it no longer sells the product;
 *   INSTITUTION the establishment only — home, sign-in and activation pages;
 *   failure     sign-in only, nothing named (fail closed).
 *
 * No form submission or external message is sent.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const puppeteer = require('puppeteer-core');
const { SHOWCASE_MODE, SHOWCASE_DEFAULTS } = require('../../modules/campus/showcase.constants');

const BASE = 'http://127.0.0.1:5174/';
const PRODUCT = 'Atlas Education';
const INSTITUTION = 'Example Campus';
const SALES = 'https://example.test/demo';
const ENROLL = 'https://portal.example.test/en?slug=example-campus#inscription';

/** Public payload of a mode, in the shape buildPublicShowcase() returns. */
function showcasePayload(mode, institutionName = null) {
  const base = { mode, locale: 'en', institutionName };
  if (mode === SHOWCASE_MODE.LOGIN) return base;
  return {
    ...base,
    productName: mode === SHOWCASE_MODE.FULL ? PRODUCT : null,
    sections: { ...SHOWCASE_DEFAULTS.sections },
    copy: {},
    campuses: [],
    enrollment: [{ name: INSTITUTION, url: ENROLL }],
    figures: null,
  };
}

/**
 * A fresh context (the last served mode is remembered per origin) whose
 * showcase read is answered with `payload`, or fails when `payload` is null.
 */
async function openWith(browser, payload) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  await page.setCacheEnabled(false);
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (!new URL(request.url()).pathname.endsWith('/campus/showcase')) return request.continue();
    return request.respond({
      status: payload ? 200 : 503,
      headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' },
      contentType: 'application/json',
      body: JSON.stringify(payload ? { success: true, message: 'OK', data: payload } : { success: false, message: 'Unavailable' }),
    });
  });
  return page;
}

const pageText = (page) => page.evaluate(() => `${document.title}\n${document.body.innerText}`);

/** Verify the real public, login and activation renderings for each showcase mode. */
async function main() {
  const browser = await puppeteer.launch({
    executablePath: '/usr/bin/google-chrome', headless: true, pipe: true, timeout: 90000,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
  try {
    // FULL — the deployment brand, with its commercial link in the footer.
    let page = await openWith(browser, showcasePayload(SHOWCASE_MODE.FULL));
    const response = await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 90000 });
    assert((await response.text()).includes(`<title>${PRODUCT}`), 'initial HTML uses deployment brand');
    await page.waitForSelector('[data-testid="product-home"][data-mode="full"]');
    const full = await page.evaluate(() => ({
      title: document.title,
      brand: document.querySelector('.product-brand').textContent,
      fallback: !document.querySelector('.product-brand img'),
      powered: document.querySelector('[data-testid="home-powered-by"]')?.textContent ?? '',
      sales: document.querySelector('[data-testid="home-sales"]')?.getAttribute('href'),
      primary: document.querySelector('[data-testid="home-primary"]')?.getAttribute('href'),
      background: getComputedStyle(document.querySelector('main')).backgroundColor,
    }));
    assert(full.title.includes(PRODUCT));
    assert(full.brand.includes(PRODUCT));
    assert(full.fallback, 'missing custom logo falls back to the neutral symbol');
    assert(full.powered.includes(PRODUCT), '"Powered by" names the deployment brand');
    assert.equal(full.sales, SALES);
    assert.equal(full.primary, ENROLL, 'the hero enrolls; it does not sell the platform');
    assert.equal(full.background, 'rgb(255, 255, 255)');
    console.log('PASS FULL: deployment identity, logo fallback, commercial link, enrollment action, metadata');
    // The form names the deployment once a role is chosen (the role picker shows only the navbar).
    await page.goto(`${BASE}login`, { waitUntil: 'networkidle2' });
    await page.click('[data-login-role="parent"]');
    await page.waitForSelector('[data-testid="login-change-role"]');
    await page.waitForFunction((name) => document.querySelector('main').innerText.includes(name), {}, PRODUCT);
    assert(!(await page.$eval('main', (element) => element.innerText)).includes('wewigo'));
    console.log('PASS FULL: custom login identity');
    await page.browserContext().close();

    // INSTITUTION — the establishment only, one click beyond the home page too.
    page = await openWith(browser, showcasePayload(SHOWCASE_MODE.INSTITUTION, INSTITUTION));
    await page.goto(BASE, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="product-home"][data-mode="institution"]');
    assert(await page.$('[data-testid="home-sales"]') === null, 'no commercial link');
    for (const [route, open] of [
      ['', null],
      ['login', async () => {
        await page.click('[data-login-role="parent"]');
        await page.waitForSelector('[data-testid="login-change-role"]');
      }],
      ['activate', null],
    ]) {
      if (route) await page.goto(`${BASE}${route}`, { waitUntil: 'networkidle2' });
      if (open) await open();
      await page.waitForFunction((name) => document.body.innerText.includes(name), { timeout: 15000 }, INSTITUTION);
      assert(!(await pageText(page)).includes(PRODUCT), `/${route} never names the platform`);
    }
    console.log('PASS INSTITUTION: home, sign-in and activation name the establishment only');
    await page.browserContext().close();

    // Showcase unreachable — sign-in only, nothing named.
    page = await openWith(browser, null);
    await page.goto(BASE, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="product-home"][data-mode="login"]');
    assert(!(await pageText(page)).includes(PRODUCT), 'a failed read never names the platform');
    console.log('PASS failure: sign-in only, fail closed');
    await page.browserContext().close();
  } finally { await browser.close(); }

  // Compile the actual portal resolver; there is no parallel reimplementation.
  const portal = path.resolve(__dirname, '../../../../partner');
  const ts = require(path.join(portal, 'node_modules/typescript'));
  const source = fs.readFileSync(path.join(portal, 'src/lib/brand.ts'), 'utf8');
  const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const resolve = env => {
    const exports = {};
    vm.runInNewContext(compiled, { exports, URL, process: { env } });
    return exports;
  };
  assert.equal(resolve({}).BRAND_NAME, 'Wewigo');
  const custom = resolve({ NEXT_PUBLIC_PRODUCT_BRAND_NAME: 'Atlas Education', NEXT_PUBLIC_PRODUCT_BRAND_LOGO_URL: '/atlas.svg' });
  assert.equal(custom.BRAND_NAME, 'Atlas Education');
  assert.equal(custom.BRAND_LOGO, '/atlas.svg');
  const institution = resolve({ NEXT_PUBLIC_PRODUCT_BRAND_NAME: 'Atlas Education', NEXT_PUBLIC_BRAND_NAME: 'Example Campus', NEXT_PUBLIC_PRODUCT_BRAND_LOGO_URL: '/atlas.svg' });
  assert.equal(institution.BRAND_NAME, 'Example Campus');
  assert.equal(institution.BRAND_LOGO, '');
  console.log('PASS portal default, product fallback and establishment override');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
