import { test } from 'node:test';
import { equal, rejects } from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { takeShots } from '../scripts/screenshot.mjs';

/** A temp folder with a space and an accent in its name; cleaned up with async rm. */
async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'lsk tést-'));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** A stand-in for Playwright's browser that counts closes; its page fails the screenshot when told to. */
function fakeBrowser({ screenshotFails = false, closeFails = false } = {}) {
  const browser = {
    closed: 0,
    async newPage() {
      return {
        goto: async () => {},
        evaluate: async () => {},
        waitForTimeout: async () => {},
        screenshot: async () => {
          if (screenshotFails) throw new Error('screenshot failed');
        },
        close: async () => {},
      };
    },
    async close() {
      browser.closed++;
      if (closeFails) throw new Error('close failed');
    },
  };
  return browser;
}

function fakeServer() {
  const server = { url: 'http://127.0.0.1:1', closed: 0, close: async () => void server.closed++ };
  return server;
}

test('takeShots closes the browser when the local server does not start', () =>
  withTemp(async (tmp) => {
    const browser = fakeBrowser();
    const serve = async () => {
      throw new Error('no free port');
    };
    await rejects(takeShots({ browser, dist: tmp, shotsDir: join(tmp, 'shots'), stamp: 's', serve }), /no free port/);
    equal(browser.closed, 1);
  }));

test('takeShots closes the browser and the server when a screenshot fails', () =>
  withTemp(async (tmp) => {
    const browser = fakeBrowser({ screenshotFails: true });
    const server = fakeServer();
    await rejects(takeShots({ browser, dist: tmp, shotsDir: join(tmp, 'shots'), stamp: 's', serve: async () => server }), /screenshot failed/);
    equal(browser.closed, 1);
    equal(server.closed, 1);
  }));

test('takeShots still closes the server when closing the browser fails', () =>
  withTemp(async (tmp) => {
    const browser = fakeBrowser({ closeFails: true });
    const server = fakeServer();
    await rejects(takeShots({ browser, dist: tmp, shotsDir: join(tmp, 'shots'), stamp: 's', serve: async () => server }), /close failed/);
    equal(server.closed, 1);
  }));

test('takeShots takes a desktop and a phone picture and closes both when all goes well', () =>
  withTemp(async (tmp) => {
    const browser = fakeBrowser();
    const server = fakeServer();
    const paths = await takeShots({ browser, dist: tmp, shotsDir: join(tmp, 'shots'), stamp: 's', serve: async () => server });
    equal(paths.join('|'), [join(tmp, 'shots', 's-1440.png'), join(tmp, 'shots', 's-390.png')].join('|'));
    equal(browser.closed, 1);
    equal(server.closed, 1);
  }));
