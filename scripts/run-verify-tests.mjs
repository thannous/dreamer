// Shared contracts have exactly the same cases on every host. Native Linux
// qualification is additional evidence, announced separately rather than skipped.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('..', import.meta.url));
// The engine tests, one file per theme: node --test runs the files side by
// side (the tests of one file in order). Every scripts/test-verify-local-*.mjs
// but the Linux native suite, so a new theme file cannot be left out.
const engineTests = readdirSync(new URL('.', import.meta.url))
  .filter((name) => /^test-verify-local-.+\.mjs$/.test(name) && name !== 'test-verify-local-native.mjs')
  .sort()
  .map((name) => `scripts/${name}`);
if (!engineTests.length) throw new Error('[verify-tests] no scripts/test-verify-local-*.mjs to run');
const common = [...engineTests, 'scripts/test-platform-contracts.mjs'];
// These commands are prerequisites of the native suite, never conditions on
// a common case. A Linux verifier must qualify the actual cleanup as before.
const native = ['scripts/test-verify-local-native.mjs', 'scripts/test-test-auth-permissions-native.mjs'];
const run = files => {
  const result = spawnSync(process.execPath, ['--test', ...files], { cwd, stdio: 'inherit' });
  return result.error || result.signal ? 1 : result.status ?? 1;
};
if (process.argv.includes('--list')) {
  // What this runner hands to node --test, on Linux for the native part: the
  // test-collection guard asks, as these files are found by pattern.
  console.log(JSON.stringify([...common, ...native]));
} else {
  let status = run(common);
  if (!status && process.platform === 'linux') {
    console.log('[verify-tests] additional Linux native process/lock qualification');
    status = run(native);
  } else if (!status) {
    console.log('[verify-tests] common contracts passed; Linux native qualification is a separate run on Linux');
  }
  process.exitCode = status;
}
