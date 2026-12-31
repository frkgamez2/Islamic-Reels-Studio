// Mobile UI smoke test: iPhone viewport, owner setup, every page renders without errors or sideways scrolling.
import { TMP } from '../helpers.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
    // upload a recording (a tone stands in), mark one ayah by ear and save it
    const wav = path.join(TMP, 'tone.wav');
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=f=220:d=6', wav]);
    await page.goto(base + '/recitations/islamsobhi');
    await page.getByLabel('Surah number').fill('94');
    await page.setInputFiles('input[type=file]', wav);
    await page.getByRole('button', { name: 'Upload', exact: true }).click();
    await page.getByRole('button', { name: 'Ayah 1 starts now' }).waitFor();
    const seek = (t) => page.evaluate((x) => new Promise((done) => { const a = document.querySelector('audio'); a.onseeked = done; a.currentTime = x; }), t);
    await seek(0.5);
    await page.getByRole('button', { name: 'Ayah 1 starts now' }).click();
    await seek(2.5);
    await page.getByRole('button', { name: 'Ayah 1 ends now' }).click();
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    await page.getByRole('button', { name: 'Save ayah times' }).click();
    await page.getByText('Ayah times saved').waitFor();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(overflow <= 0, `ayah marking scrolls sideways by ${overflow}px`);
    // every usable recording can be chosen in the Creator, including word-timed and uploaded ones
    await page.goto(base + '/create');
    const options = page.locator('select option');
    await options.filter({ hasText: 'uploaded recording' }).first().waitFor({ state: 'attached' });
    assert.ok(await options.filter({ hasText: 'mp3quran.net' }).count());
    // plan a story, send it to rendering, then reopen it for editing with its parts intact
    await page.goto(base + '/stories');
    await page.getByLabel('Story title').fill('A placeholder story');
    await page.getByLabel('Text', { exact: true }).fill('Placeholder narration.');
    await page.getByLabel('References (one per line)').fill('Example Book, p. 1');
    await page.getByLabel('Narration voice').selectOption('bf_emma');
    assert.equal(await page.evaluate(async () => (await fetch(document.querySelector('audio').src)).headers.get('content-type')), 'audio/mpeg');
    await page.getByRole('button', { name: 'Create story video' }).click();
    await page.waitForURL(/\/review\//);
    await page.getByRole('link', { name: 'Edit', exact: true }).click();
    await page.getByRole('button', { name: 'Save & re-render' }).waitFor();
    await page.locator('option[value=bf_emma]').waitFor({ state: 'attached' });
    assert.equal(await page.getByLabel('Narration voice').inputValue(), 'bf_emma');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2, fullPage: true });
    assert.match(await page.getByLabel('References (one per line)').inputValue(), /Example Book, p\. 1/);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
    await app.close();
  }
});
