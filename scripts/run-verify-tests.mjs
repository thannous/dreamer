// Shared contracts have exactly the same cases on every host. Announce
// additional process and lock qualification separately.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { hasFlock } from './verify-local.mjs';

const cwd = fileURLToPath(new URL('..', import.meta.url));
// The native suite imports the lock tests on Linux. On Macs with flock
// run them alongside the common contracts, without Linux-only utilities.
const locks = 'scripts/test-verify-local-flock.mjs';
const native = ['scripts/test-verify-local-native.mjs', 'scripts/test-test-auth-permissions-native.mjs'];
// Discover every other theme automatically and run the files in parallel.
const engineTests = readdirSync(new URL('.', import.meta.url))
  .filter((name) => /^test-verify-local-.+\.mjs$/.test(name))
  .sort()
  .map((name) => `scripts/${name}`)
  .filter((file) => file !== locks && !native.includes(file));
if (!engineTests.length) throw new Error('[verify-tests] no scripts/test-verify-local-*.mjs to run');
const common = [...engineTests, 'scripts/test-platform-contracts.mjs'];
const run = files => {
  const result = spawnSync(process.execPath, ['--test', ...files], { cwd, stdio: 'inherit' });
  return result.error || result.signal ? 1 : result.status ?? 1;
};
if (process.argv.includes('--list')) {
  // What this runner hands to node --test, on Linux for the native part: the
  // test-collection guard asks, as these files are found by pattern.
  console.log(JSON.stringify([...common, locks, ...native]));
} else {
  const macLocks = process.platform === 'darwin' && hasFlock();
  if (macLocks) console.log('[verify-tests] additional Mac fleet lock qualification');
  let status = run(macLocks ? [...common, locks] : common);
  if (!status && process.platform === 'linux') {
    console.log('[verify-tests] additional Linux native process/lock qualification');
    status = run(native);
  } else if (!status) {
    console.log('[verify-tests] common contracts passed; Linux native qualification is a separate run on Linux');
  }
  process.exitCode = status;
}
