// Holds a file open from another process, the way Excel does, so tests see what the friend sees.
import { spawn } from 'node:child_process';

// The path and share mode come in through the environment, so no shell string is ever built from them.
const SCRIPT = [
  "$f = [System.IO.File]::Open($env:LSK_HOLD_PATH, 'Open', 'Read', $env:LSK_HOLD_SHARE)",
  "[Console]::Out.WriteLine('held')",
  '[Console]::Out.Flush()',
  '[void][Console]::In.ReadLine()',
  '$f.Close()',
].join('; ');

/**
 * Keeps path open in a PowerShell process until the returned release() is awaited.
 * share 'Read' is like Excel: others can still read the file but not change or delete it (EBUSY).
 * share 'None' stops reading too.
 */
export async function holdOpen(path, share = 'Read') {
  const ps = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SCRIPT], {
    env: { ...process.env, LSK_HOLD_PATH: path, LSK_HOLD_SHARE: share },
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
  });
  let stderr = '';
  ps.stderr.on('data', (d) => (stderr += d));
  const exited = new Promise((res) => ps.on('exit', res));
  await new Promise((res, rej) => {
    ps.stdout.on('data', (d) => {
      if (String(d).includes('held')) res();
    });
    ps.on('error', rej);
    ps.on('exit', (code) => rej(new Error(`PowerShell could not hold ${path} open (exit ${code}): ${stderr}`)));
  });
  return async () => {
    ps.stdin.end('\n');
    await exited;
  };
}
