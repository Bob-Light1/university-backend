'use strict';
/* global document, getComputedStyle, innerHeight, innerWidth, location */

/**
 * @file product-home.visual.js
 * @description Institution showcase checks plugged into the existing browser
 *   harness: one anonymous showcase request, the three presentation modes,
 *   role tabs, every locale, four widths, "My space", both themes.
 *   Assertions read the catalogs the build serves, never English literals.
 *   No enrollment, form submission or external contact is performed.
 */
const fs = require('fs');
const path = require('path');

/** Replace ICU `{name}` placeholders with the values the page received. */
const fill = (message, values) => message.replace(/\{(\w+)\}/g, (_, key) => values[key] ?? '');

/** The h1 the page must show for a payload and a catalog. */
const expectedTitle = (catalog, data) => (data.copy?.heroTitle?.text
  ?? (data.institutionName ? fill(catalog.hero.title, { institution: data.institutionName }) : catalog.hero.titleNoName));

/**
 * Neither the visible text nor the tab title may carry the product name: an
 * establishment that removed the platform promotion must never show it.
 * @returns {Promise<[boolean, string]>} `record()` arguments
 */
async function noProductName(page, productName) {
  const { text, title } = await page.evaluate(() => ({ text: document.body.innerText, title: document.title }));
  return [Boolean(productName) && !text.includes(productName) && !title.includes(productName), `title=${title}`];
}

/**
 * @param {object} options
 * @param {Function} options.api — `(method, path, token, body)` against the harness backend
 * @param {{ token: string, user: object }} options.admin — signed-in ADMIN session
 */
