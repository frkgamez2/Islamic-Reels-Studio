// Companion carousel PNGs: node scripts/carousel.js <surah> <from> <to> [outDir]
// Local and free (Chromium via Playwright). Text comes only from the bundled, verified Quran data.
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { carouselSlides, slideHtml } from '../server/lib/carousel.js';

const [surah = '94', from = '1', to = from, out = 'data/carousel'] = process.argv.slice(2);
const slides = carouselSlides(Number(surah), Number(from), Number(to));
await mkdir(out, { recursive: true });
const fontBase = pathToFileURL(path.resolve('node_modules/@fontsource')).href;
const { chromium } = await import('playwright');
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1080, height: 1350 } });
for (const sl of slides) {
  const f = path.join(out, `slide-${String(sl.index).padStart(2, '0')}`);
  const html = slideHtml(sl, fontBase);
  await writeFile(f + '.html', html);
  await page.goto(pathToFileURL(path.resolve(f + '.html')).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: f + '.png' });
}
await browser.close();
console.log(`${slides.length} slides → ${out}`);
