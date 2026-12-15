import path from 'node:path';
import { HEAVY_LOCK } from '../verify-local.mjs';

// On macOS a verified batch already holds the machine lock and supervises
// the whole process group. Its scratch commands can use the engine's normal
// nested path. Never mark a lock as held here. Standalone runs and Linux's
// process-group tests still acquire a separate lock per scratch repository.
export function fixtureLock(root, env = process.env, platform = process.platform) {
  const lock = env.VERIFY_LOCAL_HEAVY_LOCK || HEAVY_LOCK;
  if (platform === 'darwin' && env.VERIFY_LOCAL_HEAVY_LOCK_HELD === lock
      && /^[a-f0-9]{16}$/.test(env.VERIFY_LOCAL_RUN_ID)) return lock;
  return path.join(root, 'heavy.lock');
}
