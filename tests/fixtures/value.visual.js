'use strict';
/* global document, window */

/**
 * @file value.visual.js
 * @description "Value delivered" (S3) in a real browser: the campus manager's
 *   page against the API's own report, campus isolation, the director's campus
 *   picker, the dashboard summary card, both themes.
 *
 *   The fixture is anchored months before today, so the 30-day window is empty
 *   by construction — exactly the case the page must state honestly ("not used
 *   in this period", no summary card) — and the 12-month window holds the
 *   fixture's activity, compared figure by figure with the API.
 */
const path = require('path');

/** Seed a session in a fresh context (localStorage belongs to the origin). */
async function openAs(browser, baseUrl, session, userType) {
  const context = await browser.createBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.evaluate((token, user, type) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify({ ...user, userType: type }));
    localStorage.setItem('userType', type);
  }, session.token, session.user, userType);
  return page;
}

/** Displayed figures by metric key, digits only (locale grouping removed). */
const shownFigures = (page) => page.$$eval('[data-testid^="value-metric-"]', (tiles) => Object.fromEntries(tiles.map((tile) => [
  tile.dataset.testid.replace('value-metric-', ''),
  Number(tile.querySelector('[data-testid="value-figure"]').textContent.replace(/\D/g, '')),
])));

/**
 * The director signs in from another client address: the login limiter (10 per
 * 15 min per address) is left in place, and the harness's own sequence already
 * spends that budget on the portals it signs into.
 */
const DIRECTOR_OFFICE = { 'X-Forwarded-For': '198.51.100.20' };

/**
 * @param {object} options
 * @param {{ password: string, campuses: { A: { id: string }, B: { id: string } } }} options.accounts
 * @param {{ token: string, user: object }} [options.manager] — campus A manager session, reused when given
 */
async function checkValueDelivered({ browser, baseUrl, shots, record, api, accounts, manager: given }) {
  const login = async (endpoint, body, headers) => (await api('POST', endpoint, null, body, headers)).body.data;
  const A = accounts.campuses.A.id;
  const B = accounts.campuses.B.id;
  const manager = given ?? await login('/api/campus/login', { email: 'campus.a@fixture.test', password: accounts.password });
  const director = await login('/api/admin/login', { email: 'director@fixture.test', password: accounts.password }, DIRECTOR_OFFICE);
  const report = async (campusId, period, token) => (await api('GET', `/api/campus/${campusId}/value?period=${period}`, token)).body.data;

  for (const theme of ['light', 'dark']) {
    await api('PATCH', '/api/settings', manager.token, { theme });
    const page = await openAs(browser, baseUrl, manager, 'manager');
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    try {
      await page.goto(`${baseUrl}campus/${A}/value`, { waitUntil: 'networkidle2' });
      await page.waitForSelector('[data-testid^="value-metric-"]', { timeout: 30000 });

      const recent = await report(A, '30d', manager.token);
      const shown30 = await shownFigures(page);
      record(`value (${theme}): the page shows exactly the API's metrics`,
        Object.keys(shown30).sort().join() === recent.metrics.map((metric) => metric.key).sort().join(),
        `${Object.keys(shown30).length} shown / ${recent.metrics.length} reported`);
      record(`value (${theme}): an empty period shows zeros, said as "not used", never hidden`,
        recent.metrics.every((metric) => metric.value === 0) && Object.values(shown30).every((value) => value === 0));
      record(`value (${theme}): no raw translation key on screen`,
        await page.evaluate(() => !/\b(metrics|modules|periods)\.\w+/.test(document.body.innerText)));

      await page.click('[data-testid="value-period-365d"]');
      await page.waitForFunction(() => [...document.querySelectorAll('[data-testid="value-figure"]')]
        .some((figure) => /[1-9]/.test(figure.textContent)), { timeout: 30000 });
      const year = await report(A, '365d', manager.token);
      const shown365 = await shownFigures(page);
      const wrong = year.metrics.filter((metric) => shown365[metric.key] !== metric.value);
      record(`value (${theme}): 12-month figures equal the API's counts`,
        wrong.length === 0 && year.metrics.some((metric) => metric.value > 0),
        wrong.map((metric) => `${metric.key}: ${shown365[metric.key]} ≠ ${metric.value}`).join(' | '));
      await page.screenshot({ path: path.join(shots, `value-manager-${theme}.png`), fullPage: true });

      if (theme === 'light') {
        // The campus guard refuses before the page loads; the API would refuse too.
        const foreignReads = [];
        page.on('response', (response) => {
          if (response.url().includes(`/api/campus/${B}/value`) && response.ok()) foreignReads.push(response.url());
        });
        await page.goto(`${baseUrl}campus/${B}/value`, { waitUntil: 'networkidle2' });
        await new Promise((resolve) => setTimeout(resolve, 1500));
        record('value: a manager cannot read another campus (no figures, no report served)',
          await page.$('[data-testid^="value-metric-"]') === null && foreignReads.length === 0, foreignReads.join(', '));

        await page.goto(`${baseUrl}campus/${A}/dashboard`, { waitUntil: 'networkidle2' });
        await page.waitForSelector('[data-testid="your-space-card"]', { timeout: 30000 });
        record('value: the dashboard summary stays silent on an empty 30 days',
          await page.$('[data-testid="value-summary-card"]') === null);
        record('value: the campus "Your space" card links to the value page',
          await page.$(`[data-testid="space-entry-value"][href="/campus/${A}/value"]`) !== null);
        await page.screenshot({ path: path.join(shots, 'campus-dashboard-space.png'), fullPage: false });
      }
      record(`value (${theme}): no browser exceptions`, errors.length === 0, errors.join(', '));
    } finally { await page.browserContext().close(); }
  }
  await api('PATCH', '/api/settings', manager.token, { theme: 'light' });

  // Director: any campus, through the picker; the choice travels in the URL.
  const page = await openAs(browser, baseUrl, director, 'admin');
  try {
    await page.goto(`${baseUrl}director/value?campus=${B}`, { waitUntil: 'networkidle2' });
    await page.waitForSelector('[data-testid^="value-metric-"]', { timeout: 30000 });
    const bReport = await report(B, '30d', director.token);
    record('value: the director reads the campus named in the URL',
      await page.$eval('[data-testid="value-campus-picker"] input', (input, name) => input.value === name, bReport.campus.name));
    await page.click('[data-testid="value-campus-picker"] input', { clickCount: 3 });
    const aName = (await report(A, '30d', director.token)).campus.name;
    await page.type('[data-testid="value-campus-picker"] input', aName);
    // Search is debounced on the server: wait for the option that names campus A.
    const option = await page.waitForFunction((name) => [...document.querySelectorAll('[role="listbox"] [role="option"]')]
      .find((element) => element.textContent.trim() === name), { timeout: 15000 }, aName);
    await option.asElement().click();
    await page.waitForFunction((id) => new URLSearchParams(window.location.search).get('campus') === id, { timeout: 15000 }, A)
      .then(() => record('value: choosing a campus in the picker switches the report', true),
        () => record('value: choosing a campus in the picker switches the report', false));
    await page.screenshot({ path: path.join(shots, 'value-director.png'), fullPage: true });
  } finally { await page.browserContext().close(); }
}

module.exports = { checkValueDelivered };
