// Tests of scripts/verify-pr.mjs and scripts/lib/push-guard.mjs, in scratch
// repositories. The hook itself is tested by scripts/pre-push-hook.test.js.
// Run by ci-contracts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';

import { blobSizes, blobTexts, guardCommit, refusedFile, secretIn } from './lib/push-guard.mjs';
import { main, planChecks } from './verify-pr.mjs';

const ZERO = '0'.repeat(40);
const KEY = ['AKIA', 'ABCDEFGHIJKLMNOP'].join('');
const scratch = mkdtempSync(path.join(tmpdir(), 'verify-pr-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

function repository() {
  const base = mkdtempSync(path.join(scratch, 'repo-'));
  const root = path.join(base, 'work');
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));
  Object.assign(env, { GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(base, 'none') });
  const git = (...args) => {
    const result = spawnSync('git', ['-c', 'maintenance.auto=false', '-c', 'gc.auto=0', '-c', 'user.name=Test', '-c', 'user.email=test@noctalia.invalid', ...args], { cwd: root, env, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (files) => Object.entries(files).forEach(([file, content]) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), content);
  });
  const commit = (files) => { write(files); git('add', '-A', '--force'); git('commit', '--quiet', '-m', 'change'); return git('rev-parse', 'HEAD'); };
  mkdirSync(root);
  git('init', '--quiet', '--initial-branch=master');
  commit({ 'app/a.ts': '1\n' });
  git('update-ref', 'refs/remotes/origin/master', 'HEAD');
  git('checkout', '--quiet', '-b', 'feature');

  const node = (script) => () => [{ name: 'fake check', args: ['-e', script], again: 'npm run fake', needs: '' }];
  async function run(args, { refs = '', plan = () => [], deadline } = {}) {
    const said = [];
    const say = (line) => said.push(line);
    const status = await main(args, { cwd: root, env, stdin: () => refs, log: say, error: say, plan, deadline });
    return { status, output: said.join('\n') };
  }
  const push = (sha, options = {}) => run(['hook', 'origin'], { refs: `refs/heads/feature ${sha} ${options.target ?? 'refs/heads/feature'} ${ZERO}\n`, ...options });
  return { root, git, write, commit, node, run, push, install: () => mkdirSync(path.join(root, 'node_modules')) };
}

const names = (files) => planChecks(files, () => true).map(({ name }) => name);

describe('the checks a change calls for', () => {
  test('a document needs neither types nor lint', () => {
    assert.deepEqual(names(['doc_web_interne/docs/validation.md']), ['tracked files', 'named paths']);
  });

  test('code gets types, lint of the changed files and boundaries', () => {
    const checks = planChecks(['apps/dreamer/features/a.tsx', 'README.md', 'scripts/b.mjs'], () => true);
    assert.deepEqual(checks.map(({ name }) => name), ['tracked files', 'named paths', 'types', 'types of the tests', 'brand colours', 'lint', 'app boundaries']);
    assert.equal(checks.find(({ name }) => name === 'lint').input, 'apps/dreamer/features/a.tsx\nscripts/b.mjs');
  });

  test('a translation is compiled, a stylesheet only has its colours checked', () => {
    assert.ok(names(['shared/i18n/fr.json']).includes('types'));
    assert.deepEqual(names(['global.css']), ['tracked files', 'named paths', 'brand colours']);
    // Meditation keeps its own stylesheet and tokens.
    assert.deepEqual(planChecks(['apps/meditation/global.css']).at(-1).args.slice(1), ['--all']);
  });

  test('Meditation is read when it or shared code changes, and only its present files are linted', () => {
    const meditation = (files, exists) => planChecks(files, exists).filter(({ name }) => name.startsWith('Meditation'));
    assert.deepEqual(meditation(['apps/dreamer/a.ts'], () => true), []);
    assert.deepEqual(meditation(['shared/a.ts'], () => true).map(({ name }) => name), ['Meditation types', 'Meditation boundaries']);
    const lint = meditation(['apps/meditation/app/a.tsx', 'apps/meditation/lib/gone.ts', 'apps/meditation/jest.config.js'], (file) => !file.includes('gone')).at(-1);
    assert.deepEqual([lint.name, lint.cwd, lint.args.slice(2)], ['Meditation lint', 'apps/meditation/', ['app/a.tsx']]);
    const many = Array.from({ length: 2000 }, (_, index) => `apps/meditation/components/file-${index}.tsx`);
    assert.ok(meditation(many, () => true).at(-1).args.join(' ').length < 1000);
  });

  test('no test runner is ever planned', () => {
    const every = planChecks(['app/a.tsx', 'app/a.test.tsx', 'shared/b.ts', 'apps/meditation/tests/c.test.ts', 'tools/e2e/d.mjs', 'supabase/functions/e.ts', 'package.json', 'global.css'], () => true);
    for (const { name, args } of every) assert.doesNotMatch(args.join(' '), /jest|vitest|--test\b|deno|e2e\/run/, name);
  });
});

