'use strict';
/* global document, getComputedStyle, innerHeight, window */

/**
 * @file showcase-admin.visual.js
 * @description ADMIN configuration screen of the institution showcase
 *   (/admin/showcase), in a real browser against the harness backend:
 *   live preview built by the server, draft isolation (the public page does not
 *   move until saved), custom text, RTL preview without touching the ADMIN's
 *   own language, audited save, revision conflict, both themes.
 *   Leaves the showcase in FULL mode, as the other acts expect.
 */
const path = require('path');

const FRAME = '[data-testid="showcase-preview-frame"]';

/** The frame hosting /showcase-preview. */
async function previewFrame(page) {
  const handle = await page.waitForSelector(FRAME);
  return handle.contentFrame();
}

/**
 * Pick a value in an MUI select identified by its TextField test id.
 * The menu opens on its own schedule (and a layout shift under load can swallow
 * the first click), so wait for the option itself and reopen once if needed.
 */
async function chooseOption(page, field, value, shots) {
  const option = `[role="listbox"] li[data-value="${value}"]`;
  for (let attempt = 0; ; attempt += 1) {
    await page.click(`${field} [role="combobox"]`);
    const found = await page.waitForSelector(option, { visible: true, timeout: 5000 }).catch(() => null);
    if (found) { await found.click(); break; }
    if (attempt === 1) {
      // Keep what the screen showed: the cause is in the picture, not the message.
      await page.screenshot({ path: path.join(shots, `showcase-admin-choose-${value}-failed.png`), fullPage: true }).catch(() => {});
      throw new Error(`option ${value} never appeared in ${field}`);
    }
  }
  await page.waitForFunction(selector => !document.querySelector(`${selector} [aria-expanded="true"]`), {}, field);
}

/**
 * @param {object} options — same contract as checkProductHome
 */
