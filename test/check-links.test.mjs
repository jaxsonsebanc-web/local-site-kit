import { test } from 'node:test';
import { deepEqual } from 'node:assert/strict';
import { extractLinks } from '../scripts/check-links.mjs';

test('extractLinks trims trailing punctuation a sentence puts after a link', () => {
  deepEqual(extractLinks('See https://a.example/x. Or https://b.example/y, then https://c.example/z; also https://d.example/w:'), [
    'https://a.example/x',
    'https://b.example/y',
    'https://c.example/z',
    'https://d.example/w',
  ]);
  deepEqual(extractLinks('"https://a.example/q" and `https://b.example/r` and **https://c.example/s** <https://d.example/t>'), [
    'https://a.example/q',
    'https://b.example/r',
    'https://c.example/s',
    'https://d.example/t',
  ]);
});

test('extractLinks reads the url out of a markdown (url)', () => {
  deepEqual(extractLinks('[the guide](https://code.claude.com/docs/en/setup) and ([x](http://a.example/p))'), [
    'https://code.claude.com/docs/en/setup',
    'http://a.example/p',
  ]);
});

test('extractLinks keeps the parts of a url a sentence does not end with', () => {
  deepEqual(extractLinks('https://a.example/detail/9nblggh4nns1?hl=en-US&gl=US'), ['https://a.example/detail/9nblggh4nns1?hl=en-US&gl=US']);
});

test('extractLinks skips placeholders and local addresses', () => {
  deepEqual(
    extractLinks('https://github.com/<login>/<slug>-site https://{host}/x http://localhost:4321/ http://127.0.0.1:8080/a https://ok.example/'),
    ['https://ok.example/'],
  );
});

test('extractLinks drops the #fragment and lists each page once', () => {
  deepEqual(
    extractLinks('https://code.claude.com/docs/en/terminal-guide#windows https://code.claude.com/docs/en/terminal-guide https://a.example/#x https://a.example/'),
    ['https://code.claude.com/docs/en/terminal-guide', 'https://a.example/'],
  );
});

test('extractLinks finds nothing in text without links', () => {
  deepEqual(extractLinks('Run npm run doctor. See docs/TROUBLESHOOTING.md#npm-errors.'), []);
});
