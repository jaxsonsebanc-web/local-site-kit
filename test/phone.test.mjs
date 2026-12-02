import { test } from 'node:test';
import { equal, ok } from 'node:assert/strict';
import { normalizePhone, isTollFree, formatPhone } from '../scripts/lib/phone.mjs';

test('normalizePhone returns 10 digits and drops a leading 1', () => {
  for (const p of ['(765) 555-0142', '+1 765-555-0142', '1-765-555-0142']) equal(normalizePhone(p), '7655550142');
});

test('normalizePhone returns null for short or empty input', () => {
  equal(normalizePhone('555-0142'), null);
  equal(normalizePhone(''), null);
});

test('isTollFree knows the toll-free area codes', () => {
  for (const a of ['800', '833', '844', '855', '866', '877', '888']) ok(isTollFree(a + '5551234'));
  ok(!isTollFree('7655550142'));
});

test('formatPhone formats 10 digits', () => {
  equal(formatPhone('7655550142'), '(765) 555-0142');
});
