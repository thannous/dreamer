import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { parse } from 'yaml';
import { benchmark } from '../../tools/e2e/benchmark-setup.mjs';

const config = parse(readFileSync(new URL('../config.yml', import.meta.url), 'utf8'));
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
  assert.deepEqual(job.steps.map(step => typeof step === 'string' ? step : Object.keys(step)[0]), ['checkout', 'run', 'store_artifacts']);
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
  mkdirSync(join(repository, 'tools/e2e'), { recursive: true });
  for (const name of ['package.json', 'package-lock.json', 'install-browsers.mjs', 'benchmark-setup.mjs']) writeFileSync(join(repository, 'tools/e2e', name), '{}');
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