describe('npm run verify:pr', () => {
  test('reads committed, uncommitted and new files, and says what passed', async () => {
    const repo = repository(); repo.install();
    repo.commit({ 'app/b.ts': '1\n' });
    repo.write({ 'app/a.ts': '2\n', 'app/new file.ts': '1\n' });
    let seen;
    const result = await repo.run([], { plan: (files) => { seen = files; return repo.node('')(); } });
    assert.deepEqual(seen.filter((file) => file.startsWith('app/')), ['app/a.ts', 'app/b.ts', 'app/new file.ts']);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /passed in .* s: secrets, fake check\. The tests run in GitHub Actions/);
  });

  test('shows the end of a failure and the command that reruns it', async () => {
    const repo = repository(); repo.install(); repo.write({ 'app/a.ts': '2\n' });
    const result = await repo.run([], { plan: repo.node("console.log('first'); console.error('app/a.ts(1,1): error'); process.exit(2)") });
    assert.equal(result.status, 1);
    assert.match(result.output, /fake check failed\. Run it alone: npm run fake\n[\s\S]*app\/a\.ts\(1,1\): error/);
  });

  test('stops at the deadline, says so, and leaves the check to GitHub Actions', async () => {
    const repo = repository(); repo.install(); repo.write({ 'app/a.ts': '2\n' });
    const began = Date.now();
    const result = await repo.run([], { plan: repo.node('setTimeout(() => {}, 60_000)'), deadline: 500 });
    assert.ok(Date.now() - began < 20_000);
    assert.equal(result.status, 0, result.output);
    assert.match(result.output, /not run: fake check: stopped, too long for this check; GitHub Actions runs them/);
    assert.doesNotMatch(result.output, /passed in .*fake check/);
  });

  test('never calls a checkout without dependencies verified', async () => {
    const repo = repository(); repo.write({ 'app/a.ts': '2\n' });
    const result = await repo.run([], { plan: repo.node('') });
    assert.equal(result.status, 1);
    assert.match(result.output, /not run: fake check: dependencies are not installed \(npm ci\)/);
  });

  test('finds a secret before it is committed', async () => {
    const repo = repository(); repo.write({ 'app/a.ts': `const key = '${KEY}';\n` });
    const result = await repo.run([]);
    assert.equal(result.status, 1);
    assert.match(result.output, /app\/a\.ts: looks like it holds a secret \(AWS access key\)/);
    assert.ok(!result.output.includes(KEY));
  });

  test('needs a master to compare with, and takes no option of the former command', async () => {
    const repo = repository();
    assert.match((await repo.run([])).output, /no change since origin\/master/);
    assert.equal((await repo.run(['--plan'])).status, 2);
    repo.git('update-ref', '-d', 'refs/remotes/origin/master');
    const result = await repo.run([]);
    assert.equal(result.status, 2);
    assert.match(result.output, /git fetch origin master/);
  });
});

