import { test } from 'node:test';
import { deepEqual, equal } from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCsv, toCsv, readCsvObjects, writeCsvObjects } from '../scripts/lib/csv.mjs';

test('parseCsv handles quotes, commas, embedded newlines and CRLF', () => {
  deepEqual(parseCsv('a,b\r\n"x, y","say ""hi""\nthere"\r\n'), [['a', 'b'], ['x, y', 'say "hi"\nthere']]);
});

test('parseCsv strips the BOM', () => {
  deepEqual(parseCsv('\uFEFFa\n1'), [['a'], ['1']]);
});

test('toCsv quotes only when needed', () => {
  equal(toCsv([["Bob's, LLC", 'José "Pepe"', 'plain']]), `"Bob's, LLC","José ""Pepe""",plain\r\n`);
  equal(toCsv([[' lead', 'trail ', 'mid dle']]), '" lead","trail ",mid dle\r\n');
});

test('toCsv adds a BOM only when asked', () => {
  equal(toCsv([['a']]).charCodeAt(0), 'a'.charCodeAt(0));
  equal(toCsv([['a']], { bom: true }).charCodeAt(0), 0xfeff);
});

test('toCsv then parseCsv round-trips commas, quotes, newlines, accents and emoji', () => {
  const rows = [['Café "Le Coin", Inc.', 'Line1\nLine2', '🌳 Tree Pros']];
  deepEqual(parseCsv(toCsv(rows, { bom: true })), rows);
});

test('writeCsvObjects then readCsvObjects round-trips in a path with spaces and accents', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    const path = join(dir, 'out.csv');
    const objects = [
      { name: 'Café "Le Coin", Inc.', phone: '(765) 555-0142', note: 'a\nb' },
      { name: '🌳 Tree Pros', phone: '', note: '' },
    ];
    writeCsvObjects(path, ['name', 'phone', 'note'], objects, { bom: true });
    const raw = await readFile(path);
    equal(raw[0], 0xef);
    deepEqual(readCsvObjects(path), objects);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
