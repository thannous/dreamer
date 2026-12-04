#!/usr/bin/env node
'use strict';
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { KEPT_SUPABASE_ENV, countLocalMigrationFixtures, supabaseCli, supabaseCliEnv, supabaseDestroyOption } = require('./lib/backend-e2e-local.cjs');
const { withOwnedProcess } = require('./lib/backend-e2e-process.cjs');

// The backend journeys' own stack is a TesterArmy service (tools/e2e/backend-service.ts):
// the runner starts it before the app and destroys it after, whatever the entry point.
// This command keeps the release gate's options and the evidence the service cannot
// write before the run starts: the CLI version, the migration fixtures and the rerun.
const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const runtimeIndex = args.indexOf('--runtime');
const requestedRuntime = runtimeIndex >= 0 ? args.splice(runtimeIndex, 2)[1] : undefined;
// The native Supabase runtime is the only owned stack: no Docker, no Podman.
if (runtimeIndex >= 0 && requestedRuntime !== 'native') throw new Error('--runtime accepts only native (Docker and Podman runtimes were removed)');
// The former supplied-VM mode (--status-file, --prepare-only, fixed port 56321) ran the CLI's
// default container stack inside a VM; it was removed with Docker. Every run owns a new native stack.
for (const removed of ['--status-file', '--prepare-only']) {
  if (args.includes(removed)) throw new Error(`${removed} was removed with the Docker VM mode; every run owns a native stack`);
}
const qualificationIndex = args.indexOf('--qualify-ti528');
const qualifyTi528 = qualificationIndex >= 0;
if (qualifyTi528) args.splice(qualificationIndex, 1);
// An empty selection never starts the service, so TI528 could not run: refuse a green run without it.
if (qualifyTi528 && args.includes('--pass-with-no-tests')) throw new Error('--qualify-ti528 cannot pass with no tests: TI528 runs only after the journeys');
const mailIndex = args.indexOf('--mail');
const mail = mailIndex >= 0;
if (mail) args.splice(mailIndex, 1);
if (args.includes('--mail')) throw new Error('--mail may be specified only once');
const quote = arg => `'${arg.replaceAll("'", "'\"'\"'")}'`;
const rerunArgs = [...(requestedRuntime ? ['--runtime', requestedRuntime] : []),
  ...(qualifyTi528 ? ['--qualify-ti528'] : []), ...(mail ? ['--mail'] : []), ...args].map(quote).join(' ');
// The rerun repeats the overrides that chose the executable, the database user and the workers.
const rerunEnv = ['E2E_SUPABASE_CLI', 'E2E_SUPABASE_HOME', 'E2E_WORKERS', ...KEPT_SUPABASE_ENV]
  .filter(key => process.env[key]).map(key => `${key}=${quote(process.env[key])} `).join('');

async function main() {
  return withOwnedProcess(async runChild => {
    const cli = supabaseCli(root, process.env);
    const version = spawnSync(cli, ['--version'], { cwd: root, env: supabaseCliEnv(root, process.env),
      stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
    if (version.error) throw version.error;
    if (version.status !== 0) throw new Error(`${path.basename(cli)} failed (${version.status ?? version.signal})`);
    const cliVersion = version.stdout.trim();
    supabaseDestroyOption(cliVersion);
    // --mail and --qualify-ti528 reach the service as the two switches the config reads.
    await runChild(process.execPath, ['tools/e2e/run.mjs', 'backend', 'web', 'run', ...args], {
      cwd: root,
      env: { ...process.env, E2E_BACKEND_MAIL: mail ? '1' : '0', E2E_BACKEND_QUALIFY_TI528: qualifyTi528 ? '1' : '0',
        E2E_BACKEND_RUNTIME: 'native', E2E_BACKEND_CLI_VERSION: cliVersion,
        E2E_BACKEND_RERUN: `${rerunEnv}mise exec -- npm run test:e2e:backend${rerunArgs ? ` -- ${rerunArgs}` : ''}`,
        E2E_BACKEND_MIGRATION_FIXTURES: JSON.stringify(countLocalMigrationFixtures(path.join(root, 'supabase/migrations'))) },
    });
  });
}
module.exports = main;
if (require.main === module) main().catch(error => {
  console.error(error.message);
  process.exitCode = error.exitCode ?? 1;
});