describe('a push', () => {
  test('runs nothing for a deletion or commits the remote has', async () => {
    const repo = repository();
    const head = repo.git('rev-parse', 'HEAD');
    for (const refs of [`(delete) ${ZERO} refs/heads/old ${head}\n`, `refs/heads/copy ${head} refs/heads/copy ${ZERO}\n`, `refs/heads/a ${head} refs/heads/a ${head}\n`]) {
      const result = await repo.run(['hook', 'origin'], { refs });
      assert.equal(result.status, 0);
      assert.match(result.output, /nothing new to send/);
    }
  });

  test('is refused straight to master, and when a check fails', async () => {
    const repo = repository(); repo.install(); repo.git('config', 'core.excludesFile', path.join(repo.root, '.git', 'ignored'));
    writeFileSync(path.join(repo.root, '.git', 'ignored'), 'node_modules\n');
    const sha = repo.commit({ 'app/b.ts': '1\n' });
    assert.match((await repo.push(sha, { target: 'refs/heads/master' })).output, /goes straight to master: push a branch[\s\S]*push refused/);
    assert.equal((await repo.push(sha, { plan: repo.node('process.exit(1)') })).status, 1);
    assert.equal((await repo.push(sha, { plan: repo.node('') })).status, 0);
    // Uncommitted work may explain the failure: it is shown, the push goes.
    repo.write({ 'app/a.ts': 'unfinished\n' });
    const dirty = await repo.push(sha, { plan: repo.node('process.exit(1)') });
    assert.equal(dirty.status, 0, dirty.output);
    assert.match(dirty.output, /fake check failed[\s\S]*pushed all the same/);
  });

  test('goes out without dependencies, or from another checkout, with the secrets checked', async () => {
    const repo = repository();
    const sha = repo.commit({ 'app/b.ts': '1\n' });
    const bare = await repo.push(sha, { plan: repo.node('process.exit(1)') });
    assert.equal(bare.status, 0, bare.output);
    assert.match(bare.output, /not run: fake check: dependencies are not installed/);
    repo.git('checkout', '--quiet', 'master');
    assert.match((await repo.push(sha, { plan: () => assert.fail('the checkout is not what is pushed') })).output, /passed in .* s: secrets\./);
  });

  test('is refused for a private file, a secret or a large file, even one a later commit removes', async () => {
    const repo = repository();
    repo.commit({ 'apps/web/.env': 'TOKEN=1\n', 'apps/web/.env.example': 'TOKEN=\n', 'CLAUDE.local.md': 'x\n', 'app/leak.ts': `'${KEY}'\n`, 'assets/big.bin': Buffer.alloc(11 * 1024 * 1024, 1) });
    const kept = await repo.push(repo.git('rev-parse', 'HEAD'));
    assert.equal(kept.status, 1);
    for (const line of [/apps\/web\/\.env: forbidden file/, /CLAUDE\.local\.md: forbidden file/, /app\/leak\.ts: looks like it holds a secret/, /assets\/big\.bin: 11\.0 MB/]) assert.match(kept.output, line);
    assert.doesNotMatch(kept.output, /example|earlier pushed commit/);

    repo.git('rm', '--quiet', 'apps/web/.env', 'CLAUDE.local.md', 'app/leak.ts', 'assets/big.bin');
    const removed = await repo.push(repo.commit({}));
    assert.equal(removed.status, 1);
    assert.equal(removed.output.match(/in an earlier pushed commit/g).length, 4);
  });

  test('is refused when git cannot give the pushed files', () => {
    const repo = repository();
    const sha = repo.commit({ 'app/b.ts': '1\n' });
    const object = repo.git('rev-parse', 'HEAD:app/b.ts');
    const guard = (run) => guardCommit({ root: repo.root, git: (args) => repo.git(...args), sha, remote: 'origin', run });
    assert.match(guard(() => ({ status: 1, stdout: Buffer.alloc(0) }))[0], /could not size/);
    assert.match(guard((_, args) => ({ status: 0, stdout: Buffer.from(args[1] === '--batch-check' ? `${object} blob 2\n` : `${object} blob 900\nshort`) }))[0], /secret scan did not run/);
    assert.equal(blobSizes(repo.root, ['b'.repeat(40)]), null);
    assert.equal(blobTexts(repo.root, ['b'.repeat(40)]), null);
  });
});

test('the names and contents that never leave the machine', () => {
  for (const file of ['.env', 'a/.env.local', 'AuthKey_1.p8', 'a/id_rsa', 'service-account-prod.json', '.claude/settings.local.json', 'a/.env.mock']) assert.ok(refusedFile(file, 1), file);
  for (const file of ['.env.mock', 'supabase/functions/.env.example', '.env.ios-sandbox.example', 'app/environment.ts', 'docs/a.pem.md']) assert.equal(refusedFile(file, 1), null, file);
  assert.equal(secretIn(['-----BEGIN', 'PRIVATE KEY-----'].join(' ')), 'private key');
  assert.equal(secretIn('sk-short, AKIA, ghp_x'), null);
  assert.equal(secretIn(`\0${KEY}`), null);
});
