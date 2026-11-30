// Tests of scripts/verify-local.mjs, the engine of the common delivery rule:
// verify:pr --base: a stacked PR verified ahead of time, and its perBase checks.
// Each repository keeps and pins its own copy. The engine tests are split by theme
// into scripts/test-verify-local-*.mjs so that `node --test` runs them side by side;
// each test builds its own scratch repository. Run: npm run test:verify-local

import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';

import { stackedName, prePush, proofBlock, readProof, readRunLog, openChecks, status, verify } from './verify-local.mjs';

import { CONFIG, makeRepository } from './test-support/verify-fixture.mjs';

// A stacked PR: child on parent on origin/main, with a perBase check that logs
// the base it got from the engine and the diff it computes from it, and fails
// when FAIL_AFFECTED is set. With `gate`, a specialised perBase check whose
// readiness probe logs the range it was handed.
const AFFECTED = `echo "affected $VERIFY_LOCAL_MERGE_BASE $(git diff --name-only "$VERIFY_LOCAL_MERGE_BASE" HEAD | tr '\n' ,)" >> "$RUN_LOG" && test -z "$FAIL_AFFECTED"`;
const GATE = `{ name: 'gate', command: 'echo gate >> "$RUN_LOG"', perBase: true, specialised: true, requires: { command: 'echo "probe $VERIFY_LOCAL_SHA $VERIFY_LOCAL_MERGE_BASE" >> "$RUN_LOG"', installHere: true } },\n`;

function stackedRepository({ parallel = false, gate = false } = {}) {
  const repo = makeRepository();
  const flags = parallel ? ', parallel: true' : '';
  repo.commit('perBase check', { 'verify-local.config.mjs': CONFIG.replace('  checks: [\n', () => `  stackedBase: true,\n  checks: [\n    { name: 'affected', command: ${JSON.stringify(AFFECTED)}, perBase: true${flags} },\n${gate ? `    ${GATE}` : ''}`) });
  repo.git(['push', '--quiet', 'origin', 'main']);
  repo.git(['checkout', '--quiet', '-b', 'parent']);
  const parent = repo.commit('parent', { 'src/p.js': 'export const p = 1;\n' });
  repo.git(['checkout', '--quiet', '-b', 'child']);
  const child = repo.commit('child', { 'src/h.js': 'export const h = 1;\n' });
  const tree = (rev) => repo.git(['rev-parse', `${rev}^{tree}`]);
  const main = () => repo.git(['rev-parse', 'origin/main']);
  /** Moves origin/main (on the remote, then fetched) to <sha>. */
  const publish = (sha) => {
    repo.git(['push', '--quiet', '--force', 'origin', `${sha}:refs/heads/main`]);
    repo.git(['fetch', '--quiet', 'origin']);
    return sha;
  };
  /** The parent squash-merged: a new commit with the parent's tree. */
  const squashParent = () => publish(repo.git(['commit-tree', tree(parent), '-p', main(), '-m', 'parent (squash)']));
  /** The child rebased onto <onto>: same tree as the child when <onto> has the parent's. */
  const rebased = (onto) => repo.git(['commit-tree', tree(child), '-p', onto, '-m', 'child (rebased)']);
  const proofs = path.join(repo.work, '.git', 'verify-proofs');
  return { repo, parent, child, tree, main, publish, squashParent, rebased, proofs };
}

