// Stands in for google-maps-scraper.exe in tests. FAKE_MODE: unset = 3 rows, "empty" = header only, "crash" = exit 3.
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const results = args[args.indexOf('-results') + 1];
const sample = join(import.meta.dirname, 'raw-mini.csv');

if (process.env.FAKE_MODE === 'crash') {
  console.error('boom');
  process.exit(3);
}
if (process.env.FAKE_MODE === 'empty') {
  writeFileSync(results, readFileSync(sample, 'utf8').split('\n')[0] + '\n');
} else {
  copyFileSync(sample, results);
}
