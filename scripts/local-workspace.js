#!/usr/bin/env node
'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { prepare, release, status } = require('./lib/local-workspace');

// `prepare --setup` installs what `npm run verify:pr` needs in the workspace
// (root, e2e tooling and browsers, Meditation), so that a first proof there is
// not left incomplete. What it installs is declared regenerable, for release.
const SETUP_SCRIPT = 'scripts/setup_agent_session.sh';
const SETUP_REGENERABLE = ['node_modules', 'tools/e2e/node_modules', 'apps/meditation/node_modules'];

function setup(workspace) {
  if (!fs.existsSync(path.join(workspace, SETUP_SCRIPT))) throw new Error('WORKSPACE_SETUP_UNAVAILABLE');
  // This command answers with one JSON line on stdout: the installs report on stderr.
  const result = spawnSync('bash', [SETUP_SCRIPT, '--meditation'], { cwd: workspace, stdio: ['ignore', 2, 2] });
  if (result.status !== 0) throw new Error('WORKSPACE_SETUP_FAILED');
}

function main(args = process.argv.slice(2)) {
  if (!args.length || args.includes('--help')) {
    console.log('Usage: npm run workspace -- <prepare|scratch|status|release|retain> --task <name> [--repo <primary-project>] [--ref <commit>] [--owner-pid <pid>] [--regenerable <relative-path>] [--setup]');
    console.log('prepare --setup also installs what verify:pr needs there (scripts/setup_agent_session.sh --meditation) and declares those node_modules regenerable.');
    console.log('Workspaces live under ~/Projects/.workspaces/<repo>/<task>. Pass --projects for an explicit Projects root. Release refuses changed commits, WIP and undeclared ignored files. Existing npm/pnpm caches are inherited.');
    return;
  }
  const [command, ...flags] = args;
  const { values } = parseArgs({ args: flags, options: {
    task: { type: 'string' }, repo: { type: 'string' }, ref: { type: 'string' }, projects: { type: 'string' },
    'owner-pid': { type: 'string' }, regenerable: { type: 'string', multiple: true }, setup: { type: 'boolean' },
  } });
  if (values.setup && command !== 'prepare') throw new Error('WORKSPACE_SETUP_ONLY_WITH_PREPARE');
  const options = { ...values, ownerPid: values['owner-pid'] };
  if (values.setup) options.regenerable = [...new Set([...(values.regenerable ?? []), ...SETUP_REGENERABLE])];
  const result = command === 'prepare' ? prepare(options)
    : command === 'scratch' ? prepare(options, 'scratch')
      : command === 'release' ? release(options)
        : command === 'retain' ? release(options, true)
          : command === 'status' ? status(options) : null;
  if (!result) throw new Error('UNKNOWN_WORKSPACE_COMMAND');
  if (values.setup) {
    setup(result.path);
    result.setup = 'done';
  }
  console.log(JSON.stringify(result));
}
if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { main };
