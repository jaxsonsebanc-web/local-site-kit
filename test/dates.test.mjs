import { test } from 'node:test';
import { equal } from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { localDate } from '../scripts/lib/dates.mjs';

const DATES = pathToFileURL(resolve(import.meta.dirname, '../scripts/lib/dates.mjs')).href;

/** localDate(at) and the UTC offset in minutes, worked out by a fresh node running in time zone tz. */
function inZone(tz, at) {
  const code = `import { localDate } from ${JSON.stringify(DATES)}; const at = new Date(${JSON.stringify(at)}); console.log(at.getTimezoneOffset() + ' ' + localDate(at));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', env: { ...process.env, TZ: tz } });
  equal(r.status, 0, r.stderr);
  const [offset, date] = r.stdout.trim().split(' ');
  return { offset: Number(offset), date };
}

test('localDate is the local calendar date, even late in the evening', () => {
  // 11:30 pm local on Dec 1: UTC may already say Dec 2, the local date must not.
  equal(localDate(new Date(2026, 11, 1, 23, 30)), '2026-12-01');
  equal(localDate(new Date(2026, 0, 5, 0, 5)), '2026-01-05');
});

test('localDate follows the local clock, not UTC, whatever zone this machine is in (R26)', () => {
  // 10 pm on Dec 1 in Indiana is already Dec 2 in UTC.
  const west = inZone('America/Indiana/Indianapolis', '2026-12-02T03:00:00Z');
  equal(west.offset, 300, 'the child node did not take TZ');
  equal(west.date, '2026-12-01');
  // 5 am on Dec 2 in Tokyo is still Dec 1 in UTC.
  const east = inZone('Asia/Tokyo', '2026-12-01T20:00:00Z');
  equal(east.offset, -540, 'the child node did not take TZ');
  equal(east.date, '2026-12-02');
});

test('localDate defaults to now and has the YYYY-MM-DD shape', () => {
  equal(/^\d{4}-\d{2}-\d{2}$/.test(localDate()), true);
});
