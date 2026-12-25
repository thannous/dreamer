// First check of every run: the Node that runs the checks is the one .nvmrc
// pins. The web journeys refuse any other (tools/e2e/run.mjs), and
// a run that found out at its last check would have done every other one for nothing.
// This fails before any other check instead.
// The command asks the `node` on PATH, the one every check's shell starts.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The refusal for `version`, or null when it is the pinned one. */
export function runtimeRefusal(version, pinned) {
  if (version === pinned) return null;
  return `Node ${pinned} is required (.nvmrc); this is ${version}. Nothing else ran. Run the same command under the pinned version: mise exec -- <command> (mise install adds it).`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const pinned = `v${readFileSync(new URL('../.nvmrc', import.meta.url), 'utf8').trim()}`;
  const refusal = runtimeRefusal(process.version, pinned);
  if (refusal) {
    console.error(refusal);
    process.exitCode = 1;
  } else {
    console.log(`Node ${pinned}, as .nvmrc pins.`);
  }
}
