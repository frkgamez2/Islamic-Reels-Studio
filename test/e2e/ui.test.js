// Mobile UI smoke test: iPhone viewport, owner setup, every page renders without errors or sideways scrolling.
import '../helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { chromium, devices } from 'playwright';
import { ROOT } from '../../server/lib/config.js';
import { buildApp } from '../../server/app.js';

const ROUTES = ['/', '/discovery', '/recitations', '/recitations/alafasy', '/create', '/reminders', '/duas', '/stories', '/hadith', '/editor', '/scripts', '/thumbnails', '/batch', '/review', '/calendar', '/published', '/analytics', '/monetization', '/settings'];

test('all dashboard pages work on iPhone', { timeout: 180_000, skip: !existsSync(path.join(ROOT, 'web/dist/index.html')) && 'run npm run build:web first' }, async () => {
  const app = await buildApp({ logger: false });
  await app.listen({ port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ ...devices['iPhone 14'] })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  try {
    await page.goto(base);
    await page.fill('input[type=email]', 'owner@example.com');
    await page.fill('input[type=password]', 'long-password-1');
    await page.fill('input[autocomplete=one-time-code]', 'test-setup-code');
    await page.click('button[type=submit]');
    await page.waitForSelector('.tabbar');
    for (const r of ROUTES) {
      await page.goto(base + r);
      await page.waitForSelector('h1');
      await page.waitForTimeout(400);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `${r} scrolls sideways by ${overflow}px`);
    }
    // mobile navigation sheet opens and navigates
    await page.goto(base + '/');
    await page.click('button[aria-label="All pages"]');
    await page.click('.menu-grid >> text=Hadith Library');
    await page.waitForSelector('h1:has-text("Hadith Library")');
    // RTL Arabic renders in the verified passage preview
    await page.goto(base + '/create');
    const ar = page.locator('.arabic').first();
    await ar.waitFor();
    assert.equal(await ar.evaluate((el) => getComputedStyle(el).direction), 'rtl');
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await app.close();
  }
});
