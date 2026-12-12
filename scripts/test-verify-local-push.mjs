// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// What reaches GitHub or a push: verify:pr --post-status and the pre-push hook.
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, test } from 'node:test';

import { cleanGitEnv, prePush, readBlobs, readBlobSizes, runLogName, verify, githubSlug, commitStatusFor, statusRefusal, STATUS_DESCRIPTION_MAX, STATUS_NOT_POSTED } from './verify-local.mjs';

import { ENGINE, scratch, CONFIG, makeRepository } from './test-support/verify-fixture.mjs';

describe('verify:pr --post-status', () => {
  // gh is never run: a fake records each call and answers like gh would.
  // `calls` holds the status POSTs, `lookups` the "does github.com know the
  // commit" requests that come first.
  const ok = { status: 0, stdout: '', stderr: '' };
  const fakeGh = ({ post = ok, known = ok } = {}) => {
    const calls = [];
    const lookups = [];
    const execute = (program, args) => {
      if (args.includes('POST')) {
        calls.push({ program, args });
        return post;
      }
      lookups.push({ program, args });
      return known;
    };
    return { calls, lookups, execute };
  };
  const field = (call, name) => call.args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  const githubRepository = () => {
    const repo = makeRepository();
    repo.git(['config', 'remote.origin.url', 'https://github.com/acme/fixture.git']);
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    return repo;
  };
  const withLint = (command) => CONFIG.replace(`{ name: 'lint', command: 'echo lint >> "$RUN_LOG"', inputs: ['src/**'] }`,
    () => `{ name: 'lint', command: ${JSON.stringify(command)}, inputs: ['src/**'] }`);

  test('the owner/repo comes from a github.com URL only, credentials never kept', () => {
    assert.equal(githubSlug('https://github.com/thannous/dreamer.git'), 'thannous/dreamer');
    assert.equal(githubSlug('https://github.com/thannous/dreamer'), 'thannous/dreamer');
    assert.equal(githubSlug('git@github.com:thannous/dreamer.git'), 'thannous/dreamer');
    assert.equal(githubSlug('ssh://git@github.com/thannous/dreamer.git'), 'thannous/dreamer');
    assert.equal(githubSlug('https://x-access-token:abc@github.com/thannous/dreamer.git'), 'thannous/dreamer');
    for (const url of ['https://gitlab.com/a/b.git', 'https://github.com.evil.example/a/b', '/srv/origin.git', 'https://github.com/a/b/c', '', null]) {
      assert.equal(githubSlug(url), null, String(url));
    }
  });

  test('state mapping: success only for a pass; a failure or an incomplete run is a failure', () => {
    const sha = 'a'.repeat(40);
    const proof = { result: 'passed', checks: [
      { name: 'lint', result: 'passed', durationMs: 5 }, { name: 'test', result: 'passed', reused: true }, { name: 'db', result: 'skipped' },
    ] };
    assert.deepEqual(commitStatusFor('pr', { status: 0, proof }, sha), {
      state: 'success', context: 'verify-local/pr', description: 'verify:pr passed on aaaaaaaaaaaa: 1 ran, 1 reused, 1 out of scope',
    });
    // The run of this invocation wins over a kept earlier proof.
    const run = { result: 'passed', checks: [{ name: 'lint', result: 'passed', reused: true }, { name: 'test', result: 'passed', reused: true }] };
    assert.equal(commitStatusFor('pr', { status: 0, proof, run }, sha).description, 'verify:pr passed on aaaaaaaaaaaa: 0 ran, 2 reused, 0 out of scope');
    assert.equal(commitStatusFor('pr', { status: 0, proof, run: { ...run, result: 'failed' } }, sha).state, 'failure', 'a kept passed proof never makes a failed run a success');
    const failed = commitStatusFor('pr', { status: 1, proof: { checks: [{ name: 'lint', result: 'passed' }, { name: 'test', result: 'failed' }] } }, sha);
    assert.equal(failed.state, 'failure');
    assert.equal(failed.description, 'verify:pr failed on aaaaaaaaaaaa: test');
    const incomplete = commitStatusFor('pr', { status: 2, proof: { checks: [{ name: 'db', result: 'unavailable' }] } }, sha);
    assert.equal(incomplete.state, 'failure');
    assert.equal(incomplete.description, 'verify:pr incomplete on aaaaaaaaaaaa: could not run here: db');
    assert.equal(commitStatusFor('pr', { status: 1, proof: null }, sha).description, 'verify:pr failed on aaaaaaaaaaaa: no proof written');
    // Exit 0 alone is not enough: success needs a passed proof too.
    assert.equal(commitStatusFor('pr', { status: 0, proof: null }, sha).state, 'failure');
    assert.equal(commitStatusFor('pr', { status: 0, proof: { result: 'failed', checks: [{ name: 'lint', result: 'failed' }] } }, sha).state, 'failure');
    assert.equal(commitStatusFor('pr', { status: 0, proof: { result: 'incomplete', checks: [] } }, sha).state, 'failure');
    const long = commitStatusFor('pr', { status: 1, proof: { checks: Array.from({ length: 40 }, (_, i) => ({ name: `check-${i}`, result: 'failed' })) } }, sha);
    assert.equal(long.description.length, STATUS_DESCRIPTION_MAX);
    assert.ok(long.description.endsWith('...'));
  });

  test('the checkout must be at the verified commit and clean', () => {
    const sha = 'b'.repeat(40);
    assert.equal(statusRefusal({ head: sha, dirty: 0 }, sha), null);
    assert.match(statusRefusal({ head: 'c'.repeat(40), dirty: 0 }, sha), /not at the verified bbbbbbbbbbbb/);
    assert.match(statusRefusal({ head: sha, dirty: 2 }, sha), /has changes \(2 paths\)/);
    assert.match(statusRefusal({ head: sha, dirty: null }, sha), /git status failed/);
  });

  test('a pass of the clean HEAD posts success for that exact SHA, with only owner/repo and the SHA', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh();
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, 0, repo.lines.join('\n'));
    assert.equal(result.proof.sha, sha);
    assert.equal(gh.calls.length, 1);
    const [call] = gh.calls;
    assert.equal(call.program, 'gh');
    assert.deepEqual(call.args.slice(0, 6), ['api', '--hostname', 'github.com', '-X', 'POST', `repos/acme/fixture/statuses/${sha}`], 'github.com explicitly, whatever GH_HOST says');
    assert.deepEqual(gh.lookups.map((lookup) => lookup.args.slice(0, 4)), [['api', '--hostname', 'github.com', `repos/acme/fixture/commits/${sha}`]], 'the commit is looked up on github.com first');
    assert.equal(field(call, 'state'), 'success');
    assert.equal(field(call, 'context'), 'verify-local/pr');
    assert.match(field(call, 'description'), new RegExp(`^verify:pr passed on ${sha.slice(0, 12)}: `));
    assert.ok(!call.args.join(' ').includes(os.hostname()), 'no host name is sent');
    assert.ok(!call.args.join(' ').includes(repo.base), 'no local path is sent');
    assert.equal(result.commitStatus.state, 'success');
  });

  test('a fully reused rerun posts its own counts, not those of the kept proof', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const first = await verify('pr', [], repo.options);
    assert.equal(first.status, 0, repo.lines.join('\n'));
    repo.clearRuns();
    const gh = fakeGh();
    const rerun = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(rerun.status, 0, repo.lines.join('\n'));
    assert.deepEqual(repo.runs(), [], 'nothing ran again');
    assert.ok(repo.lines.some((line) => line.includes('the proof is unchanged')), 'the earlier proof is kept');
    assert.equal(rerun.proof.finishedAt, first.proof.finishedAt, 'proof is still the first run');
    assert.equal(field(gh.calls[0], 'state'), 'success');
    assert.equal(field(gh.calls[0], 'description'), `verify:pr passed on ${sha.slice(0, 12)}: 0 ran, 2 reused, 2 out of scope`);
    assert.ok(repo.lines.some((line) => line.includes('passed: 0 run, 2 reused, 2 out of scope.')), 'the same counts as the summary line');
  });

  test('a failed run posts failure and keeps its exit status', async () => {
    const repo = githubRepository();
    repo.commit('break', { 'src/a.js': 'nope\n' });
    const gh = fakeGh();
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, 1);
    assert.equal(field(gh.calls[0], 'state'), 'failure');
    assert.match(field(gh.calls[0], 'description'), /: test$/);
  });

  test('a dirty checkout or another commit than HEAD is refused before anything runs', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh();
    repo.write('scratch.txt', 'untracked\n');
    await assert.rejects(verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute }), /has changes \(1 path\); commit or stash first, nothing runs/);
    rmSync(path.join(repo.work, 'scratch.txt'));
    await assert.rejects(verify('pr', ['--post-status', '--rev', 'HEAD^'], { ...repo.options, postStatusExecute: gh.execute }), new RegExp(`at ${sha.slice(0, 12)}, not at the verified`));
    assert.deepEqual(repo.runs(), [], 'no check ran');
    assert.equal(gh.calls.length, 0);
    assert.equal(existsSync(path.join(repo.work, '.git', 'verify-proofs', runLogName(sha))), false, 'no run was logged');
  });

  test('a checkout that changes or moves during the run posts nothing, and a pass then exits 3', async () => {
    const repo = githubRepository();
    repo.commit('dirty during run', { 'verify-local.config.mjs': withLint('echo lint >> "$RUN_LOG" && touch "$VERIFY_LOCAL_ROOT/late.txt"') });
    const gh = fakeGh();
    const dirty = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(dirty.status, STATUS_NOT_POSTED, repo.lines.join('\n'));
    assert.equal(dirty.proof.result, 'passed', 'the proof itself stands');
    assert.ok(repo.lines.some((line) => /no commit status posted for [0-9a-f]{12}: the checkout has changes \(1 path\) at the end of the run/.test(line)), repo.lines.join('\n'));
    rmSync(path.join(repo.work, 'late.txt'));

    repo.commit('moves during run', { 'verify-local.config.mjs': withLint('echo lint >> "$RUN_LOG" && git -C "$VERIFY_LOCAL_ROOT" checkout --quiet main') });
    const moved = await verify('pr', ['--post-status', '--force'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(moved.status, STATUS_NOT_POSTED, repo.lines.join('\n'));
    assert.ok(repo.lines.some((line) => /not at the verified [0-9a-f]{12} at the end of the run/.test(line)), repo.lines.join('\n'));
    assert.equal(gh.calls.length, 0);
  });

  test('a gh failure posts nothing, exits 3 after a pass, and never prints what gh said', async () => {
    const repo = githubRepository();
    repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh({ post: { status: 1, stdout: '{"creator":{"login":"someone"}}', stderr: 'gh: Not Found (HTTP 404) secret-detail' } });
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, STATUS_NOT_POSTED);
    assert.equal(gh.calls.length, 1);
    const text = repo.lines.join('\n');
    assert.match(text, /no commit status posted for [0-9a-f]{12}: gh api exited 1 \(HTTP 404\)/);
    assert.ok(!text.includes('secret-detail') && !text.includes('someone'), 'gh output stays out of the log');
  });

  test('a killed check or a run that throws never posts success', async () => {
    const repo = githubRepository();
    repo.commit('killed', { 'verify-local.config.mjs': withLint('kill -KILL $$') });
    const gh = fakeGh();
    const killed = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(killed.status, 1);
    assert.equal(gh.calls.length, 1);
    assert.equal(field(gh.calls[0], 'state'), 'failure');
    assert.match(field(gh.calls[0], 'description'), /failed on [0-9a-f]{12}: lint$/);

    repo.commit('broken config', { 'verify-local.config.mjs': 'export default { checks: [ { name: 1 } ] };\n' });
    const thrown = fakeGh();
    await assert.rejects(verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: thrown.execute }));
    assert.equal(thrown.calls.length, 0, 'a run that throws posts nothing');
  });

  test('a commit github.com does not know yet posts nothing, and says to push then run again', async () => {
    const repo = githubRepository();
    const sha = repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh({ known: { status: 1, stdout: '', stderr: 'gh: No commit found for SHA (HTTP 422)' } });
    const result = await verify('pr', ['--post-status'], { ...repo.options, postStatusExecute: gh.execute });
    assert.equal(result.status, STATUS_NOT_POSTED);
    assert.equal(result.proof.result, 'passed', 'the proof itself stands');
    assert.equal(gh.lookups.length, 1);
    assert.equal(gh.calls.length, 0, 'no status POST');
    assert.ok(repo.lines.some((line) => line.includes(`no commit status posted for ${sha.slice(0, 12)}: github.com does not know the commit yet (gh api exited 1 (HTTP 422)); push it, then run again`)), repo.lines.join('\n'));
  });

  test('pr only, never with --plan, and only for a github.com origin; without the flag nothing is posted', async () => {
    const repo = githubRepository();
    repo.commit('feature', { 'src/b.js': 'export const b = 1;\n' });
    const gh = fakeGh();
    const options = { ...repo.options, postStatusExecute: gh.execute };
    await assert.rejects(verify('release', ['--post-status'], options), /applies to pr only/);
    await assert.rejects(verify('pr', ['--post-status', '--plan'], options), /--plan posts no status/);
    repo.git(['config', 'remote.origin.url', '/srv/origin.git']);
    await assert.rejects(verify('pr', ['--post-status'], options), /needs a github.com origin remote/);
    const plain = await verify('pr', [], options);
    assert.equal(plain.status, 0);
    assert.equal(plain.commitStatus, undefined);
    assert.equal(gh.calls.length, 0);
  });
});

