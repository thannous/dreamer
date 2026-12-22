'use strict';

const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync, mkdtempSync, writeFileSync, rmSync, utimesSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { buildJestArgs, cacheDirectory, resolveChangedSince, runJestChanged, updatesPackages } = require('./run-jest-changed');

// A change that updates no package.
const noUpdate = () => '';

describe('run-jest-changed', () => {
  it('keeps the explicit CI base and allows an explicit HEAD for a working-tree delta', () => {
    const git = jest.fn();
    expect(resolveChangedSince({ JEST_CHANGED_SINCE: ' base-sha ' }, git)).toBe('base-sha');
    expect(resolveChangedSince({ JEST_CHANGED_SINCE: 'HEAD' }, git)).toBe('HEAD');
    expect(git).not.toHaveBeenCalled();
  });

  it('selects committed changes since master, including both levels of a stacked branch', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'noctalia-jest-base-'));
    const git = args => execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim();
    try {
      git(['init', '-q', '-b', 'master']);
      git(['config', 'user.name', 'Fixture']);
      git(['config', 'user.email', 'fixture@noctalia.invalid']);
      git(['config', 'gc.auto', '0']);
      git(['config', 'maintenance.auto', 'false']);
      git(['commit', '--allow-empty', '-qm', 'base']);
      const base = git(['rev-parse', 'HEAD']);
      git(['update-ref', 'refs/remotes/origin/master', base]);
      git(['checkout', '-qb', 'parent']);
      writeFileSync(path.join(directory, 'parent.ts'), 'export const parent = 1;');
      git(['add', '.']);
      git(['commit', '-qm', 'parent']);
      git(['checkout', '-qb', 'child']);
      writeFileSync(path.join(directory, 'child.ts'), 'export const child = 1;');
      git(['add', '.']);
      git(['commit', '-qm', 'child']);
      expect(git(['status', '--porcelain'])).toBe('');
      expect(resolveChangedSince({}, git)).toBe(base);
      expect(resolveChangedSince({ JEST_CHANGED_SINCE: ' ' }, git)).toBe(base);
      expect(git(['diff', '--name-only', resolveChangedSince({}, git), 'HEAD']).split('\n')).toEqual(['child.ts', 'parent.ts']);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('starts at verify:pr\'s merge base in its isolated copy only', () => {
    const base = 'b'.repeat(40);
    const copy = { VERIFY_LOCAL_MERGE_BASE: base, VERIFY_LOCAL_TREE: 'tree' };
    const git = (tree) => jest.fn((args) => (args[0] === 'rev-parse' ? tree : `merge-base of ${args[2]}`));
    expect(resolveChangedSince(copy, git('tree'))).toBe(`merge-base of ${base}`);
    // A test's scratch repository, or a run by hand, keeps origin/master.
    expect(resolveChangedSince(copy, git('other tree'))).toBe('merge-base of origin/master');
    expect(resolveChangedSince({}, git('tree'))).toBe('merge-base of origin/master');
    expect(resolveChangedSince({ ...copy, JEST_CHANGED_SINCE: 'HEAD' }, git('tree'))).toBe('HEAD');
  });

  it('does not hide a missing master ref with a successful empty HEAD comparison', () => {
    expect(() => resolveChangedSince({}, () => { throw new Error('missing ref'); })).toThrow('missing ref');
  });

  it('keeps quiet execution and permits a legitimate empty related-test set', () => {
    expect(buildJestArgs(['--runInBand'], { JEST_CHANGED_SINCE: 'abc123' }, noUpdate)).toEqual([
      '--changedSince=abc123', '--passWithNoTests', '--silent', '--runInBand',
    ]);
  });

  it('runs every test when the change updates the installed packages', () => {
    const directory = mkdtempSync(path.join(tmpdir(), 'noctalia-jest-packages-'));
    const git = args => execFileSync('git', args, { cwd: directory, encoding: 'utf8' }).trim();
    const change = (file, content) => {
      mkdirSync(path.dirname(path.join(directory, file)), { recursive: true });
      writeFileSync(path.join(directory, file), content);
      git(['add', '.']);
      git(['commit', '-qm', file]);
      return git(['rev-parse', 'HEAD~1']);
    };
    try {
      git(['init', '-q', '-b', 'master']);
      git(['config', 'user.name', 'Fixture']);
      git(['config', 'user.email', 'fixture@noctalia.invalid']);
      git(['commit', '--allow-empty', '-qm', 'base']);
      for (const [file, all] of [
        ['app.ts', false], ['package.json', false], ['apps/site/package-lock.json', false],
        ['package-lock.json', true], ['patches/moti+0.30.0.patch', true],
      ]) {
        const base = change(file, 'changed');
        expect([file, updatesPackages(base, git)]).toEqual([file, all]);
        expect(buildJestArgs([], { JEST_CHANGED_SINCE: base }, git)).toEqual([
          ...(all ? [] : [`--changedSince=${base}`]), '--passWithNoTests', '--silent',
        ]);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('returns the Jest failure status', () => {
    const spawnSyncImpl = jest.fn(() => ({ status: 7 }));
    expect(runJestChanged({ env: { JEST_CHANGED_SINCE: 'base' }, execPath: '/node', jestBin: '/jest.js', spawnSyncImpl, gitImpl: noUpdate })).toBe(7);
  });

  it('keeps Jest\'s cache in the shared git directory for a verify:pr run only', () => {
    const common = mkdtempSync(path.join(tmpdir(), 'noctalia-jest-cache-'));
    const kept = path.join(common, 'verify-cache', 'jest');
    try {
      expect(cacheDirectory({ VERIFY_LOCAL_KIND: 'release', VERIFY_LOCAL_COMMON_DIR: common })).toBeNull();
      expect(cacheDirectory({})).toBeNull();
      expect(cacheDirectory({ VERIFY_LOCAL_KIND: 'pr', VERIFY_LOCAL_COMMON_DIR: common })).toBe(kept);
      writeFileSync(path.join(kept, 'transform'), 'cached');
      expect(cacheDirectory({ VERIFY_LOCAL_KIND: 'pr', VERIFY_LOCAL_COMMON_DIR: common })).toBe(kept);
      expect(existsSync(path.join(kept, 'transform'))).toBe(true);
      // A week-old cache starts over.
      const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
      utimesSync(path.join(kept, '.created'), old, old);
      expect(cacheDirectory({ VERIFY_LOCAL_KIND: 'pr', VERIFY_LOCAL_COMMON_DIR: common })).toBe(kept);
      expect(existsSync(path.join(kept, 'transform'))).toBe(false);
      const spawnSyncImpl = jest.fn(() => ({ status: 0 }));
      runJestChanged({ env: { JEST_CHANGED_SINCE: 'base', VERIFY_LOCAL_KIND: 'pr', VERIFY_LOCAL_COMMON_DIR: common }, execPath: '/node', jestBin: '/jest.js', spawnSyncImpl, gitImpl: noUpdate });
      expect(spawnSyncImpl.mock.calls[0][1]).toContain(`--cacheDirectory=${kept}`);
    } finally {
      rmSync(common, { recursive: true, force: true });
    }
  });

  it('fails when Jest terminates without an exit status', () => {
    expect(runJestChanged({ env: { JEST_CHANGED_SINCE: 'base' }, jestBin: '/jest.js', spawnSyncImpl: () => ({ status: null, signal: 'SIGTERM' }), gitImpl: noUpdate })).toBe(1);
  });
});
