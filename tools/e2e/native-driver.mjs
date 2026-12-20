import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 0.22 Node clients only attach. Launch with the runner's resolved environment
// so the daemon inherits the lease's SDK, PATH shims and simulator device set.
export function nativeDriver({ cwd, env, leased = false, stateRoot, onSignal }) {
  // release-simulators budgets this parent for a separately leased simulator.
  const externalRoot = env.E2E_DEVICE && env.SIMLOCK_IOS_DEVICE_SET && env.AGENT_DEVICE_STATE_DIR;
  const stateDir = leased ? env.AGENT_DEVICE_STATE_DIR
    : mkdtempSync(join(stateRoot ?? (externalRoot || tmpdir()), 'noctalia-agent-'));
  if (!stateDir) throw new Error('SIMLOCK_AGENT_STATE_MISSING');
  env.AGENT_DEVICE_STATE_DIR = stateDir;
  delete env.AGENT_DEVICE_DAEMON_BASE_URL;
  delete env.AGENT_DEVICE_DAEMON_AUTH_TOKEN;
  return {
    stateDir,
    async start() {
      // ensureDaemon starts a detached process. Wait for its registration even
      // after a signal so stop() can reach it before the runner exits.
      if (onSignal) {
        process.on('SIGINT', onSignal);
        process.on('SIGTERM', onSignal);
      }
      const { ensureDaemon } = await import('agent-device');
      await ensureDaemon({ stateDir, host: { cwd, env } });
    },
    stop() {
      // Only our private state directory can be cleaned. Simlock removes its
      // directory after release, and keeps it if cleanup could not be proven.
      const cli = join(cwd, 'node_modules/agent-device/bin/agent-device.mjs');
      const result = spawnSync(process.execPath, [cli, 'daemon', 'stop', '--clean', '--state-dir', stateDir],
        { cwd, env, encoding: 'utf8', timeout: 30_000 });
      if (onSignal) {
        process.off('SIGINT', onSignal);
        process.off('SIGTERM', onSignal);
      }
      if (!leased && !result.error && result.status === 0) rmSync(stateDir, { recursive: true, force: true });
      return result;
    },
  };
}

// Standalone commands have no Simlock release or run.mjs evidence finalizer.
export async function withPrivateDriver({ cwd, env, stateRoot }, run) {
  let result, stopped, interrupted, child;
  const driver = nativeDriver({ cwd, env, stateRoot, onSignal(signal) {
    interrupted ??= signal;
    if (child?.exitCode === null && child.signalCode === null) child.kill(signal);
  } });
  try {
    await driver.start();
    if (!interrupted) result = await run(sdkChild => { child = sdkChild; });
  } finally {
    stopped = driver.stop();
    if (stopped.status !== 0) console.error(`Driver cleanup failed, retained state in ${driver.stateDir}`);
  }
  if (interrupted) throw new Error(`AGENT_INTERRUPTED_${interrupted}`);
  if (stopped.status !== 0) throw new Error('AGENT_CLEANUP_UNPROVEN');
  return result;
}
