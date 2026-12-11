'use strict';

const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const run = promisify(execFile);

// The phone never chooses a repository, ref or command. Compare Metro's stamp,
// even if somebody has since moved the worktree to another commit.
async function compareMaster(root, revision) {
  const git = async (...args) => (await run('git', args, {
    cwd: root, timeout: 8000, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
  })).stdout.trim();

  await git('fetch', '--no-write-fetch-head', '--no-tags', '--no-recurse-submodules',
    '--no-auto-maintenance', 'origin', 'refs/heads/master:refs/remotes/origin/master');
  if (await git('rev-parse', '--is-shallow-repository') !== 'false') {
    throw new Error('Incomplete history');
  }

  const counts = await git('rev-list', '--left-right', '--count', `${revision}...refs/remotes/origin/master`);
  const [ahead, behind] = counts.split(/\s+/).map(Number);
  return { revision, ahead, behind };
}

function withQaMasterStatus(config, root, env = process.env) {
  const revision = env.EXPO_PUBLIC_NOCTALIA_QA_REVISION;
  if (env.NOCTALIA_DREAMER_QA_BUILD !== '1' || env.EAS_BUILD === 'true'
    || !/^[a-f0-9]{8,40}$/.test(revision ?? '')) return;

  const enhance = config.server.enhanceMiddleware;
  config.server.enhanceMiddleware = (middleware, server) => {
    const next = enhance ? enhance(middleware, server) : middleware;
    let pending;
    let expires = 0;
    return (req, res, done) => {
      if (req.method !== 'GET' || req.url !== '/__noctalia/qa-master') return next(req, res, done);

      // Share the lookup across devices and rapid Settings reopens, including failures.
      if (!pending || Date.now() >= expires) {
        expires = Date.now() + 15000;
        pending = compareMaster(root, revision).catch(() => null);
      }
      pending.then(result => {
        res.writeHead(result ? 200 : 503, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
        res.end(JSON.stringify(result));
      });
    };
  };
}

module.exports = { withQaMasterStatus };
