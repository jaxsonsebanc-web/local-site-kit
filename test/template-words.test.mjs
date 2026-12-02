import { test } from 'node:test';
import { doesNotMatch, equal, match } from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { counted } from '../template/src/lib/words.mjs';

const HERO = join(resolve(import.meta.dirname, '..'), 'template', 'src', 'components', 'sections', 'Hero.astro');

test('counted uses the singular for exactly 1 and the plural otherwise', () => {
  equal(counted(1, 'review'), '1 review');
  equal(counted(23, 'review'), '23 reviews');
  equal(counted(0, 'review'), '0 reviews');
  equal(counted(1, 'star'), '1 star');
  equal(counted(4.5, 'star'), '4.5 stars');
});

test('the hero words its rating and review count through counted, so 1 never reads "1 reviews"', () => {
  const hero = readFileSync(HERO, 'utf8');
  match(hero, /counted\(site\.rating, 'star'\)/);
  match(hero, /counted\(site\.reviewCount, 'review'\)/);
  doesNotMatch(hero, /\{site\.(rating|reviewCount)\} (stars|reviews)/);
});