describe('verify:pr --base (a stacked PR verified ahead of time)', () => {
  test('its perBase pass is reused once origin/main has the parent\'s tree, squash or merge commit', async () => {
    const s = stackedRepository();
    const ahead = await verify('pr', ['--base', s.parent, '--rev', s.child], s.repo.options);
    assert.equal(ahead.status, 0, s.repo.lines.join('\n'));
    assert.deepEqual(s.repo.runs(), [`affected ${s.parent} src/h.js,`, 'lint', 'test'], 'the diff is the child\'s change only');
    assert.equal(ahead.run.stacked, true);
    assert.equal(ahead.run.base.tree, s.tree(s.parent));
    // Squash-merge the parent, rebase the child: nothing runs, the proof is written.
    const m1 = s.squashParent();
    const head = s.rebased(m1);
    s.repo.clearRuns();
    const after = await verify('pr', ['--rev', head], s.repo.options);
    assert.equal(after.status, 0, s.repo.lines.join('\n'));
    assert.deepEqual(s.repo.runs(), [], 'every fingerprint passed already');
    assert.ok(s.repo.lines.some((line) => line.includes('passed: 0 run, 3 reused')), s.repo.lines.join('\n'));
    assert.equal(after.proof.sha, head);
    assert.equal(after.proof.stacked, undefined);
    assert.equal(after.proof.base.mergeBase, m1);
    assert.equal(readProof(path.dirname(s.proofs), s.tree(s.child)).sha, head, 'the tree\'s proof is the default run\'s');
    for (const check of after.proof.checks.filter((entry) => entry.result !== 'skipped')) {
      assert.deepEqual([check.name, check.reused, check.reusedFrom.sha], [check.name, true, s.child]);
    }
    // A merge commit instead (the child is not rebased): the merge base is the parent itself.
    const other = stackedRepository();
    assert.equal((await verify('pr', ['--base', other.parent, '--rev', other.child], other.repo.options)).status, 0);
    other.publish(other.repo.git(['commit-tree', other.tree(other.parent), '-p', other.main(), '-p', other.parent, '-m', 'merge parent']));
    other.repo.clearRuns();
    assert.equal((await verify('pr', ['--rev', other.child], other.repo.options)).status, 0);
    assert.deepEqual(other.repo.runs(), []);
  });

  test('its perBase pass is not reused while origin/main\'s merge base has another tree', async () => {
    const s = stackedRepository();
    assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], s.repo.options)).status, 0);
    // Before the parent merges, the default run's diff covers both PRs: it runs again.
    s.repo.clearRuns();
    const early = await verify('pr', ['--rev', s.child], s.repo.options);
    assert.equal(early.status, 0);
    assert.deepEqual(s.repo.runs(), [`affected ${s.main()} src/h.js,src/p.js,`], 'lint and test (tree inputs) are reused, the perBase check is not');
    // main takes an unrelated commit, then the parent: the base tree differs,
    // so the perBase check runs, although its diff is the same file.
    s.repo.git(['checkout', '--quiet', '-b', 'unrelated', s.main()]);
    s.publish(s.repo.commit('unrelated', { 'docs/u.md': 'u\n' }));
    s.repo.git(['checkout', '--quiet', s.parent, '--', 'src/p.js']);
    const m1 = s.publish(s.repo.commit('parent (squash)', {}));
    s.repo.git(['checkout', '--quiet', s.child, '--', 'src/h.js']);
    const head = s.repo.commit('child (rebased)', {});
    s.repo.clearRuns();
    const after = await verify('pr', ['--rev', head], s.repo.options);
    assert.equal(after.status, 0, s.repo.lines.join('\n'));
    assert.deepEqual(s.repo.runs(), [`affected ${m1} src/h.js,`, 'test']);
  });

  test('a --base run is never the commit\'s proof: status, the proof block and the hook ignore it', async () => {
    const s = stackedRepository();
    assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], s.repo.options)).status, 0);
    const tree = s.tree(s.child);
    assert.ok(existsSync(path.join(s.proofs, stackedName(tree, s.child))));
    assert.ok(!existsSync(path.join(s.proofs, `${tree}.json`)), 'no proof of the tree');
    assert.deepEqual(readdirSync(s.proofs).filter((name) => name.includes('attempt')), [], 'no attempt file either');
    const quiet = { ...s.repo.options, log: () => {} };
    assert.equal((await status(['--rev', s.child], quiet)).proof, null);
    assert.equal((await proofBlock(['--rev', s.child], quiet)).status, 1);
    const pushed = await prePush('origin', `refs/heads/child ${s.child} refs/heads/main ${'0'.repeat(40)}\n`, { ...quiet, error: () => {} });
    assert.equal(pushed.status, 1);
    assert.ok(pushed.problems.some((problem) => /goes to main without a proof/.test(problem)), pushed.problems.join('\n'));
    // It posts no status, names no evidence, and a release takes no base.
    await assert.rejects(verify('pr', ['--base', s.parent, '--post-status'], quiet), /never the commit's proof/);
    await assert.rejects(verify('pr', ['--base', s.parent, '--external', 'db=owner-machine: x'], quiet), /--external/);
    await assert.rejects(verify('release', ['--base', s.parent], quiet), /--base applies to pr only/);
    await assert.rejects(verify('pr', ['--base', 'no-such-ref'], quiet), /no such commit/);
    // A repository whose perBase checks still diff from origin/<main> has not opted in.
    const plain = makeRepository();
    await assert.rejects(verify('pr', ['--base', 'HEAD'], { ...plain.options, log: () => {} }), /--base needs stackedBase: true/);
  });

  test('the engine\'s merge base reaches the checks, serial or parallel, never the caller\'s', async () => {
    for (const parallel of [false, true]) {
      const s = stackedRepository({ parallel });
      const options = { ...s.repo.options, env: { ...s.repo.env, VERIFY_LOCAL_MERGE_BASE: 'f'.repeat(40) } };
      assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], options)).status, 0, s.repo.lines.join('\n'));
      assert.equal(s.repo.runs()[0], `affected ${s.parent} src/h.js,`, `parallel: ${parallel}`);
      s.repo.clearRuns();
      assert.equal((await verify('pr', ['--rev', s.child, '--force'], options)).status, 0);
      assert.equal(s.repo.runs()[0], `affected ${s.main()} src/h.js,src/p.js,`, `parallel: ${parallel}`);
    }
  });

  // Review finding: a narrower --base pass must not make an older proof usable again.
  test('a --base pass never closes a check a default run left open; a default pass does', async () => {
    const s = stackedRepository();
    const quiet = { ...s.repo.options, log: () => {} };
    const failing = { ...s.repo.options, env: { ...s.repo.env, FAIL_AFFECTED: '1' } };
    const pushToMain = () => prePush('origin', `refs/heads/child ${s.child} refs/heads/main ${'0'.repeat(40)}\n`, { ...quiet, error: () => {} });
    const openNames = () => openChecks(readRunLog(path.dirname(s.proofs), s.child)).map((item) => item.check);
    // The reviewer's sequence: a passed default proof, a failed default rerun, a passed --base run.
    assert.equal((await verify('pr', ['--rev', s.child], s.repo.options)).status, 0);
    assert.equal((await verify('pr', ['--rev', s.child, '--force'], failing)).status, 1);
    assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], s.repo.options)).status, 0);
    // (a) the check stays open: the old passed proof is not accepted again.
    assert.deepEqual(openNames(), ['affected']);
    assert.equal((await proofBlock(['--rev', s.child], quiet)).status, 1);
    const pushed = await pushToMain();
    assert.equal(pushed.status, 1);
    assert.ok(pushed.problems.some((problem) => /check still open \(affected/.test(problem)), pushed.problems.join('\n'));
    const lines = [];
    await status(['--rev', s.child], { ...quiet, log: (line) => lines.push(line) });
    assert.match(lines.join('\n'), /open on this commit: affected/);
    // (d) main gets the parent's tree (merge commit, same child): the --base
    // pass has the default run's fingerprint, but an open check is never reused.
    s.publish(s.repo.git(['commit-tree', s.tree(s.parent), '-p', s.main(), '-p', s.parent, '-m', 'merge parent']));
    s.repo.clearRuns();
    assert.equal((await verify('pr', ['--rev', s.child], s.repo.options)).status, 0);
    assert.deepEqual(s.repo.runs(), [`affected ${s.parent} src/h.js,`], 'the open check reruns; the others are reused');
    // A default pass closes it.
    assert.deepEqual(openNames(), []);
    assert.equal((await proofBlock(['--rev', s.child], quiet)).status, 0);
    assert.equal((await pushToMain()).status, 0);
  });

  test('a --base failure opens the check: a later --base pass leaves it open, a default pass closes it', async () => {
    const s = stackedRepository();
    const failing = { ...s.repo.options, env: { ...s.repo.env, FAIL_AFFECTED: '1' } };
    const openNames = () => openChecks(readRunLog(path.dirname(s.proofs), s.child)).map((item) => item.check);
    assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], failing)).status, 1);
    assert.deepEqual(openNames(), ['affected'], 'a stacked failure opens it');
    // (c) a --base pass on the same base runs it again but does not close it.
    s.repo.clearRuns();
    assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], s.repo.options)).status, 0);
    assert.equal(s.repo.runs()[0], `affected ${s.parent} src/h.js,`, 'open: not reused, run');
    assert.deepEqual(openNames(), ['affected']);
    // (b) a default pass closes it.
    assert.equal((await verify('pr', ['--rev', s.child], s.repo.options)).status, 0);
    assert.deepEqual(openNames(), []);
  });

  // Review finding: the readiness probe judges the same range as the check.
  test('a requires probe gets the verified commit and the merge base, whatever the checkout\'s HEAD', async () => {
    const s = stackedRepository({ gate: true });
    // The main checkout sits elsewhere, and the caller's variables are not passed on.
    s.repo.git(['checkout', '--quiet', 'main']);
    const options = { ...s.repo.options, env: { ...s.repo.env, VERIFY_LOCAL_SHA: 'f'.repeat(40), VERIFY_LOCAL_MERGE_BASE: 'e'.repeat(40) } };
    assert.equal((await verify('pr', ['--base', s.parent, '--rev', s.child], options)).status, 0, s.repo.lines.join('\n'));
    assert.ok(s.repo.runs().includes(`probe ${s.child} ${s.parent}`), s.repo.runs().join('\n'));
    s.repo.clearRuns();
    assert.equal((await verify('pr', ['--rev', s.child, '--force'], options)).status, 0);
    assert.ok(s.repo.runs().includes(`probe ${s.child} ${s.main()}`), s.repo.runs().join('\n'));
  });

  test('without --base, a default run reuses a perBase pass across merge bases with the same tree', async () => {
    const s = stackedRepository();
    assert.equal((await verify('pr', ['--rev', s.child], s.repo.options)).status, 0);
    // origin/main moves to another commit with the same tree; the child is rebased onto it.
    const same = s.publish(s.repo.git(['commit-tree', s.tree(s.main()), '-p', s.main(), '-m', 'empty']));
    s.repo.clearRuns();
    const again = await verify('pr', ['--rev', s.rebased(same)], s.repo.options);
    assert.equal(again.status, 0);
    assert.deepEqual(s.repo.runs(), [], 'same base tree, same head tree: reused');
    assert.equal(again.proof.base.mergeBase, same);
  });
});