async function checkShowcaseAdmin({ browser, baseUrl, shots, record, api, admin }) {
  const config = async () => (await api('GET', '/api/admin/showcase', admin.token)).body.data;
  const publicMode = async () => (await api('GET', '/api/campus/showcase?locale=en')).body.data.mode;

  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setCacheEnabled(false);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const initialTheme = (await api('GET', '/api/settings', admin.token)).body.data?.theme;
  try {
    const start = await config();
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.evaluate((token, user) => {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify({ ...user, userType: 'admin' }));
      localStorage.setItem('userType', 'admin');
      localStorage.setItem('erp_theme', 'light');
    }, admin.token, admin.user);
    await page.goto(`${baseUrl}admin/showcase`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="showcase-settings"]');
    const consoleLanguage = await page.evaluate(() => ({ stored: localStorage.getItem('erp_language'), cookie: document.cookie }));

    // Live preview: the real public sections, fed by the server's preview payload.
    let frame = await previewFrame(page);
    await frame.waitForSelector(`[data-testid="product-home"][data-mode="${start.mode}"]`, { timeout: 30000 });
    record('showcase admin: live preview renders the public page', true);
    record('showcase admin: preview shows an anonymous visitor', await frame.$('[data-testid="home-my-space"]') === null);
    await page.screenshot({ path: path.join(shots, 'showcase-admin-light.png'), fullPage: true });

    // The settings column is long: scrolled to its end, the preview and its
    // controls must stay in view below the app bar, not slide under it. A short
    // window makes the scroll long enough whatever the sections switched on.
    await page.setViewport({ width: 1440, height: 640 });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await new Promise(resolve => setTimeout(resolve, 300));
    const pinned = await page.evaluate(() => {
      const bar = document.querySelector('header').getBoundingClientRect().bottom;
      const controls = document.querySelector('[data-testid="showcase-preview-locale"]').getBoundingClientRect().top;
      const pane = document.querySelector('[data-testid="showcase-preview-frame"]').closest('.MuiPaper-root').getBoundingClientRect().bottom;
      return { bar, controls, pane: Math.round(pane), window: innerHeight, scrolled: window.scrollY };
    });
    record('showcase admin: the preview stays in view while the settings scroll',
      pinned.scrolled > 300 && pinned.controls >= pinned.bar && pinned.pane <= pinned.window, JSON.stringify(pinned));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.setViewport({ width: 1440, height: 1000 });

    // A draft mode reaches the preview only; the public page stays as saved.
    await page.click('[data-testid="showcase-mode-institution"]');
    await frame.waitForSelector('[data-testid="product-home"][data-mode="institution"]', { timeout: 15000 });
    record('showcase admin: draft mode reaches the preview', await frame.$('[data-testid="home-powered-by"]') === null);
    record('showcase admin: an unsaved draft does not change the public page', await publicMode() === start.mode);

    // Custom text in English, then an Arabic preview (RTL) of the same draft.
    const heroTitle = `Visual check ${Date.now()}`;
    await page.click('[data-testid="showcase-edit-texts"]');
    await page.waitForSelector('[data-testid="showcase-text-heroTitle"] input');
    await chooseOption(page, '[data-testid="showcase-texts-locale"]', 'en', shots);
    await page.type('[data-testid="showcase-text-heroTitle"] input', heroTitle);
    await page.click('[data-testid="showcase-texts-done"]');
    // The drawer leaves with a transition: wait until it no longer covers the page.
    await page.waitForFunction(() => !document.querySelector('[data-testid="showcase-texts-done"]'), { timeout: 10000 });
    await frame.waitForFunction(text => document.querySelector('h1')?.textContent.includes(text), { timeout: 15000 }, heroTitle)
      .then(() => record('showcase admin: custom text reaches the preview', true),
        () => record('showcase admin: custom text reaches the preview', false));

    await chooseOption(page, '[data-testid="showcase-preview-locale"]', 'ar', shots);
    await frame.waitForSelector('[dir="rtl"] [data-testid="product-home"]', { timeout: 20000 })
      .then(() => record('showcase admin: an Arabic preview renders right to left', true),
        () => record('showcase admin: an Arabic preview renders right to left', false));
    record('showcase admin: the English text falls back into the Arabic preview, marked as English',
      await frame.$eval('h1', (element, text) => element.textContent.includes(text) && Boolean(element.closest('[lang="en"]')), heroTitle).catch(() => false));
    const after = await page.evaluate(() => ({ stored: localStorage.getItem('erp_language'), cookie: document.cookie }));
    record('showcase admin: previewing a language never changes the console language',
      after.stored === consoleLanguage.stored && after.cookie === consoleLanguage.cookie, JSON.stringify({ consoleLanguage, after }));
    await page.screenshot({ path: path.join(shots, 'showcase-admin-draft-ar.png'), fullPage: true });

    // Mobile preview width.
    await page.click('[data-testid="showcase-device-mobile"]');
    frame = await previewFrame(page);
    await page.waitForFunction(selector => document.querySelector(selector)?.style.width === '390px', {}, FRAME);
    record('showcase admin: mobile preview renders at phone width',
      await frame.evaluate(() => window.innerWidth) === 390);

    // Save: audited, revision bumped, the public page follows.
    await page.click('[data-testid="showcase-save"]');
    await page.waitForFunction(() => Boolean(document.querySelector('.MuiSnackbar-root')), { timeout: 15000 });
    const saved = await config();
    record('showcase admin: save persists the draft with a new revision',
      saved.mode === 'institution' && saved.revision === start.revision + 1 && saved.copy.en?.heroTitle === heroTitle, JSON.stringify(saved));
    record('showcase admin: save is complete — nothing left unsaved', await page.$eval('[data-testid="showcase-save"]', button => button.disabled));

    // Conflict: someone else saves meanwhile; this screen must not overwrite it.
    await api('PATCH', '/api/admin/showcase', admin.token, { revision: saved.revision, sections: { faq: false } });
    await page.click('[data-testid="showcase-mode-full"]');
    await page.click('[data-testid="showcase-save"]');
    await page.waitForSelector('[data-testid="showcase-conflict"]', { timeout: 15000 })
      .then(() => record('showcase admin: a stale save shows the conflict', true),
        () => record('showcase admin: a stale save shows the conflict', false));
    record('showcase admin: the conflicting save changed nothing', (await config()).mode === 'institution');
    await page.click('[data-testid="showcase-conflict"] button');
    await page.waitForFunction(() => !document.querySelector('[data-testid="showcase-conflict"]'));
    record('showcase admin: reload shows the other change', await page.$eval('[data-testid="showcase-section-faq"] input', input => !input.checked));

    // Dark theme of the console.
    // The server-side preference is authoritative (session restore resyncs it).
    await api('PATCH', '/api/settings', admin.token, { theme: 'dark' });
    await page.reload({ waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="showcase-settings"]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', { timeout: 15000 }).catch(() => {});
    record('showcase admin: console renders in dark theme', await page.evaluate(() => {
      const [r, g, b] = getComputedStyle(document.body).backgroundColor.match(/\d+/g).map(Number);
      return r + g + b < 150;
    }));
    frame = await previewFrame(page);
    await frame.waitForSelector('[data-testid="product-home"]', { timeout: 30000 });
    await page.screenshot({ path: path.join(shots, 'showcase-admin-dark.png'), fullPage: true });
    record('showcase admin: no browser exceptions', errors.length === 0, errors.join(', '));
  } finally {
    // Restore what the other acts expect: FULL, every default section, no custom text.
    const current = await config();
    await api('PATCH', '/api/admin/showcase', admin.token, {
      revision: current.revision, mode: 'full', sections: { faq: true },
      copy: { en: { heroTitle: null } },
    });
    if (initialTheme) await api('PATCH', '/api/settings', admin.token, { theme: initialTheme });
    await context.close();
  }
}

module.exports = { checkShowcaseAdmin };
