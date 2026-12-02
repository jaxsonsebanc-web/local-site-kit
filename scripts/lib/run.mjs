import { spawn } from 'node:child_process';
import { createWriteStream, writeSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOT } from './paths.mjs';

const SAFE_SHELL_ARG = /^[A-Za-z0-9@._:=\/+-]+$/;

/** npm/npx on Windows need a shell, so their args must be plain words. Throws otherwise. */
export function checkShellArgs(args) {
  for (const a of args) {
    if (typeof a !== 'string' || !SAFE_SHELL_ARG.test(a)) {
      throw new Error(`Unsafe argument for a shell command: ${JSON.stringify(a)}`);
    }
  }
}

/**
 * Runs a command without ever building a shell string, except npm/npx on Windows
 * (they are .cmd files and need a shell); those args are checked first.
 */
export function run(cmd, args = [], { cwd, env, inherit = false, logFile } = {}) {
  return new Promise((resolvePromise, reject) => {
    const useShell = process.platform === 'win32' && (cmd === 'npm' || cmd === 'npx');
    let child;
    try {
      if (useShell) {
        checkShellArgs(args);
        // Args passed the whitelist above, so joining them is safe. Passing an args
        // array together with shell:true is deprecated in current Node.
        child = spawn([cmd, ...args].join(' '), { cwd, env, shell: true, windowsHide: true });
      } else {
        child = spawn(cmd, args, { cwd, env, shell: false, windowsHide: true });
      }
    } catch (err) {
      reject(err);
      return;
    }

    const log = logFile ? createWriteStream(logFile) : null;
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      stdout += d;
      if (inherit) process.stdout.write(d);
      log?.write(d);
    });
    child.stderr.on('data', (d) => {
      stderr += d;
      if (inherit) process.stderr.write(d);
      log?.write(d);
    });

    let settled = false;
    const finish = (code) => {
      if (settled) return;
      settled = true;
      const done = () => resolvePromise({ code, stdout, stderr });
      if (log) log.end(done);
      else done();
    };
    // A command that cannot start (not installed, bad path) is reported like any failure.
    child.on('error', (err) => {
      stderr += err.message;
      finish(-1);
    });
    child.on('close', (code) => finish(code ?? -1));
  });
}

/** The pinned wrangler's entry file. Run it with process.execPath, never through a shell. */
export function wranglerEntry() {
  return join(ROOT, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
}

/** The one way a CLI ends on a problem: two plain lines on stderr, exit code 1. */
export function fail(message, nextStep) {
  const text = `✖ ${message}\n→ ${nextStep}\n`;
  try {
    writeSync(2, text); // synchronous, so the text is out before we exit
  } catch {
    process.stderr.write(text);
  }
  process.exit(1);
}

/** Opens a file or folder with its default app. Explorer exits 1 even on success, so the code is ignored. */
export async function openFile(path) {
  await run('explorer.exe', [resolve(path)]);
}