async function checkProductHome({ browser, baseUrl, dist, shots, record, api, admin }) {
  const catalogOf = (locale) => JSON.parse(fs.readFileSync(path.join(dist, 'locales', locale, 'home.json')));
  const en = catalogOf('en');
  const setMode = async (mode, extra = {}) => {
    const current = (await api('GET', '/api/admin/showcase', admin.token)).body.data;
    const saved = await api('PATCH', '/api/admin/showcase', admin.token, { revision: current.revision, mode, ...extra });
    return saved.status === 200;
  };

  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  // The public showcase is served with `max-age=60`: mode switches below must
  // reach the page, not the browser's HTTP cache.
  await page.setCacheEnabled(false);
  const errors = [];
  const requests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => {
    if (new URL(request.url()).pathname.startsWith('/api/')) {
      requests.push({ path: new URL(request.url()).pathname, auth: Boolean(request.headers().authorization) });
    }
  });
  try {
    record('home: FULL mode configured', await setMode('full', { sections: { figures: true }, figureKeys: ['students', 'teachers', 'campuses'] }));
    await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await page.evaluateOnNewDocument(() => { localStorage.setItem('erp_language', 'en'); localStorage.setItem('erp_theme', 'dark'); });
    await page.setViewport({ width: 1440, height: 1000 });
    const showcaseResponse = page.waitForResponse(response => new URL(response.url()).pathname === '/api/campus/showcase');
    await page.goto(baseUrl, { waitUntil: 'networkidle2', timeout: 90000 });
    const data = (await (await showcaseResponse).json()).data;
    await page.waitForSelector('[data-testid="product-home"][data-mode="full"]');

    record('home: exactly one anonymous showcase request',
      requests.length === 1 && requests[0].path === '/api/campus/showcase' && !requests[0].auth,
      JSON.stringify(requests));
    record('home: institution title and a single footer', await page.evaluate(title => document.querySelectorAll('footer').length === 1
      && document.querySelector('h1').textContent.includes(title), expectedTitle(en, data)));
    // The fixture's student and teacher counts sit below the publication floor:
    // they are omitted from the payload (not sent as null or zero), while the
    // campus count (at its floor) is shown.
    const published = Object.keys(data.figures ?? {}).filter(key => data.figures[key]);
    const rendered = (await page.$$('.showcase-figures dd')).length;
    record('home: figures below the floor are withheld, never shown as zero',
      data.figures && !('students' in data.figures) && !('teachers' in data.figures) && published.length > 0 && rendered === published.length,
      `${JSON.stringify(data.figures)} rendered=${rendered}`);
    record('home: FULL shows "Powered by" with the product name',
      await page.$eval('[data-testid="home-powered-by"]', (element, text) => element.textContent === text, fill(en.poweredBy, { product: data.productName })));

    const darkBackground = await page.$eval('.product-home', element => getComputedStyle(element).backgroundColor);
    record('home: honors the dark preference', await page.evaluate(() => document.documentElement.dataset.theme === 'dark') && darkBackground !== 'rgb(255, 255, 255)');
    await page.screenshot({ path: path.join(shots, 'showcase-full-dark.png'), fullPage: true });
    await page.click('[data-testid="home-theme"]');
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    record('home: switches to light through the public control', await page.$eval('.product-home', element => getComputedStyle(element).backgroundColor === 'rgb(255, 255, 255)'));

    // Campuses: every entry links to the separate portal, never to this origin.
    const campusLinks = await page.$$eval('#campuses a', anchors => anchors.map(anchor => anchor.href));
    record('home: campus portal links leave the ERP origin',
      campusLinks.length > 0 && campusLinks.every(href => new URL(href).origin !== new URL(baseUrl).origin), campusLinks.join(', '));

    // Role tabs: click and keyboard.
    await page.click('#role-tab-teacher');
    record('home: teacher tab shows the teacher space', await page.$eval('[role="tabpanel"] h3', (element, title) => element.textContent === title, en.roles.teacher.title));
    await page.focus('#role-tab-teacher');
    await page.keyboard.press('Home');
    record('home: tabs support keyboard Home', await page.$eval('#role-tab-parent', element => element.getAttribute('aria-selected') === 'true' && document.activeElement === element));
    await page.keyboard.press('ArrowRight');
    record('home: tabs support arrow keys', await page.$eval('#role-tab-student', element => element.getAttribute('aria-selected') === 'true'));

    const locales = fs.readdirSync(path.join(dist, 'locales')).filter(locale => fs.existsSync(path.join(dist, 'locales', locale, 'home.json')));
    for (const locale of locales) {
      await page.setViewport({ width: 1440, height: 1000 });
      await page.select('[data-testid="home-language"]', locale);
      await page.waitForFunction(lang => document.documentElement.lang === lang, {}, locale);
      const catalog = catalogOf(locale);
      await page.waitForFunction(title => document.querySelector('h1')?.textContent.includes(title), { timeout: 15000 }, expectedTitle(catalog, data))
        .then(() => record(`home: ${locale} translated title`, true), () => record(`home: ${locale} translated title`, false));
      if (['en', 'fr', 'ar'].includes(locale)) {
        for (const width of [360, 390, 768, 1440]) {
          await page.setViewport({ width, height: 1000 });
          record(`home: ${locale} ${width}px no overflow`, await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        }
      }
      if (locale === 'ar') {
        await page.setViewport({ width: 1440, height: 1000 });
        record('home: ar renders right to left', await page.evaluate(() => document.documentElement.dir === 'rtl'));
        await page.screenshot({ path: path.join(shots, 'showcase-full-ar.png'), fullPage: true });
      }
    }
    await page.select('[data-testid="home-language"]', 'fr');
    await page.waitForFunction(() => document.documentElement.lang === 'fr');
    record('home: anonymous locale persists locally', await page.evaluate(() => localStorage.getItem('erp_language') === 'fr' && document.cookie.includes('erp_lang=fr')));
    await page.setViewport({ width: 1440, height: 1000 });
    await page.screenshot({ path: path.join(shots, 'showcase-full-fr-light.png'), fullPage: true });
    await page.setViewport({ width: 390, height: 844 });
    await page.click('[data-testid="home-menu"]');
    record('home: mobile menu opens', await page.$eval('[data-testid="home-menu"]', element => element.getAttribute('aria-expanded') === 'true'));
    await page.keyboard.press('Escape');
    record('home: Escape closes menu and restores focus', await page.$eval('[data-testid="home-menu"]', element => element.getAttribute('aria-expanded') === 'false' && document.activeElement === element));
    await page.screenshot({ path: path.join(shots, 'showcase-full-mobile.png'), fullPage: true });
    record('home: no business API request while browsing', requests.every(request => request.path === '/api/campus/showcase' && !request.auth), JSON.stringify(requests));

    // INSTITUTION: the establishment without any platform promotion.
    record('home: INSTITUTION mode configured', await setMode('institution'));
    await page.setViewport({ width: 1440, height: 1000 });
    await page.goto(baseUrl, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="product-home"][data-mode="institution"]');
    record('home: INSTITUTION shows no "Powered by" and no sales link',
      await page.$('[data-testid="home-powered-by"]') === null && await page.$('[data-testid="home-sales"]') === null);
    record('home: INSTITUTION never names the product', ...await noProductName(page, data.productName));
    await page.goto(`${baseUrl}contact`, { waitUntil: 'networkidle2' });
    record('home: INSTITUTION has no sales contact page', await page.evaluate(() => location.pathname === '/'));
    await page.screenshot({ path: path.join(shots, 'showcase-institution.png'), fullPage: true });

    // Sign-in and account activation are public too: one click away from the
    // showcase, the removed platform name must not come back.
    for (const [route, open] of [
      ['login', async () => {
        await page.click('[data-login-role="parent"]');
        await page.waitForSelector('[data-testid="login-change-role"]');
      }],
      ['admin/login', null],
      ['activate', null],
    ]) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle2' });
      if (open) await open();
      record(`home: INSTITUTION /${route} never names the product`, ...await noProductName(page, data.productName));
    }

    // LOGIN: nothing but the sign-in entry, and no section anchors.
    record('home: LOGIN mode configured', await setMode('login'));
    await page.goto(baseUrl, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="product-home"][data-mode="login"]');
    record('home: LOGIN renders sign-in only', await page.evaluate(() => !document.querySelector('#benefits, #spaces, #campuses, #faq')
      && document.querySelectorAll('#product-navigation a[href*="#"]').length === 0
      && Boolean(document.querySelector('[data-testid="home-sign-in"]'))));
    record('home: LOGIN never names the product', ...await noProductName(page, data.productName));
    record('home: LOGIN keeps the footer at the bottom of the window',
      await page.$eval('footer', element => Math.round(element.getBoundingClientRect().bottom) >= innerHeight - 1));
    await page.screenshot({ path: path.join(shots, 'showcase-login.png'), fullPage: true });

    // /allcampus now lands on the campus list of the home page.
    record('home: FULL restored', await setMode('full'));
    await page.goto(`${baseUrl}allcampus`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('#campuses');
    record('home: /allcampus redirects to the campus section', await page.evaluate(() => location.pathname === '/' && location.hash === '#campuses'));
    record('home: no browser exceptions', errors.length === 0, errors.join(', '));
  } finally { await context.close(); }

  // Fail closed: an unreachable showcase shows sign-in only, never the presentation.
  const offline = await browser.createBrowserContext();
  try {
    const page = await offline.newPage();
    await page.setRequestInterception(true);
    page.on('request', request => (new URL(request.url()).pathname === '/api/campus/showcase' ? request.abort() : request.continue()));
    await page.goto(baseUrl, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="product-home"][data-mode="login"]');
    record('home: showcase failure falls back to sign-in only', await page.$('#benefits') === null);
  } finally { await offline.close(); }

  // A signed-in visitor is offered their own space instead of "Sign in".
  const signedIn = await browser.createBrowserContext();
  try {
    const page = await signedIn.newPage();
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
    await page.evaluate((token, user) => {
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify({ ...user, userType: 'admin' }));
      localStorage.setItem('userType', 'admin');
    }, admin.token, admin.user);
    await page.goto(baseUrl, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid="home-my-space"]');
    record('home: signed-in visitor gets "My space"', await page.$eval('[data-testid="home-my-space"]', element => new URL(element.href).pathname === '/admin/dashboard'));
  } finally { await signedIn.close(); }
}

module.exports = { checkProductHome };
