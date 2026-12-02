import { spawn } from 'node:child_process';
import { createWriteStream, mkdirSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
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
 * Opens a run's log file, making its folder first. A log that cannot be opened or
 * written never stops the run: logging just stops. Returns null when there is no logFile.
 */
function openLog(logFile) {
  if (!logFile) return null;
  let stream;
  try {
    mkdirSync(dirname(resolve(logFile)), { recursive: true });
  } catch {
    // createWriteStream below reports the same problem through 'error'.
  }
  try {
    stream = createWriteStream(logFile);
  } catch {
    return null;
  }
  let broken = false;
  // Kept for the stream's whole life, so a log error can never crash the process.
  stream.on('error', () => {
    broken = true;
  });
  return {
    write(d) {
      if (!broken) stream.write(d);
    },
    // Calls done once the file is closed, or right away if the log already failed.
    close(done) {
      let called = false;
      const once = () => {
        if (called) return;
        called = true;
        done();
      };
      if (broken) return once();
      stream.once('error', once);
      stream.once('close', once);
      stream.end();
    },
  };
}

/**
 * Runs a command without ever building a shell string, except npm/npx on Windows
 * (they are .cmd files and need a shell); those args are checked first.
 */
export function run(cmd, args = [], { cwd, env, inherit = false, logFile } = {}) {
  return new Promise((resolvePromise, reject) => {
    const useShell = process.platform === 'win32' && (cmd === 'npm' || cmd === 'npx');
    // stdin is never an open pipe: nothing writes to it, so a child that reads it or
    // waits at a prompt would hang. With inherit the user can answer the prompt.
    const stdio = [inherit ? 'inherit' : 'ignore', 'pipe', 'pipe'];
    let child;
    try {
      if (useShell) {
        checkShellArgs(args);
        // Args passed the whitelist above, so joining them is safe. Passing an args
        // array together with shell:true is deprecated in current Node.
        child = spawn([cmd, ...args].join(' '), { cwd, env, stdio, shell: true, windowsHide: true });
      } else {
        child = spawn(cmd, args, { cwd, env, stdio, shell: false, windowsHide: true });
      }
    } catch (err) {
      reject(err);
      return;
    }

    const log = openLog(logFile);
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
      if (log) log.close(done);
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

function writeProblem(message, nextStep) {
  const text = `✖ ${message}\n→ ${nextStep}\n`;
  try {
    writeSync(2, text); // synchronous, so the text is out before we exit
  } catch {
    process.stderr.write(text);
  }
}

/** The one way a CLI ends on a problem: two plain lines on stderr, exit code 1. */
export function fail(message, nextStep) {
  writeProblem(message, nextStep);
  process.exit(1);
}

/**
 * Same two lines and exit code 1 as fail(), but the process is not exited: the caller returns and Node
 * ends by itself. Use it after any fetch, because process.exit() while a socket is still closing aborts
 * Node on Windows (exit code 0xC0000409).
 */
export function failSoft(message, nextStep) {
  writeProblem(message, nextStep);
  process.exitCode = 1;
}

/** Opens a file or folder with its default app. Explorer exits 1 even on success, so the code is ignored. */
export async function openFile(path) {
  await run('explorer.exe', [resolve(path)]);
}
