import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parse } from 'yaml';
import { benchmark } from '../../tools/e2e/benchmark-setup.mjs';

const config = parse(readFileSync(new URL('../config.yml', import.meta.url), 'utf8'));
const localFiles = [
  'compat/vercel-execa/package.json', 'compat/vercel-execa/index.cjs',
  'compat/vercel-xdg/package.json', 'compat/vercel-xdg/index.cjs',
];
const PARAMETER = '<< pipeline.parameters.run_e2e_benchmark >>';
const EVENT = '<< pipeline.event.name >>';
const TYPE = '<< pipeline.trigger.type >>';
function evaluate(condition, values) {
  if (typeof condition === 'boolean') return condition;
  if (typeof condition === 'string') {
    assert.ok(Object.hasOwn(values, condition), `unknown pipeline value: ${condition}`);
    return values[condition];
  }
  if (condition.and) return condition.and.every(item => evaluate(item, values));
  if (condition.or) return condition.or.some(item => evaluate(item, values));
  if (condition.equal) return condition.equal.map(item => values[item] ?? item).reduce((a, b) => a === b);
  throw new Error(`unknown condition: ${JSON.stringify(condition)}`);
}

test('only an explicitly opted-in manual/API benchmark runs, for every trigger combination', () => {
  assert.deepEqual(config.parameters, { run_e2e_benchmark: { type: 'boolean', default: false } });
  assert.deepEqual(Object.keys(config.workflows), ['e2e-chromium-benchmark']);
  const gate = config.workflows['e2e-chromium-benchmark'].when;
  // Include obsolete trigger_source to prove that it cannot open the gate.
  for (const event of ['api', 'push', 'pull_request', 'schedule', 'custom_webhook', ''])
    for (const type of ['api', 'github_oauth', 'github_app', 'schedule', 'webhook', ''])
      for (const source of ['api', 'webhook', 'scheduled_pipeline', 'explicit', ''])
        for (const requested of [false, true]) {
          const actual = evaluate(gate, { [PARAMETER]: requested, [EVENT]: event, [TYPE]: type, '<< pipeline.trigger_source >>': source });
          assert.equal(actual, requested && (event === 'api' || type === 'api'), JSON.stringify({ event, type, source, requested }));
        }
});

test('the active pipeline has one setup benchmark and uploads only reports, with no validation or continuation', t => {
  assert.deepEqual(Object.keys(config), ['version', 'parameters', 'jobs', 'workflows']);
  assert.deepEqual(Object.keys(config.jobs), ['e2e-chromium-benchmark']);
  assert.deepEqual(config.workflows['e2e-chromium-benchmark'].jobs, ['e2e-chromium-benchmark']);
  const job = config.jobs['e2e-chromium-benchmark'];
  // The benchmark measures the Node every local check runs under.
  const node = readFileSync(new URL('../../.nvmrc', import.meta.url), 'utf8').trim();
  assert.deepEqual(job.docker, [{ image: `cimg/node:${node}` }]);
  assert.equal(job.parallelism, undefined);
  assert.deepEqual(job.steps.map(step => typeof step === 'string' ? step : Object.keys(step)[0]), ['run', 'run', 'store_artifacts']);
  // The one command is the npm script that runs the benchmark module, nothing else.
  const scripts = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).scripts;
  const [, script] = job.steps[1].run.command.match(/^npm run (\S+)$/) ?? [];
  assert.equal(scripts[script], 'node tools/e2e/benchmark-setup.mjs');

  // Where the benchmark really writes: its receipt is uploaded, its workspace (npm cache,
  // browsers) is not. A failed first phase is enough to place both.
  const repository = mkdtempSync(join(tmpdir(), 'circleci-benchmark-'));
  t.after(() => rmSync(repository, { recursive: true, force: true }));
  const env = { ...process.env, GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@invalid', GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@invalid' };
  spawnSync('git', ['init', '-q'], { cwd: repository });
  const tree = spawnSync('git', ['mktree'], { cwd: repository, input: '', encoding: 'utf8' }).stdout.trim();
  const sha = spawnSync('git', ['commit-tree', tree, '-m', 'fixture'], { cwd: repository, env, encoding: 'utf8' }).stdout.trim();
  assert.equal(spawnSync('git', ['update-ref', 'HEAD', sha], { cwd: repository }).status, 0);
  for (const name of ['package.json', 'package-lock.json', 'install-browsers.mjs', 'benchmark-setup.mjs', ...localFiles]) {
    const file = join(repository, 'tools/e2e', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '{}');
  }
  const workspaces = [];
  let receipt;
  try {
    benchmark(1, { repository, npmCli: 'npm-cli.js', phase: (command, args) => {
      workspaces.push(args[3]);
      return { passed: false, exitCode: 1, elapsedMs: 1 };
    } });
  } catch (error) {
    [, receipt] = error.message.match(/see (\S+)$/) ?? [];
  }
  const uploaded = join(repository, job.steps[2].store_artifacts.path) + sep;
  assert.ok(existsSync(receipt), `no receipt: ${receipt}`);
  assert.ok(receipt.startsWith(uploaded), `${receipt} is not under ${uploaded}`);
  assert.equal(workspaces.length, 1);
  assert.ok(!workspaces[0].startsWith(uploaded), `${workspaces[0]} would be uploaded`);
  assert.equal(existsSync(new URL('../continue.yml', import.meta.url)), false);
});

