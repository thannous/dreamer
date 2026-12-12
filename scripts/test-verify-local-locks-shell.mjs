// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// The proof lock and stale runs, the shell for config commands, and results bound to the pinned engine.
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';
import { pathToFileURL } from 'node:url';

import { ENGINE_FILE_SHA256, attemptName, closeUnended, checkReleaseProof, proofBlock, readProof, PROOF_LOCK_STALE_MS, PROOF_LOCK_WAIT_MS, readRunLog, posixShell, absolutePathEntry, repositoryDirs, createGit, probeShell, takeOverStale, lockIsStale, RUN_MAX_MS, openChecks, withProofLock, runLogName, status, verify } from './verify-local.mjs';

import { ENGINE, scratch, makeRepository } from './test-support/verify-fixture.mjs';

describe('verify:release and the deploy guard', () => {
  test('the proof lock waits, takes over a stale lock once, and a run that cannot get it fails without dropping its record', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    const commonDir = path.join(repo.work, '.git');
    const proofs = path.join(commonDir, 'verify-proofs');
    mkdirSync(proofs, { recursive: true });
    const lock = path.join(proofs, '.proof.lock');
    assert.ok(PROOF_LOCK_WAIT_MS > PROOF_LOCK_STALE_MS, 'a run waits longer than the stale age');
    // A live lock: no takeover; the run waits, then fails, and its result is in the run log.
    writeFileSync(lock, 'another run');
    assert.deepEqual(withProofLock(commonDir, () => 'x', { waitMs: 200 }), { locked: false });
    const run = await verify('pr', [], { ...repo.options, proofLock: { waitMs: 200 } });
    assert.equal(run.status, 1);
    assert.ok(repo.lines.some((line) => line.includes('the proof lock') && line.includes('counts as failed')), repo.lines.join('\n'));
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    assert.equal(readProof(commonDir, tree), null, 'no proof was written without the lock');
    assert.equal(readRunLog(commonDir, head).at(-1).proofLock, 'timeout');
    assert.equal(readRunLog(commonDir, head).at(-1).result, 'failed', 'checks that passed, but no lock: logged as not passed');
    // A stale lock is taken over.
    utimesSync(lock, new Date('2020-01-01'), new Date('2020-01-01'));
    assert.deepEqual(withProofLock(commonDir, () => 'x', { waitMs: 200 }), { locked: true, value: 'x' });
    assert.ok(!existsSync(lock));
    // Several waiters on one stale lock: never two holders at once.
    writeFileSync(lock, 'dead run');
    utimesSync(lock, new Date('2020-01-01'), new Date('2020-01-01'));
    const trace = path.join(repo.base, 'trace');
    const script = `import { withProofLock } from ${JSON.stringify(pathToFileURL(ENGINE).href)};
      import { appendFileSync } from 'node:fs';
      const pause = new Int32Array(new SharedArrayBuffer(4));
      const r = withProofLock(${JSON.stringify(commonDir)}, () => { appendFileSync(${JSON.stringify(trace)}, 'in\\n'); Atomics.wait(pause, 0, 0, 50); appendFileSync(${JSON.stringify(trace)}, 'out\\n'); });
      if (!r.locked) process.exit(3);`;
    const waiters = Array.from({ length: 4 }, () => new Promise((resolve) => {
      spawn(process.execPath, ['--input-type=module', '-e', script], { stdio: 'ignore' }).on('exit', resolve);
    }));
    assert.deepEqual(await Promise.all(waiters), [0, 0, 0, 0]);
    assert.equal(readFileSync(trace, 'utf8'), 'in\nout\n'.repeat(4), 'the holders never overlapped');

    // A waiter that judged a lock stale never removes the fresh lock that
    // replaced it (another waiter took it over and holds it).
    writeFileSync(lock, 'dead run');
    utimesSync(lock, new Date('2020-01-01'), new Date('2020-01-01'));
    takeOverStale(lock, PROOF_LOCK_STALE_MS, { onJudged: () => writeFileSync(lock, 'fresh holder') });
    assert.equal(readFileSync(lock, 'utf8'), 'fresh holder');
    assert.ok(!existsSync(`${lock}.takeover`));
    // A stale takeover guard is removed only if it is still the one judged
    // stale: one replaced meanwhile by a live waiter's guard is kept.
    const guard = `${lock}.takeover`;
    const dead = `${spawnSync(process.execPath, ['-e', '']).pid} ${os.hostname()} x`;
    writeFileSync(lock, dead);
    writeFileSync(guard, dead);
    takeOverStale(lock, PROOF_LOCK_STALE_MS, { onGuardJudged: () => writeFileSync(guard, `${process.pid} ${os.hostname()} fresh`) });
    assert.equal(readFileSync(guard, 'utf8'), `${process.pid} ${os.hostname()} fresh`);
    writeFileSync(guard, dead);
    takeOverStale(lock, PROOF_LOCK_STALE_MS);
    assert.ok(!existsSync(guard), 'a stale guard is removed');
    assert.deepEqual(readdirSync(proofs).filter((name) => name.includes('.stale.')), [], 'nothing left aside');
    rmSync(lock);

    // Three racers, each taking the lock five times, starting on a stale lock.
    writeFileSync(lock, 'dead run');
    utimesSync(lock, new Date('2020-01-01'), new Date('2020-01-01'));
    rmSync(trace, { force: true });
    const loop = script.replace('const r = withProofLock', 'for (let i = 0; i < 5; i += 1) { const r = withProofLock').replace('if (!r.locked) process.exit(3);', 'if (!r.locked) process.exit(3); }').replace('Atomics.wait(pause, 0, 0, 50)', 'Atomics.wait(pause, 0, 0, 5)');
    const racers = Array.from({ length: 3 }, () => new Promise((resolve) => {
      spawn(process.execPath, ['--input-type=module', '-e', loop], { stdio: 'ignore' }).on('exit', resolve);
    }));
    assert.deepEqual(await Promise.all(racers), [0, 0, 0]);
    assert.equal(readFileSync(trace, 'utf8'), 'in\nout\n'.repeat(15), 'the three racers never overlapped');
  });

  // Fixtures describe an install; the executable boundary is simulated on every OS.
  const selectShell = (env, platform, options = {}) => posixShell(env, platform, {
    ...options,
    run: (program, args, options) => {
      assert.deepEqual(args, ['--exec-path']);
      assert.ok(!Object.keys(options.env).some(name => /^GIT_/i.test(name)));
      return { status: 0, stdout: JSON.parse(readFileSync(program, 'utf8')).reported };
    },
  });

  test('the shell for config commands: /bin/sh, the sh of Git for Windows on Windows, never from the environment', () => {
    assert.equal(selectShell({ PATH: process.env.PATH }, 'linux'), '/bin/sh');
    assert.equal(selectShell({ PATH: process.env.PATH, VERIFY_LOCAL_SHELL: '/bin/true' }, 'linux'), '/bin/sh', 'VERIFY_LOCAL_SHELL is ignored');
    // A Git for Windows install: <root>/<gitDir>/git.exe, whose --exec-path is
    // <root>/mingw64/libexec/git-core unless GIT_EXEC_PATH says otherwise (as real git).
    const fakeGit = (name, shells, { gitDir = 'cmd', execPath = null } = {}) => {
      const root = mkdtempSync(path.join(scratch, `${name}-`));
      for (const shell of shells) {
        mkdirSync(path.dirname(path.join(root, shell)), { recursive: true });
        writeFileSync(path.join(root, shell), '');
      }
      const bin = path.join(root, gitDir);
      mkdirSync(bin, { recursive: true });
      mkdirSync(path.join(root, 'mingw64', 'libexec', 'git-core'), { recursive: true });
      const reported = execPath ?? path.join(root, 'mingw64', 'libexec', 'git-core');
      writeFileSync(path.join(bin, 'git.exe'), JSON.stringify({ reported }), { mode: 0o755 });
      return { root, env: { Path: `${bin};${path.join(scratch, 'elsewhere')}` } };
    };
    const both = fakeGit('both', ['bin/sh.exe', 'usr/bin/sh.exe']);
    assert.equal(selectShell(both.env, 'win32'), realpathSync(path.join(both.root, 'bin', 'sh.exe')));
    const usr = fakeGit('usr', ['usr/bin/sh.exe'], { gitDir: 'mingw64/bin' });
    assert.equal(selectShell(usr.env, 'win32'), realpathSync(path.join(usr.root, 'usr', 'bin', 'sh.exe')));
    // GIT_EXEC_PATH (and any GIT_* variable) of the caller is ignored.
    const evil = mkdtempSync(path.join(scratch, 'evil-'));
    mkdirSync(path.join(evil, 'mingw64', 'libexec', 'git-core'), { recursive: true });
    mkdirSync(path.join(evil, 'bin'));
    writeFileSync(path.join(evil, 'bin', 'sh.exe'), '');
    const saved = process.env.GIT_EXEC_PATH;
    process.env.GIT_EXEC_PATH = path.join(evil, 'mingw64', 'libexec', 'git-core');
    try {
      const ignored = fakeGit('ignored', ['bin/sh.exe']);
      assert.equal(selectShell({ ...ignored.env, GIT_EXEC_PATH: process.env.GIT_EXEC_PATH }, 'win32'), realpathSync(path.join(ignored.root, 'bin', 'sh.exe')));
    } finally {
      if (saved === undefined) delete process.env.GIT_EXEC_PATH;
      else process.env.GIT_EXEC_PATH = saved;
    }
    // An sh outside the root of the git.exe on PATH is refused.
    const outside = fakeGit('outside', [], { execPath: path.join(evil, 'mingw64', 'libexec', 'git-core') });
    assert.equal(selectShell(outside.env, 'win32'), null, 'exec path outside the git root');
    const odd = fakeGit('odd', ['bin/sh.exe'], { gitDir: 'tools' });
    assert.equal(selectShell(odd.env, 'win32'), null, 'git.exe outside the standard layout');
    // No sh: refused, with no fallback to a bare sh on PATH.
    const none = fakeGit('none', []);
    assert.equal(selectShell(none.env, 'win32'), null);
    assert.equal(selectShell({ Path: '' }, 'win32'), null, 'no git.exe on PATH');
  });

  test('Windows: only an absolute PATH entry counts, and a Git root inside the repository is refused', () => {
    for (const entry of ['C:\\Git\\cmd', 'c:/Git/cmd', '\\\\server\\share\\Git\\cmd']) assert.equal(absolutePathEntry(entry, 'win32'), true, entry);
    for (const entry of ['cmd', '.\\cmd', '..\\Git\\cmd', 'C:cmd', '\\Git\\cmd', '/Git/cmd']) assert.equal(absolutePathEntry(entry, 'win32'), false, entry);
    assert.equal(absolutePathEntry('cmd', 'linux'), false);
    // A complete fake Git for Windows layout at <root>.
    const layout = (root) => {
      mkdirSync(path.join(root, 'cmd'), { recursive: true });
      mkdirSync(path.join(root, 'bin'), { recursive: true });
      mkdirSync(path.join(root, 'mingw64', 'libexec', 'git-core'), { recursive: true });
      writeFileSync(path.join(root, 'bin', 'sh.exe'), '');
      writeFileSync(path.join(root, 'cmd', 'git.exe'), JSON.stringify({ reported: path.join(root, 'mingw64', 'libexec', 'git-core') }), { mode: 0o755 });
    };
    const repo = makeRepository();
    const git = createGit(repo.work, repo.env);
    const repoDirs = repositoryDirs(git, repo.work, path.join(repo.work, '.git'));
    assert.ok(repoDirs.includes(repo.work) && repoDirs.includes(path.join(repo.work, '.git')), repoDirs.join(','));
    layout(repo.work);
    const inGitDir = path.join(repo.work, '.git', 'fake-git');
    layout(inGitDir);
    // The layouts are complete: only the repository rule refuses them.
    assert.equal(selectShell({ Path: path.join(inGitDir, 'cmd') }, 'win32'), realpathSync(path.join(inGitDir, 'bin', 'sh.exe')));
    const cwd = process.cwd();
    process.chdir(repo.work);
    try {
      for (const entry of ['cmd', './cmd', path.join(repo.work, 'cmd'), path.join(inGitDir, 'cmd')]) {
        assert.equal(selectShell({ Path: entry }, 'win32', { repoDirs }), null, entry);
      }
      // Through a symlink, the realpath still lands in the repository.
      const link = path.join(scratch, `repo-link-${process.pid}`);
      symlinkSync(repo.work, link);
      assert.equal(selectShell({ Path: path.join(link, 'cmd') }, 'win32', { repoDirs }), null, 'symlink into the repository');
    } finally {
      process.chdir(cwd);
    }
    // Another worktree of the repository is refused too.
    const other = path.join(repo.base, 'other-worktree');
    git(['worktree', 'add', '--quiet', '--detach', other]);
    layout(other);
    const withWorktree = repositoryDirs(git, repo.work, path.join(repo.work, '.git'));
    assert.equal(selectShell({ Path: path.join(other, 'cmd') }, 'win32', { repoDirs: withWorktree }), null, 'another worktree');
    // A valid layout outside the repository is accepted.
    const outside = mkdtempSync(path.join(scratch, 'real-git-'));
    layout(outside);
    assert.equal(selectShell({ Path: `cmd;${path.join(outside, 'cmd')}` }, 'win32', { repoDirs: withWorktree }), realpathSync(path.join(outside, 'bin', 'sh.exe')));

    // A checkout folder named bin on PATH, with a committed git.exe and sh.exe:
    // the computed root is its parent, outside the repository, but the entry,
    // git.exe and sh.exe are inside it.
    const parent = path.join(repo.base, 'checkouts');
    const binCheckout = path.join(parent, 'bin');
    mkdirSync(parent);
    git(['worktree', 'add', '--quiet', '--detach', binCheckout]);
    mkdirSync(path.join(parent, 'mingw64', 'libexec', 'git-core'), { recursive: true });
    writeFileSync(path.join(binCheckout, 'sh.exe'), '');
    writeFileSync(path.join(binCheckout, 'git.exe'), JSON.stringify({ reported: path.join(parent, 'mingw64', 'libexec', 'git-core') }), { mode: 0o755 });
    const binDirs = repositoryDirs(git, repo.work, path.join(repo.work, '.git'));
    assert.equal(selectShell({ Path: binCheckout }, 'win32'), realpathSync(path.join(binCheckout, 'sh.exe')), 'the layout is complete: only the repository rule refuses it');
    assert.equal(selectShell({ Path: binCheckout }, 'win32', { repoDirs: binDirs }), null, 'a checkout named bin on PATH');
    // git.exe outside, but a symlinked sh.exe that points into the repository.
    const linked = mkdtempSync(path.join(scratch, 'linked-sh-'));
    layout(linked);
    rmSync(path.join(linked, 'bin', 'sh.exe'));
    symlinkSync(path.join(repo.work, 'bin', 'sh.exe'), path.join(linked, 'bin', 'sh.exe'));
    assert.equal(selectShell({ Path: path.join(linked, 'cmd') }, 'win32', { repoDirs: binDirs }), null, 'sh.exe resolves into the repository');
    // A git.exe symlinked into the repository, and an exec path that does not exist.
    const linkedGit = mkdtempSync(path.join(scratch, 'linked-git-'));
    layout(linkedGit);
    rmSync(path.join(linkedGit, 'cmd', 'git.exe'));
    symlinkSync(path.join(repo.work, 'cmd', 'git.exe'), path.join(linkedGit, 'cmd', 'git.exe'));
    assert.equal(selectShell({ Path: path.join(linkedGit, 'cmd') }, 'win32', { repoDirs: binDirs }), null, 'git.exe resolves into the repository');
    const noExec = mkdtempSync(path.join(scratch, 'no-exec-'));
    layout(noExec);
    rmSync(path.join(noExec, 'mingw64'), { recursive: true });
    assert.equal(selectShell({ Path: path.join(noExec, 'cmd') }, 'win32', { repoDirs: binDirs }), null, 'the exec path must exist');
    assert.equal(selectShell({ Path: path.join(outside, 'cmd') }, 'win32', { repoDirs: binDirs }), realpathSync(path.join(outside, 'bin', 'sh.exe')), 'a valid outside layout still passes');
  });

  test('the shell probe rejects a fixed answer, wrong arithmetic, a false success and a launch error', () => {
    const execute = (_program, [, script]) => {
      const [, token, a, b, c, code = '0'] = / ([0-9a-f]{16}) \$\(\((\d+)\*(\d+)\+(\d+)\)\)(?:; exit (\d+))?/.exec(script);
      return { status: Number(code), stdout: token + ' ' + (Number(a) * Number(b) + Number(c)) };
    };
    for (const platform of ['linux', 'darwin', 'win32']) {
      const shell = platform === 'win32' ? 'C:/Git/bin/sh.exe' : '/bin/sh';
      assert.equal(probeShell(shell, {}, execute).ok, true);
      for (const fake of [
        () => ({ status: 37, stdout: '0123456789abcdef 42' }),
        (p, a) => ({ ...execute(p, a), stdout: execute(p, a).stdout.split(' ')[0] }),
        (p, a) => ({ ...execute(p, a), status: 0 }),
        () => ({ error: new Error('ENOENT') }),
      ]) assert.equal(probeShell(shell, {}, fake).ok, false);
    }
    assert.equal(probeShell(null).ok, false);
  });

  test('a shell that fails its sanity probe runs no check and records no pass; the environment cannot pick the shell', async () => {
    const selected = posixShell();
    assert.equal(probeShell(selected).ok, true);
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const commonDir = path.join(repo.work, '.git');
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    repo.lines.length = 0;
    assert.equal((await verify('pr', ['--force'], { ...repo.options, shell: '' })).status, 1, 'no shell found');
    assert.ok(repo.lines.some((line) => line.includes('no sh.exe of Git for Windows')), repo.lines.join('\n'));
    for (const fake of ['/bin/true', '/bin/false']) {
      for (const kind of ['pr', 'release']) {
        repo.clearRuns();
        repo.lines.length = 0;
        const run = await verify(kind, ['--force'], { ...repo.options, shell: fake, shellProbeFn: () => ({ ok: false, detail: 'simulated invalid shell' }) });
        assert.equal(run.status, 1, `${fake} ${kind}`);
        assert.ok(repo.lines.some((line) => line.includes(`the shell ${fake} failed its sanity probe`)), repo.lines.join('\n'));
        assert.deepEqual(repo.runs(), [], 'no check ran');
      }
    }
    assert.equal(readProof(commonDir, tree), null, 'no proof');
    assert.deepEqual(readRunLog(commonDir, head), [], 'no run recorded');
    assert.deepEqual(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check), ['proof-present']);
    // VERIFY_LOCAL_SHELL in the environment is ignored: the checks really run in /bin/sh.
    repo.clearRuns();
    const env = { ...repo.env, VERIFY_LOCAL_SHELL: '/bin/true' };
    assert.equal((await verify('release', ['--force'], { ...repo.options, env })).status, 0);
    assert.ok(repo.runs().includes('lint') && repo.runs().includes(`build:${head}`), repo.runs().join(','));
    const shell = { path: selected, probe: 'random token, sum and exit code as asked' };
    assert.deepEqual(readProof(commonDir, tree).shell, shell);
    assert.deepEqual(readRunLog(commonDir, head).at(-1).shell, shell);
    // A failing release in /bin/sh still fails with that variable set.
    assert.equal((await verify('release', ['--force'], { ...repo.options, env: { ...env, FAIL_BUILD: '1' } })).status, 1);
    assert.deepEqual(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check), ['proof-latest-release', 'proof-open-check']);
  });

  test('a release that times out on the proof lock is logged as not passed and stops a deploy', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const guard = () => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check);
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
    const lock = path.join(repo.work, '.git', 'verify-proofs', '.proof.lock');
    writeFileSync(lock, 'another run');
    assert.equal((await verify('release', [], { ...repo.options, proofLock: { waitMs: 200 } })).status, 1);
    rmSync(lock);
    assert.deepEqual(guard(), ['proof-latest-release']);
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.deepEqual(guard(), []);
  });

  test('a lock or a run whose process still runs here is not stale until RUN_MAX_MS', async () => {
    const old = Date.now() - 120000;
    const host = os.hostname();
    assert.equal(lockIsStale(`${process.pid} ${host} x`, old, 1000), false, 'live holder, old lock');
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    assert.equal(lockIsStale(`${dead} ${host} x`, Date.now(), 1000), true, 'dead holder, fresh lock');
    assert.equal(lockIsStale(`${process.pid} other-host x`, old, 1000), true, 'another machine: by age');
    assert.equal(lockIsStale(`${process.pid} other-host x`, Date.now(), 1000), false);
    assert.equal(lockIsStale('unreadable', Date.now(), 1000), false);
    assert.equal(lockIsStale(`${process.pid} ${host} x`, Date.now() - RUN_MAX_MS - 1000, 1000), true, 'past RUN_MAX_MS a live pid is a recycled one');
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const commonDir = path.join(repo.work, '.git');
    const proofs = path.join(commonDir, 'verify-proofs');
    mkdirSync(proofs, { recursive: true });
    const lock = path.join(proofs, '.proof.lock');
    writeFileSync(lock, `${process.pid} ${host} live`);
    utimesSync(lock, new Date(old), new Date(old));
    assert.deepEqual(withProofLock(commonDir, () => 'x', { waitMs: 200, staleMs: 10 }), { locked: false }, 'a live holder past the stale age keeps it');
    rmSync(lock);

    // Release A starts and still runs while release B starts and passes; then A dies.
    const guard = () => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check);
    const a = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 60000)'], { stdio: 'ignore' });
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    appendFileSync(path.join(proofs, `${head}.runs.jsonl`), `${JSON.stringify({ kind: 'release', sha: head, tree, runId: 'a', result: 'started', startedAt: new Date().toISOString(), pid: a.pid, host, selected: ['lint', 'build'], checks: [] })}\n`);
    // A start older than RUN_MAX_MS whose pid is alive again is a recycled pid: it is over.
    appendFileSync(path.join(proofs, `${head}.runs.jsonl`), `${JSON.stringify({ kind: 'release', sha: head, tree, runId: 'old', result: 'started', startedAt: '2020-01-01T00:00:00.000Z', pid: a.pid, host, selected: ['lint'], checks: [] })}\n`);
    assert.equal((await verify('release', [], repo.options)).status, 0, 'B passes');
    assert.ok(readRunLog(commonDir, head).some((entry) => entry.runId === 'old' && entry.closedBy === 'a later run'), 'the recycled pid does not keep it open');
    assert.equal(readRunLog(commonDir, head).at(-1).runId, 'a', 'A, unended, counts as the newest run');
    assert.deepEqual(guard(), ['proof-latest-release', 'proof-open-check']);
    a.kill('SIGKILL');
    await new Promise((resolve) => a.on('exit', resolve));
    assert.deepEqual(guard(), ['proof-latest-release', 'proof-open-check'], 'A died after B: still refused');
    assert.equal((await verify('release', [], repo.options)).status, 0, 'C closes A and passes');
    assert.ok(readRunLog(commonDir, head).some((entry) => entry.runId === 'a' && entry.closedBy === 'a later run'));
    assert.deepEqual(guard(), []);
  });

  test('a dead run is closed once, under the proof lock, and never after a pass that followed its closure', async () => {
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const commonDir = path.join(repo.work, '.git');
    const proofs = path.join(commonDir, 'verify-proofs');
    mkdirSync(proofs, { recursive: true });
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    const dead = spawnSync(process.execPath, ['-e', '']).pid;
    appendFileSync(path.join(proofs, runLogName(head)), `${JSON.stringify({ kind: 'release', sha: head, tree, runId: 'dead', result: 'started', startedAt: new Date().toISOString(), pid: dead, host: os.hostname(), selected: ['lint'], checks: [] })}\n`);
    const closures = () => readFileSync(path.join(proofs, runLogName(head)), 'utf8').split('\n').filter((line) => line.includes('"closedBy"'));
    // Two verifiers that both saw it unended: the second, on its fresh read under the lock, finds it closed.
    closeUnended(commonDir, head, new Date().toISOString());
    closeUnended(commonDir, head, new Date().toISOString());
    assert.equal(closures().length, 1, 'closed once');
    // A release pass after the closure: a later close appends nothing, so the pass stays the latest release.
    assert.equal((await verify('release', [], repo.options)).status, 0);
    closeUnended(commonDir, head, new Date().toISOString());
    assert.equal(closures().length, 1);
    assert.equal(readRunLog(commonDir, head).at(-1).result, 'passed');
    assert.deepEqual(checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures, []);
    // Without the lock nothing is closed, and the dead run still counts as the newest.
    appendFileSync(path.join(proofs, runLogName(head)), `${JSON.stringify({ kind: 'release', sha: head, tree, runId: 'dead2', result: 'started', startedAt: new Date().toISOString(), pid: dead, host: os.hostname(), selected: ['lint'], checks: [] })}\n`);
    writeFileSync(path.join(proofs, '.proof.lock'), `${process.pid} ${os.hostname()} held`);
    closeUnended(commonDir, head, new Date().toISOString(), { waitMs: 100 });
    rmSync(path.join(proofs, '.proof.lock'));
    assert.equal(closures().length, 1);
    assert.equal(readRunLog(commonDir, head).at(-1).runId, 'dead2');
  });

  test('results are never reused across an engine change', async () => {
    assert.equal(ENGINE_FILE_SHA256, createHash('sha256').update(readFileSync(ENGINE)).digest('hex'), 'the hash of the running file');
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const head = repo.commit('feature', { 'src/b.js': '1\n' });
    const commonDir = path.join(repo.work, '.git');
    const tree = repo.git(['rev-parse', `${head}^{tree}`]);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const file = path.join(commonDir, 'verify-proofs', `${tree}.json`);
    assert.equal(JSON.parse(readFileSync(file, 'utf8')).engine, ENGINE_FILE_SHA256);
    assert.ok(readRunLog(commonDir, head).every((entry) => entry.engine === ENGINE_FILE_SHA256), 'every run log entry names the engine');
    // A squash (same tree) reuses everything from the same engine...
    const squash = (message) => repo.git(['commit-tree', tree, '-p', 'origin/main', '-m', message]);
    repo.clearRuns();
    assert.equal((await verify('pr', ['--rev', squash('same engine')], repo.options)).status, 0);
    assert.deepEqual(repo.runs(), [], 'same engine: reused');
    // ...and nothing from a proof another engine wrote.
    // Both commits now have proofs. Simulate an engine change for both.
    for (const saved of [file, path.join(commonDir, 'verify-proofs', attemptName(tree, 'pr', head))]) {
      writeFileSync(saved, JSON.stringify({ ...JSON.parse(readFileSync(saved, 'utf8')), engine: 'f'.repeat(64) }));
    }
    // Status and the proof block do not trust it either.
    const lines = [];
    assert.equal((await proofBlock(['--rev', head], { cwd: repo.work, env: repo.env, log: (line) => lines.push(line) })).status, 1);
    assert.match(lines.join('\n'), /no proof for tree/);
    assert.equal((await status(['--rev', head], { cwd: repo.work, env: repo.env, log: (line) => lines.push(line) })).proof, null);
    repo.clearRuns();
    const rerun = await verify('pr', ['--rev', squash('other engine')], repo.options);
    assert.equal(rerun.status, 0);
    assert.ok(repo.runs().includes('lint') && repo.runs().includes('test'), repo.runs().join(','));
    assert.ok(!rerun.proof.checks.some((check) => check.reused), 'another engine: rerun');
  });

  test('a weaker rerun of the same commit never replaces its passed run beside a release proof, and the proof block names what is open', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const released = repo.commit('migration', { 'db/1.sql': 'select 1;\n' });
    const withDb = { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } };
    assert.equal((await verify('release', [], withDb)).status, 0);
    const tree = repo.git(['rev-parse', `${released}^{tree}`]);
    const head = repo.git(['commit-tree', tree, '-p', released, '-m', 'same tree']);
    repo.git(['checkout', '--quiet', '-b', 'pr', head]);
    assert.equal((await verify('pr', [], withDb)).status, 0);
    const proofs = path.join(repo.work, '.git', 'verify-proofs');
    const block = async () => {
      repo.lines.length = 0;
      await proofBlock([], repo.options);
      return repo.lines.join('\n');
    };
    // Rerun without the database: incomplete. The passed run stays, and the
    // proof block shows what is open on this commit.
    assert.equal((await verify('pr', ['--force'], repo.options)).status, 2);
    assert.ok(repo.lines.some((line) => line.includes('the passed pr run of this commit is kept')), repo.lines.join('\n'));
    assert.equal(JSON.parse(readFileSync(path.join(proofs, attemptName(tree, 'pr', head)), 'utf8')).result, 'passed');
    let shown = await block();
    assert.match(shown, new RegExp(`^- Commit SHA: \`${head}\`$`, 'm'));
    assert.match(shown, /^- Result: not passed \(checks open on this commit\), pr proof/m);
    assert.match(shown, /^- Open on this commit: db \(pr unavailable at /m);
    repo.lines.length = 0;
    await status([], repo.options);
    assert.ok(repo.lines.some((line) => line.includes('open on this commit: db (pr unavailable at')), repo.lines.join('\n'));
    repo.lines.length = 0;
    await status(['--json'], repo.options);
    assert.deepEqual(JSON.parse(repo.lines.join('\n')).openChecks.map((item) => item.check), ['db']);
    // A rerun that really runs the database check closes it.
    assert.equal((await verify('pr', ['--force'], withDb)).status, 0);
    shown = await block();
    assert.match(shown, /^- Result: passed, pr proof/m);
    assert.doesNotMatch(shown, /Open on/);
    // A release run of the same commit that fails in a release-only check shows too.
    assert.equal((await verify('release', [], { ...withDb, env: { ...withDb.env, FAIL_BUILD: '1' } })).status, 1);
    shown = await block();
    assert.match(shown, /^- Result: not passed \(checks open on this commit\), pr proof/m);
    assert.match(shown, /^- Open on this commit: build \(release failed at /m);
    // A PR pass does not run that check, so it stays open; a release pass closes it.
    assert.equal((await verify('pr', ['--force'], withDb)).status, 0);
    assert.match(await block(), /^- Open on this commit: build \(release failed at /m);
    assert.equal((await verify('release', [], withDb)).status, 0);
    assert.doesNotMatch(await block(), /Open on/);
  });

  test('only a pass logged by the pinned engine closes a check; a failure of any engine opens one', async () => {
    const other = 'f'.repeat(64);
    const fail = (engine) => ({ kind: 'pr', result: 'failed', finishedAt: 't', engine, checks: [{ name: 'a', result: 'failed' }] });
    const pass = (engine) => ({ kind: 'pr', result: 'passed', finishedAt: 't', engine, checks: [{ name: 'a', result: 'passed' }] });
    assert.deepEqual(openChecks([fail(ENGINE_FILE_SHA256), pass(other)]).map((item) => item.check), ['a'], 'a foreign pass closes nothing');
    assert.deepEqual(openChecks([fail(ENGINE_FILE_SHA256), pass(undefined)]).map((item) => item.check), ['a'], 'nor one with no engine');
    assert.deepEqual(openChecks([pass(ENGINE_FILE_SHA256), fail(other)]).map((item) => item.check), ['a'], 'a foreign failure opens it');
    assert.deepEqual(openChecks([fail(other), pass(ENGINE_FILE_SHA256)]), [], 'a pinned pass closes it');
    assert.deepEqual(openChecks([fail(other), pass(other)], [], other), [], 'the engine given is the one that closes');

    // The #210 repro: release pass, PR fail, then a PR pass logged by another engine.
    const repo = makeRepository();
    repo.env.DB_AVAILABLE = '1';
    const head = repo.commit('site', { 'site/index.html': '<p>ok</p>\n' });
    repo.git(['push', '--quiet', 'origin', 'main']);
    const commonDir = path.join(repo.work, '.git');
    const guard = () => checkReleaseProof({ cwd: repo.work, env: repo.env, fetch: false }).failures.map((failure) => failure.check);
    assert.equal((await verify('release', [], repo.options)).status, 0);
    assert.equal((await verify('pr', ['--force'], { ...repo.options, env: { ...repo.env, FAIL_TEST: '1' } })).status, 1);
    assert.deepEqual(guard(), ['proof-open-check']);
    const names = readRunLog(commonDir, head).at(-1).checks.map((check) => check.name);
    appendFileSync(path.join(commonDir, 'verify-proofs', runLogName(head)), `${JSON.stringify({ kind: 'pr', sha: head, tree: repo.git(['rev-parse', `${head}^{tree}`]), runId: 'old', result: 'passed', finishedAt: 'x', engine: other, checks: names.map((name) => ({ name, result: 'passed' })) })}\n`);
    assert.deepEqual(guard(), ['proof-open-check'], 'the foreign pass does not close the failure');
    // It is not reused either: the next PR run reruns the open check.
    repo.clearRuns();
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.ok(repo.runs().includes('test'), repo.runs().join(','));
    assert.deepEqual(guard(), []);
  });
});
