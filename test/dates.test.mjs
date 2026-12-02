import { test } from 'node:test';
import { equal } from 'node:assert/strict';
import { localDate } from '../scripts/lib/dates.mjs';

test('localDate is the local calendar date, even late in the evening', () => {
  // 11:30 pm local on Dec 1: UTC may already say Dec 2, the local date must not.
  equal(localDate(new Date(2026, 11, 1, 23, 30)), '2026-12-01');
  equal(localDate(new Date(2026, 0, 5, 0, 5)), '2026-01-05');
});

test('localDate defaults to now and has the YYYY-MM-DD shape', () => {
  equal(/^\d{4}-\d{2}-\d{2}$/.test(localDate()), true);
});
