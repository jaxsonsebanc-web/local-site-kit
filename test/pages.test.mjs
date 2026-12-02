import { test } from 'node:test';
import { equal, deepEqual, ok, throws } from 'node:assert/strict';
import { parseProjectList, productionUrl, listArgs, createArgs, deployArgs, deleteArgs, isNotLoggedIn } from '../scripts/lib/pages.mjs';

const out =
  '⛅️ wrangler 4.170.0\n[{"Project Name":"joes-lawn","Project Domains":"joes-lawn-7xq.pages.dev, joeslawn.com","Git Provider":"No","Last Modified":"1 minute ago"}]';

test('parseProjectList reads the JSON after the banner and splits the domains', () => {
  deepEqual(parseProjectList(out), [{ name: 'joes-lawn', domains: ['joes-lawn-7xq.pages.dev', 'joeslawn.com'] }]);
});

test('parseProjectList reads an empty list and refuses text with no list', () => {
  deepEqual(parseProjectList('banner\n[]\n'), []);
  throws(() => parseProjectList('no list here'), /project list/);
});

test('productionUrl is the first pages.dev domain, with https, or null', () => {
  equal(productionUrl(parseProjectList(out), 'joes-lawn'), 'https://joes-lawn-7xq.pages.dev');
  equal(productionUrl([], 'x'), null);
  equal(productionUrl([{ name: 'a', domains: ['a.com'] }], 'a'), null);
});

test('wrangler arguments', () => {
  deepEqual(listArgs(), ['pages', 'project', 'list', '--json']);
  ok(createArgs('a').includes('--force'));
  deepEqual(createArgs('a'), ['pages', 'project', 'create', 'a', '--production-branch', 'main', '--force']);
  ok(!deployArgs('d', 'a').includes('--force'));
  ok(deployArgs('d', 'a').includes('--commit-dirty=true'));
  deepEqual(deployArgs('d', 'a'), ['pages', 'deploy', 'd', '--project-name', 'a', '--branch', 'main', '--commit-dirty=true']);
  deepEqual(deleteArgs('a'), ['pages', 'project', 'delete', 'a', '--yes']);
});

test('isNotLoggedIn spots the login message', () => {
  ok(isNotLoggedIn('You are not authenticated. Please run `wrangler login`.'));
  ok(!isNotLoggedIn('Something else went wrong.'));
});

// What wrangler 4.170.0 prints when logged out with no stdin (verbatim).
const NO_TOKEN =
  "In a non-interactive environment, it's necessary to set a CLOUDFLARE_API_TOKEN environment variable for wrangler to work. Please go to https://developers.cloudflare.com/fundamentals/api/get-started/create-token/ for instructions on how to create an api token, and assign its value to CLOUDFLARE_API_TOKEN.";

test('isNotLoggedIn spots the no-token message, with or without colour codes', () => {
  ok(isNotLoggedIn(NO_TOKEN));
  ok(isNotLoggedIn(`\x1b[31m${NO_TOKEN}\x1b[0m`));
});
