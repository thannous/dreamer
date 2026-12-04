#!/usr/bin/env node
// Destroys one backend service's disposable stack and removes its workdir once the
// service lets go of this process's stdin: the service ends it when it stops, and the
// system closes it when the process that owns the service dies (a third Ctrl+C, a
// crash, SIGKILL). Detached in its own process group, a Ctrl+C never reaches it.
// stdin carries one command per line: `start <pid>` while `stack start` runs,
// `started` once it has exited, `stack <id>` once the stack is identified. The guard
// writes `ready` on stdout once it listens: the service starts no stack before that.
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';

const [cli, workdir, destroyOption] = process.argv.slice(2);
if (!cli || !workdir || !['--stack', '--stack-id'].includes(destroyOption))
  throw new Error('Usage: backend-stack-guard.mjs <cli> <workdir> --stack|--stack-id');
// The owner's stderr may close first; nothing here may die of a failed write.
process.stderr.on('error', () => undefined);
const report = message => { try { process.stderr.write(`[backend] ${message}\n`); } catch { /* closed */ } };

let starting = false;
let startPid;
let stackId;
let pending = '';
process.stdin.setEncoding('utf8');
process.stdin.on('error', () => undefined);
process.stdin.on('data', chunk => {
  pending += chunk;
  for (let end = pending.indexOf('\n'); end >= 0; end = pending.indexOf('\n')) {
    const [command, value] = pending.slice(0, end).split(' ');
    pending = pending.slice(end + 1);
    if (command === 'start' && /^\d+$/.test(value)) { starting = true; startPid = Number(value); }
    else if (command === 'started') startPid = undefined;
    else if (command === 'stack' && /^[a-f0-9]{64}$/.test(value)) stackId = value;
  }
});

const alive = pid => {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
};
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

/** A `stack start` the owner could not stop: end it before destroying what it started. */
async function stopStart(pid) {
  for (const [signal, waitMs] of [['SIGTERM', 15_000], ['SIGKILL', 5_000]]) {
    if (!alive(pid)) return;
    try { process.kill(pid, signal); } catch { return; }
    for (const deadline = Date.now() + waitMs; Date.now() < deadline && alive(pid);) await pause(100);
  }
}

function destroy() {
  // Only this stack (or this workdir's own project) is destroyed: never a reset or --all.
  const argv = ['stack', 'destroy', '--workdir', workdir, ...(stackId ? [destroyOption, stackId] : []), '--yes'];
  return new Promise(resolve => {
    // Captured, not inherited: a closed owner pipe must not kill the CLI mid-destroy.
    const child = spawn(cli, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output = (output + chunk).slice(-4000); });
    const timer = setTimeout(() => child.kill('SIGKILL'), 120_000);
    child.once('error', error => { clearTimeout(timer); resolve({ ok: false, detail: error.message }); });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ ok: code === 0, detail: `${code ?? signal}\n${output.trim()}` });
    });
  });
}

process.stdin.once('close', async () => {
  let ok = true;
  try {
    if (startPid !== undefined) await stopStart(startPid);
    if (starting) {
      const result = await destroy();
      ok = result.ok;
      report(ok ? `Destroyed local stack ${stackId ?? '(unidentified)'}` : `Could not destroy local stack ${stackId ?? '(unidentified)'} (${result.detail})`);
    }
  } finally {
    // The workdir holds this run's keys: nothing stays in the temp directory.
    rmSync(workdir, { recursive: true, force: true });
  }
  process.exitCode = ok ? 0 : 1;
});

// Every listener is in place: the owner may start the stack.
process.stdout.on('error', () => undefined);
process.stdout.write('ready\n');
