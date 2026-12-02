import { test } from 'node:test';
import { equal, ok, throws } from 'node:assert/strict';
import { slugify, assertSlug } from '../scripts/lib/slug.mjs';

test('slugify handles apostrophes, ampersands and punctuation', () => {
  equal(slugify("Bob's Lawn & Tree, LLC"), 'bobs-lawn-and-tree-llc');
  equal(slugify('Bob’s Place'), 'bobs-place');
});

test('slugify strips diacritics and trims dashes', () => {
  equal(slugify('Café Olé'), 'cafe-ole');
  equal(slugify('  --A--B--  '), 'a-b');
});

test('slugify caps at 40 characters and cuts at a dash', () => {
  ok(slugify('x'.repeat(80)).length <= 40);
  const s = slugify('alpha bravo charlie delta echo foxtrot golf hotel india');
  ok(s.length <= 40);
  ok(!s.endsWith('-'));
  ok('alpha-bravo-charlie-delta-echo-foxtrot-golf-hotel-india'.startsWith(s + '-'));
});

test('assertSlug accepts good slugs and rejects bad ones', () => {
  equal(assertSlug('ok-slug-1'), 'ok-slug-1');
  for (const b of ['Bad Slug', '-x', 'a'.repeat(59)]) throws(() => assertSlug(b), /lowercase letters, numbers and dashes/);
  throws(() => assertSlug('Bad Slug'), { message: 'Bad name "Bad Slug": use lowercase letters, numbers and dashes only.' });
});
