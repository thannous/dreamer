import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { retireVerifiedCopies } from './retire-verified-copies.mjs';

// The archiver only retires a copy once lsof and ps show it unused. Windows has
// neither, so nothing can be retired there and there is no removal to test.
const options = { skip: process.platform === 'win32' && 'the archiver needs lsof and ps' };

function fixture(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'archive-check-')));
  const previous = process.env.TMPDIR;
  process.env.TMPDIR = root;
  t.after(() => {
    if (previous === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = previous;
    rmSync(root, { recursive: true, force: true });
  });
  const repo = join(root, 'repo');
  const folder = join(repo, 'outputs', 'run');
  const dir = join(root, 'verify-local', 'noctalia-0');
  const tmp = dir + '.tmp';
  const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
  mkdirSync(join(folder, 'app'), { recursive: true });
  mkdirSync(tmp, { recursive: true });
  git('init', '-q');
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'init', '--allow-empty');
  const sha = git('rev-parse', 'HEAD');
  git('worktree', 'add', '-q', '--detach', dir, sha);
  const identity = path => ({ device: statSync(path).dev, inode: statSync(path).ino });
  const record = { cwd: dir, sha, status: 0, copy: identity(dir), cache: identity(tmp) };
  const log = join(folder, 'app/measurement.log');
  const close = (state = 'completed', extra = []) => {
    writeFileSync(log, sha + '\nisolated copy kept at ' + dir + '.\n' + JSON.stringify({ name: 'app', status: record.status }));
    writeFileSync(join(folder, 'revisions.json'), JSON.stringify({ app: record }));
    writeFileSync(join(folder, '.storage-guard-run.json'), JSON.stringify({
      repository: 'noctalia', state, run_path: folder, directory_identity: identity(folder),
    }));
    writeFileSync(join(folder, 'SHA256SUMS'), ['revisions.json', 'app/measurement.log', ...extra].map(name =>
      createHash('sha256').update(readFileSync(join(folder, name))).digest('hex') + '  ' + name).join('\n'));
  };
  close();
  return { repo, root, folder, dir, tmp, log, record, close, git, retire: (busy = () => false) => retireVerifiedCopies(repo, folder, busy) };
}

test('retire only after archive verification, leave the evidence and allow retries', options, t => {
  const { dir, tmp, log, close, git, retire } = fixture(t);
  close('active');
  assert.throws(() => retire(), /not closed/);
  close();
  writeFileSync(log, 'truncated');
  assert.throws(() => retire(), /checksum/);
  assert.ok(existsSync(dir) && existsSync(tmp));
  close();
  retire();
  retire();
  assert.ok(existsSync(log) && !existsSync(dir) && !existsSync(tmp));
  assert.ok(!git('worktree', 'list').includes(dir));
});

test('refuse a reused slot, an active process, an owner, a lock and unrelated work', options, t => {
  const { dir, tmp, record, close, git, retire } = fixture(t);
  record.copy.inode++;
  close();
  assert.throws(() => retire(), /replaced/);
  record.copy.inode--;
  close();
  assert.throws(() => retire(() => true), /in use/);
  writeFileSync(dir + '.owner', 'testing');
  assert.throws(() => retire(), /active/);
  rmSync(dir + '.owner');
  git('worktree', 'lock', dir);
  assert.throws(() => retire(), /locked/);
  git('worktree', 'unlock', dir);
  writeFileSync(join(dir, 'unrelated'), 'keep');
  assert.throws(() => retire(), /unrelated/);
  assert.ok(existsSync(dir) && existsSync(tmp));
});

test('the archive callback hands off comparison data and automatically removes a completed copy', options, t => {
  const { root, repo, folder, dir, tmp, log } = fixture(t);
  const scripts = fileURLToPath(new URL('.', import.meta.url));
  // Keep the process inventory deterministic even on hosts without lsof.
  writeFileSync(join(root, 'lsof'), '#!/bin/sh\necho p1\necho n/fixture\n', { mode: 0o700 });
  const script = `
import json, sys
from pathlib import Path
sys.path.insert(0,sys.argv[1])
from verify_archive import archive_copy, finish_archive
folder = Path(sys.argv[2])
record = json.loads((folder/'revisions.json').read_text())['app']
assert archive_copy({}, Path(record['cwd']), record['sha'], record['status']) == record
def fail():
    raise RuntimeError('archive failed')
try:
    finish_archive(folder, ['app'], folder.parent, fail)
except RuntimeError:
    assert Path(record['cwd']).is_dir()
else:
    raise AssertionError('close failure ignored')
finish_archive(folder, ['app'], folder.parent, lambda: None)
`;
  execFileSync('python3', ['-B', '-c', script, scripts, folder], {
    cwd: repo, env: { ...process.env, PATH: root + ':' + process.env.PATH },
  });
  assert.equal(readFileSync(join(repo, 'outputs/app.location.txt'), 'utf8').trim(), join(folder, 'app'));
  assert.ok(existsSync(log) && !existsSync(dir) && !existsSync(tmp));
});