test('checkout takes benchmark inputs from the requested commit even after the branch advances', t => {
  const directory = mkdtempSync(join(tmpdir(), 'circleci-checkout-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const source = join(directory, 'source');
  const checkout = join(directory, 'checkout');
  mkdirSync(source);
  mkdirSync(checkout);
  const gitEnv = { ...process.env, GIT_CONFIG_GLOBAL: join(directory, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_CEILING_DIRECTORIES: directory };
  const git = (...args) => execFileSync('git', args, { cwd: source, env: gitEnv, encoding: 'utf8' }).trim();
  git('init', '-q');
  git('config', 'uploadpack.allowFilter', 'true');
  git('config', 'user.name', 'Fixture');
  git('config', 'user.email', 'fixture@invalid');
  git('commit', '--allow-empty', '-qm', 'earlier history');
  const inputs = ['package.json', '.npmrc', 'tools/e2e/package-lock.json', ...localFiles.map(file => join('tools/e2e', file))];
  for (const file of [...inputs, 'assets/unrelated']) {
    mkdirSync(dirname(join(source, file)), { recursive: true });
    writeFileSync(join(source, file), 'first');
  }
  git('add', '.');
  git('commit', '-qm', 'first');
  const revision = git('rev-parse', 'HEAD');
  writeFileSync(join(source, 'tools/e2e/package-lock.json'), 'second');
  git('commit', '-qam', 'second');

  const url = 'https://github.com/fixture/benchmark.git';
  const step = config.jobs['e2e-chromium-benchmark'].steps[0].run;
  const checkoutEnv = (sha) => {
    const values = { repo_owner: 'fixture', repo_name: 'benchmark', revision: sha };
    return Object.fromEntries(Object.entries(step.environment).map(([key, expression]) =>
      [key, expression.replace(/<< pipeline\.git\.(\w+) >>/g, (_, field) => values[field])]));
  };
  const env = {
    ...gitEnv, CIRCLE_PROJECT_USERNAME: 'unrelated-org', CIRCLE_PROJECT_REPONAME: 'renamed-project',
    GIT_ALLOW_PROTOCOL: 'file', GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: `url.${pathToFileURL(source).href}.insteadOf`, GIT_CONFIG_VALUE_0: url,
  };
  // Git supplies a POSIX shell on Windows too. Run the literal job command in
  // an empty directory with only this local fixture available as a remote.
  const checkoutRevision = (cwd, sha) => spawnSync('git', ['-c', `alias.ci-checkout=!${step.command}`, 'ci-checkout'], {
    cwd, env: { ...env, ...checkoutEnv(sha) }, encoding: 'utf8',
  });
  const result = checkoutRevision(checkout, revision);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim(), revision);
  assert.equal(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: checkout, encoding: 'utf8' }).trim(), '1');
  for (const file of inputs) {
    assert.equal(readFileSync(join(checkout, file), 'utf8'), 'first');
  }
  assert.equal(existsSync(join(checkout, 'assets/unrelated')), false);
  const missing = join(directory, 'missing');
  mkdirSync(missing);
  assert.notEqual(checkoutRevision(missing, '1'.repeat(40)).status, 0);
});
