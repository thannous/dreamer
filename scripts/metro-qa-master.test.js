'use strict';
/* global describe, expect, it */

const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { withQaMasterStatus } = require('./metro-qa-master');

function middleware(root, revision, overrides) {
  const config = { server: {} };
  withQaMasterStatus(config, root, {
    NOCTALIA_DREAMER_QA_BUILD: '1', EXPO_PUBLIC_NOCTALIA_QA_REVISION: revision, ...overrides,
  });
  return config.server.enhanceMiddleware?.(() => 'normal');
}

function request(handler) {
  return new Promise(resolve => {
    let code;
    handler({ method: 'GET', url: '/__noctalia/qa-master' }, {
      writeHead(status) { code = status; },
      end(data) { resolve({ code, body: JSON.parse(data) }); },
    });
  });
}

describe('QA master comparison', () => {
  it('only serves a fixed GET route on the local QA development server', () => {
    expect(middleware('.', 'deadbeef', { EAS_BUILD: 'true' })).toBeUndefined();
    expect(middleware('.', 'deadbeef', { NOCTALIA_DREAMER_QA_BUILD: '0' })).toBeUndefined();
    expect(middleware('.', 'HEAD')).toBeUndefined();
    const handler = middleware('.', 'deadbeef');
    expect(handler({ method: 'GET', url: '/__noctalia/qa-master?ref=HEAD' })).toBe('normal');
    expect(handler({ method: 'POST', url: '/__noctalia/qa-master' })).toBe('normal');
  });

  it('counts missing commits from the bundle stamp and never trusts a stale remote ref on failure', async () => {
    const root = mkdtempSync(join(tmpdir(), 'qa-master-'));
    const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', input: '' }).trim();
    try {
      git('init', '--bare', '--quiet', '--initial-branch=master');
      git('remote', 'add', 'origin', '.');
      const tree = git('mktree');
      const commit = (name, parent) => git('-c', 'user.name=QA', '-c', 'user.email=qa@example.test',
        'commit-tree', tree, '-m', name, ...(parent ? ['-p', parent] : []));
      const base = commit('base');
      const qa = commit('qa', base).slice(0, 8);
      git('update-ref', 'refs/heads/master', base);
      const compare = revision => request(middleware(root, revision));
      expect(await compare(base.slice(0, 8))).toEqual({ code: 200, body: { revision: base.slice(0, 8), ahead: 0, behind: 0 } });
      expect((await compare(qa)).body).toEqual({ revision: qa, ahead: 1, behind: 0 });

      const first = commit('first', base);
      git('update-ref', 'refs/heads/master', commit('second', first));
      expect((await compare(first.slice(0, 8))).body.behind).toBe(1);
      expect((await compare(qa)).body).toEqual({ revision: qa, ahead: 1, behind: 2 });
      git('remote', 'set-url', 'origin', './missing');
      expect(await compare(qa)).toEqual({ code: 503, body: null });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
