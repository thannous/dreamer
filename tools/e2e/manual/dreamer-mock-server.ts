import { spawn } from 'node:child_process';
import { closeSync, openSync, writeSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Readable } from 'node:stream';
import { setTimeout as delay } from 'node:timers/promises';
import { managedAppCommand } from '../managed-app.ts';
import { webPort } from '../web-ports.mjs';

async function reservePort(requested: number): Promise<number> {
  const socket = createServer();
  await new Promise<void>((resolve, reject) => {
    socket.once('error', reject);
    socket.listen(requested, '127.0.0.1', resolve);
  });
  const address = socket.address();
  await new Promise<void>((resolve, reject) => socket.close(error => error ? reject(error) : resolve()));
  if (!address || typeof address === 'string') throw new Error('APP_PORT_UNAVAILABLE');
  return address.port;
}

// Expo writes this address only after starting its own Metro server. A different
// process answering on the reserved port must not become the diagnostic target.
async function waitForExpo(stdout: Readable, port: number, signal: AbortSignal) {
  const lines = createInterface({ input: stdout });
  const abort = () => lines.close();
  signal.addEventListener('abort', abort, { once: true });
  try {
    signal.throwIfAborted();
    const ready = new RegExp(`^Waiting on http://(?:localhost|127\\.0\\.0\\.1):${port}/?$`);
    for await (const line of lines) {
      if (ready.test(line.trim())) return;
    }
    if (signal.aborted) throw new Error('APP_UNREACHABLE');
    throw new Error('APP_START_FAILED');
  } finally {
    signal.removeEventListener('abort', abort);
    lines.close();
  }
}

export async function dreamerMockServer(root: string, output: string, signal: AbortSignal) {
  const port = await reservePort(webPort('dreamer', process.env));
  const url = `http://localhost:${port}`;
  const command = managedAppCommand(root, 'start:mock');
  const log = openSync(join(output, 'app.log'), 'wx');
  const child = spawn(command.executable, [...command.args, '--web', '--localhost', '--port', String(port)], {
    cwd: root, stdio: ['ignore', 'pipe', log],
    env: { ...process.env, CI: '1', NO_COLOR: '1', FORCE_COLOR: '0', EXPO_OFFLINE: '1', EXPO_NO_METRO_LAZY: '1',
      NOCTALIA_APP_VARIANT: 'noctalia', EXPO_PUBLIC_APP_VARIANT: 'noctalia', EXPO_PUBLIC_MOCK_MODE: 'true',
      EXPO_PUBLIC_MOCK_AUDIO: 'true', EXPO_PUBLIC_MOCK_PERSISTENCE: 'true',
      EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED: String(process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true') },
  });
  const stdout = child.stdout!; // The spawn configuration pipes stdout.
  stdout.on('data', chunk => writeSync(log, chunk));
  const stopped = new Promise<boolean>(resolve => {
    child.once('error', () => resolve(true));
    child.once('close', () => resolve(true));
  });
  async function close() {
    try {
      child.kill('SIGTERM');
      if (await Promise.race([stopped, delay(8_000, false, { ref: false })])) return;
      child.kill('SIGKILL');
      if (!await Promise.race([stopped, delay(3_000, false, { ref: false })])) throw new Error('APP_CLEANUP_FAILED');
    } finally { closeSync(log); }
  }
  return {
    url, close,
    async ready() {
      await waitForExpo(stdout, port, AbortSignal.any([signal, AbortSignal.timeout(120_000)]));
      try {
        const status = await fetch(new URL('/status', url), {
          redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(5_000)]),
        });
        if (status.ok && (await status.text()).trim() === 'packager-status:running') return;
      } catch { /* The same readiness error covers a refused connection and a bad status. */ }
      throw new Error('APP_UNREACHABLE');
    },
  };
}
