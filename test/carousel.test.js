import { test } from 'node:test';
import assert from 'node:assert/strict';
import { carouselSlides, slideHtml, MAX_CAROUSEL_AYAHS } from '../server/lib/carousel.js';
import { getAyahs } from '../server/lib/quran.js';

test('carousel: cover, one verified ayah per slide, sources; counter on every slide', () => {
  const slides = carouselSlides(94, 1, 8);
  assert.equal(slides.length, 10);
  assert.equal(slides[0].kind, 'cover');
  assert.equal(slides.at(-1).kind, 'sources');
  const ayahs = getAyahs(94, 1, 8, { transliteration: false });
  slides.filter((s) => s.kind === 'ayah').forEach((s, i) => {
    assert.equal(s.arabic, ayahs[i].text); // byte-identical to the verified text
    assert.equal(s.translation, ayahs[i].translation);
    assert.equal(s.ref, `Ash-Sharh 94:${i + 1}`);
  });
  assert.ok(!slides[1].arabic.startsWith('بِسْمِ'), 'Basmala is not fused into 94:1');
  slides.forEach((s, i) => assert.ok(slideHtml(s).includes(`>${i + 1}/10<`)));
  assert.ok(slides.at(-1).lines.some((l) => l.includes('Saheeh International')));
});

test('carousel: rejects too many ayahs and invalid ranges', () => {
  assert.throws(() => carouselSlides(2, 1, MAX_CAROUSEL_AYAHS + 1), /at most/);
  assert.throws(() => carouselSlides(94, 1, 9), /Invalid ayah range/);
});

test('carousel: HTML escapes text', () => {
  const html = slideHtml({ kind: 'sources', lines: ['<script>'], index: 1, total: 1 });
  assert.ok(html.includes('&lt;script&gt;') && !html.includes('<script>'));
});
