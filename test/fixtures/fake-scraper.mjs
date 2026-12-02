// Stands in for google-maps-scraper.exe in tests. FAKE_MODE: unset = 3 rows, "one" = 1 row, "empty" = header only,
// "none" = no results file, "unreadable" = a folder where the results file goes, "crash" = exit 3.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const args = process.argv.slice(2);
const results = args[args.indexOf('-results') + 1];
const sample = join(import.meta.dirname, 'raw-mini.csv');
const lines = readFileSync(sample, 'utf8').split('\n');

// What a later step would read in run.json while this search is still going (it lands in scrape.log).
const meta = JSON.parse(readFileSync(join(dirname(results), 'run.json'), 'utf8'));
console.log(`run.json status while running: ${meta.status}`);

switch (process.env.FAKE_MODE) {
  case 'crash':
    console.error('boom');
    process.exit(3);
    break;
  case 'empty':
    writeFileSync(results, lines[0] + '\n');
    break;
  case 'one':
    writeFileSync(results, lines.slice(0, 2).join('\n') + '\n');
    break;
  case 'none':
    break;
  case 'unreadable':
    mkdirSync(results);
    break;
  default:
    copyFileSync(sample, results);
}
