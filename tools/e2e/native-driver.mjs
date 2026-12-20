import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 0.22 Node clients only attach. Launch with the runner's resolved environment
// so the daemon inherits the lease's SDK, PATH shims and simulator device set.
export function nativeDriver({ cwd, env, leased = false, stateRoot = tmpdir() }) {
  const stateDir = leased ? env.AGENT_DEVICE_STATE_DIR : mkdtempSync(join(stateRoot, 'noctalia-agent-'));
  if (!stateDir) throw new Error('SIMLOCK_AGENT_STATE_MISSING');
  env.AGENT_DEVICE_STATE_DIR = stateDir;
  delete env.AGENT_DEVICE_DAEMON_BASE_URL;
  delete env.AGENT_DEVICE_DAEMON_AUTH_TOKEN;
  return {
    stateDir,
    async start() {
      const { ensureDaemon } = await import('agent-device');
      await ensureDaemon({ stateDir, host: { cwd, env } });
    },
    stop() {
      // Only our private state directory can be cleaned. Simlock removes its
      // directory after release, and keeps it if cleanup could not be proven.
      const cli = join(cwd, 'node_modules/agent-device/bin/agent-device.mjs');
      const result = spawnSync(process.execPath, [cli, 'daemon', 'stop', '--clean', '--state-dir', stateDir],
        { cwd, env, encoding: 'utf8', timeout: 30_000 });
      if (!leased && !result.error && result.status === 0) rmSync(stateDir, { recursive: true, force: true });
      return result;
    },
  };
}

// Standalone commands have no Simlock release or run.mjs evidence finalizer.
export async function withPrivateDriver({ cwd, env, stateRoot }, run) {
  const driver = nativeDriver({ cwd, env, stateRoot });
  let result, stopped;
  try {
    await driver.start();
    result = await run();
  } finally {
    stopped = driver.stop();
    if (stopped.status !== 0) console.error(`Driver cleanup failed, retained state in ${driver.stateDir}`);
  }
  if (stopped.status !== 0) throw new Error('AGENT_CLEANUP_UNPROVEN');
  return result;
}
