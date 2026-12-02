import { test } from 'node:test';
import { deepEqual } from 'node:assert/strict';
import { extractLinks } from '../scripts/check-links.mjs';

test('extractLinks trims trailing punctuation a sentence puts after a link', () => {
  deepEqual(extractLinks('See https://a.io/x. Or https://b.io/y, then https://c.io/z; also https://d.io/w:'), [
    'https://a.io/x',
    'https://b.io/y',
    'https://c.io/z',
    'https://d.io/w',
  ]);
  deepEqual(extractLinks('"https://a.io/q" and `https://b.io/r` and **https://c.io/s** <https://d.io/t>'), [
    'https://a.io/q',
    'https://b.io/r',
    'https://c.io/s',
    'https://d.io/t',
  ]);
});

test('extractLinks reads the url out of a markdown (url)', () => {
  deepEqual(extractLinks('[the guide](https://code.claude.com/docs/en/setup) and ([x](http://a.io/p))'), [
    'https://code.claude.com/docs/en/setup',
    'http://a.io/p',
  ]);
});

test('extractLinks keeps the parts of a url a sentence does not end with', () => {
  deepEqual(extractLinks('https://a.io/detail/9nblggh4nns1?hl=en-US&gl=US'), ['https://a.io/detail/9nblggh4nns1?hl=en-US&gl=US']);
});

test('extractLinks skips placeholders and local addresses', () => {
  deepEqual(
    extractLinks('https://github.com/<login>/<slug>-site https://{host}/x http://localhost:4321/ http://127.0.0.1:8080/a https://ok.io/'),
    ['https://ok.io/'],
  );
});

test('extractLinks skips the reserved example domains a sample uses', () => {
  deepEqual(
    extractLinks('https://smithtree.example https://example.com/a https://www.example.org/ https://x.test/ https://y.invalid/ https://examples.com/'),
    ['https://examples.com/'],
  );
});

test('extractLinks drops the #fragment and lists each page once', () => {
  deepEqual(
    extractLinks('https://code.claude.com/docs/en/terminal-guide#windows https://code.claude.com/docs/en/terminal-guide https://a.io/#x https://a.io/'),
    ['https://code.claude.com/docs/en/terminal-guide', 'https://a.io/'],
  );
});

test('extractLinks finds nothing in text without links', () => {
  deepEqual(extractLinks('Run npm run doctor. See docs/TROUBLESHOOTING.md#npm-errors.'), []);
});