describe('pre-push hook', () => {
  const ZERO = '0'.repeat(40);

  function hookRun(repo, stdin) {
    const output = [];
    return prePush('origin', stdin, { cwd: repo.work, env: repo.env, log: (line) => output.push(line), error: (line) => output.push(line) })
      .then((result) => ({ ...result, output: output.join('\n') }));
  }

  test('a branch deletion or commits the remote already has run nothing', async () => {
    const repo = makeRepository();
    const head = repo.git(['rev-parse', 'HEAD']);
    const deletion = await hookRun(repo, `(delete) ${ZERO} refs/heads/old ${head}\n`);
    assert.equal(deletion.status, 0);
    assert.match(deletion.output, /nothing new/);
    const known = await hookRun(repo, `refs/heads/copy ${head} refs/heads/copy ${ZERO}\n`);
    assert.equal(known.status, 0);
    assert.match(known.output, /nothing new/);
    const same = await hookRun(repo, `refs/heads/main ${head} refs/heads/main ${head}\n`);
    assert.equal(same.status, 0);
    assert.match(same.output, /nothing new/);
  });

  test('blocks forbidden files, secrets and oversized files, allows examples', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
    const sha = repo.commit('bad', {
      'apps/web/.env': 'TOKEN=1\n',
      'apps/web/.env.example': 'TOKEN=\n',
      'CLAUDE.local.md': 'local instructions\n',
      'apps/web/.claude/settings.local.json': '{}\n',
      'public/cert.pem': 'public certificate\n',
      'src/config.js': `const key = "${fake}";\n`,
      'assets/big.bin': Buffer.alloc(2 * 1024 * 1024, 1),
    });
    const result = await hookRun(repo, `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`);
    assert.equal(result.status, 1);
    assert.match(result.output, /apps\/web\/\.env: forbidden/);
    assert.match(result.output, /CLAUDE\.local\.md: forbidden/);
    assert.match(result.output, /apps\/web\/\.claude\/settings\.local\.json: forbidden/);
    assert.doesNotMatch(result.output, /\.env\.example/);
    assert.doesNotMatch(result.output, /cert\.pem/);
    assert.match(result.output, /src\/config\.js: looks like a AWS access key/);
    assert.match(result.output, /assets\/big\.bin: 2\.0 MB/);
  });

  test('blocks a secret, a forbidden file or an oversized file that a later pushed commit removes again', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
    repo.commit('leak', {
      'apps/web/.env': 'TOKEN=1\n',
      'src/config.js': `const key = "${fake}";\n`,
      'assets/big.bin': Buffer.alloc(2 * 1024 * 1024, 1),
    });
    repo.git(['rm', '--quiet', 'apps/web/.env', 'assets/big.bin']);
    const sha = repo.commit('clean up', { 'src/config.js': 'const key = process.env.KEY;\n' });
    // The pushed tip is clean, but the first commit travels with it.
    const result = await hookRun(repo, `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`);
    assert.equal(result.status, 1, result.output);
    assert.match(result.output, /apps\/web\/\.env: forbidden file .*\(in an earlier pushed commit/);
    assert.match(result.output, /src\/config\.js: looks like a AWS access key \(in an earlier pushed commit/);
    assert.match(result.output, /assets\/big\.bin: 2\.0 MB.*\(in an earlier pushed commit/);
  });

  test('the file checks fail closed when git cannot size the pushed versions', () => {
    assert.equal(readBlobSizes(path.join(scratch, 'no-such-repository'), cleanGitEnv(), ['b'.repeat(40)]), null);
    assert.equal(readBlobSizes('.', cleanGitEnv(), ['b'.repeat(40)], () => ({ status: 0, stdout: `${'b'.repeat(40)} missing\n` })), null);
  });

  test('a feature push requires a passed proof and no open check', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('feature', { 'src/b.js': '1\n' });
    const line = `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`;
    const before = await hookRun(repo, line);
    assert.equal(before.status, 1, before.output);
    assert.match(before.output, /no proof yet; run npm run verify:pr before pushing\./);
    await verify('pr', [], repo.options);
    const afterProof = await hookRun(repo, line);
    assert.equal(afterProof.status, 0, afterProof.output);
    assert.match(afterProof.output, /pr proof passed/);
    assert.doesNotMatch(afterProof.output, /open/);
    // A check of the same commit that is open shows on the hook line.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1', FAIL_BUILD: '1' } })).status, 1);
    const afterFailure = await hookRun(repo, line);
    assert.equal(afterFailure.status, 1, afterFailure.output);
    assert.match(afterFailure.output, /pr proof passed .*; open on this commit: build \(release failed at /);
  });

  test('a multi-ref push checks each new tip even when another ref passed', async () => {
    const repo = makeRepository();
    const first = repo.commit('first', { 'src/b.js': '1\n' });
    const second = repo.commit('second', { 'src/c.js': '1\n' });
    const refs = `HEAD ${second} refs/heads/feature ${ZERO}\nHEAD~ ${first} refs/heads/draft ${ZERO}\n`;
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const blocked = await hookRun(repo, refs);
    assert.equal(blocked.status, 1, blocked.output);
    assert.match(blocked.output, /goes to draft without a proof/);
    assert.equal((await verify('pr', ['--rev', first], repo.options)).status, 0);
    const passed = await hookRun(repo, refs);
    assert.equal(passed.status, 0, passed.output);
  });

  test('an incomplete proof blocks a draft until a full check passes', async () => {
    const repo = makeRepository();
    const sha = repo.commit('database', { 'db/change.sql': 'select 1;\n' });
    const refs = `HEAD ${sha} refs/heads/draft ${ZERO}\n`;
    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '' } })).status, 2);
    const blocked = await hookRun(repo, refs);
    assert.equal(blocked.status, 1, blocked.output);
    assert.match(blocked.output, /proof that is incomplete/);
    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1' } })).status, 0);
    assert.equal((await hookRun(repo, refs)).status, 0);
  });

  test('an amended commit with the same tree needs its own run and intact evidence', async () => {
    const repo = makeRepository();
    const first = repo.commit('first', { 'src/b.js': '1\n' });
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    repo.git(['commit', '--amend', '--quiet', '-m', 'amended']);
    const sha = repo.git(['rev-parse', 'HEAD']);
    const refs = `HEAD ${sha} refs/heads/feature ${ZERO}\n`;
    const blocked = await hookRun(repo, refs);
    assert.equal(blocked.status, 1, blocked.output);
    assert.equal((await verify('pr', [], repo.options)).status, 0);
    assert.equal((await hookRun(repo, refs)).status, 0);
    // Both tips were verified. The second verification must not evict the first.
    const both = await hookRun(repo, refs + `other ${first} refs/heads/other ${ZERO}\n`);
    assert.equal(both.status, 0, both.output);
    rmSync(path.join(repo.work, '.git', 'verify-proofs', runLogName(sha)));
    assert.equal((await hookRun(repo, refs)).status, 1);
  });

  test('a push to the main branch needs a passed proof and no open check', async () => {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    const sha = repo.commit('feature', { 'src/b.js': '1\n' });
    const toMain = `refs/heads/feature ${sha} refs/heads/main ${ZERO}\n`;

    const unproven = await hookRun(repo, toMain);
    assert.equal(unproven.status, 1, unproven.output);
    assert.match(unproven.output, /goes to main without a proof; run npm run verify:pr on it first/);

    assert.equal((await verify('pr', [], { ...repo.options, env: { ...repo.env, FAIL_TEST: '1' } })).status, 1);
    const failed = await hookRun(repo, toMain);
    assert.equal(failed.status, 1, failed.output);
    assert.match(failed.output, /goes to main with(out a proof| a proof that is failed| a check still open)/);

    assert.equal((await verify('pr', [], repo.options)).status, 0);
    const proven = await hookRun(repo, toMain);
    assert.equal(proven.status, 0, proven.output);

    // A later run that fails on this commit reopens it.
    assert.equal((await verify('release', [], { ...repo.options, env: { ...repo.env, DB_AVAILABLE: '1', FAIL_BUILD: '1' } })).status, 1);
    const reopened = await hookRun(repo, toMain);
    assert.equal(reopened.status, 1, reopened.output);
    assert.match(reopened.output, /goes to main with/);
  });

  test('the secret scan fails closed when git cannot read the blobs', () => {
    assert.equal(readBlobs(path.join(scratch, 'no-such-repository'), cleanGitEnv(), [{ file: 'a', object: 'b'.repeat(40) }]), null);
  });

  for (const mode of ['fail', 'short']) {
    test(`the hook blocks a push when cat-file ${mode === 'fail' ? 'fails' : 'answers short'}`, async () => {
      const repo = makeRepository();
      repo.git(['checkout', '--quiet', '-b', 'feature']);
      const fake = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
      const sha = repo.commit('key', { 'src/config.js': `${'// padding\n'.repeat(20)}const key = "${fake}";\n` });
      const output = [];
      const result = await prePush('origin', `refs/heads/feature ${sha} refs/heads/feature ${ZERO}\n`, {
        cwd: repo.work, env: repo.env,
        readObjects: (root, env, entries) => readBlobs(root, env, entries, () => ({
          status: mode === 'fail' ? 1 : 0,
          stdout: Buffer.from(entries[0].object + ' blob 900\nshort'),
        })), log: (line) => output.push(line), error: (line) => output.push(line),
      });
      assert.equal(result.status, 1, output.join('\n'));
      assert.match(output.join('\n'), /secret scan did not run/);
    });
  }

  test('a real git push runs the hook in under 10 seconds, or ten no-op hook pushes on a loaded machine', async () => {
    const repo = makeRepository();
    // Outside the work tree, so switching branches never touches the hook being swapped.
    const hooks = path.join(path.dirname(repo.work), 'hooks');
    mkdirSync(hooks, { recursive: true });
    const hook = path.join(hooks, 'pre-push');
    repo.git(['config', 'core.hooksPath', hooks]);
    // The same push with a hook that only starts Node measures what this machine needs right
    // now for a push and one Node process, so a loaded machine stretches the budget instead
    // of failing the test.
    const timedPush = async (branch) => {
      repo.git(['checkout', '--quiet', '-b', branch, 'main']);
      repo.commit(branch, { [`src/${branch}.js`]: '1\n' });
      assert.equal((await verify('pr', [], repo.options)).status, 0);
      const started = Date.now();
      const result = spawnSync('git', ['push', '--quiet', 'origin', branch], { cwd: repo.work, env: repo.env, encoding: 'utf8' });
      return { result, elapsed: Date.now() - started };
    };
    writeFileSync(hook, `#!/bin/sh\nexec "${process.execPath}" -e ""\n`, { mode: 0o755 });
    const baseline = await timedPush('baseline');
    assert.equal(baseline.result.status, 0, baseline.result.stderr);

    writeFileSync(hook, `#!/bin/sh\nexec "${process.execPath}" "${ENGINE}" hook "$@"\n`, { mode: 0o755 });
    const { result, elapsed } = await timedPush('feature');
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout + result.stderr, /fast checks passed/);
    // 10 s on an idle machine; on a loaded one, ten times what the no-op hook push took.
    const budget = Math.max(10_000, 10 * baseline.elapsed);
    assert.ok(elapsed < budget, `hook push took ${elapsed} ms (budget ${budget} ms; no-op hook push ${baseline.elapsed} ms)`);
  });
});
