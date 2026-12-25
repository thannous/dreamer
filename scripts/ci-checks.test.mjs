// The checks GitHub Actions runs on a pull request and on master
// (scripts/ci-checks.mjs), and the workflow that calls them. Run by
// ci-contracts (verify-local.config.mjs).
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { annotation, excerpt, INSTALLS, laneOf, LANES, main, NOT_YET, onlyJest, PIPELINE, planLanes, pool, reproduce, RUNNERS, selectChecks, summary, TOOLING } from './ci-checks.mjs';
import { matchesAny, normaliseConfig } from './verify-local.mjs';
import { makeRepository } from './test-support/verify-fixture.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Loaded by path: an edit of that file does not start the lint of this one.
const { default: repositoryConfig } = await import(pathToFileURL(path.join(ROOT, 'verify-local.config.mjs')).href);
const { checks } = normaliseConfig(repositoryConfig);
const names = (selected) => selected.map((check) => check.name);

describe('which checks run', () => {
  test('every lane names checks that exist, and a check no lane names still runs', () => {
    const known = new Set(names(checks));
    for (const [lane, { checks: named = [] }] of Object.entries(LANES)) {
      for (const name of named) assert.ok(known.has(name), `${lane} names ${name}`);
    }
    assert.equal(laneOf('a check added tomorrow'), 'checks');
  });

  test('the whole Jest suite replaces the checks that only pick from it, and no other', () => {
    // It must stay unfiltered: the others count on it.
    assert.equal(checks.find((check) => check.name === 'jest-full').command, 'npm run test:fast');
    assert.equal(JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts['test:fast'], 'jest --silent');
    assert.deepEqual(names(checks.filter(onlyJest)).sort(), ['eas-workflow-contracts', 'installed-package-contracts', 'jest-changed', 'test-collection', 'verify-config']);
    for (const full of [true, false]) assert.ok(names(selectChecks(checks, ['doc_web_interne/x.md'], full)).includes('jest-full'));
  });

  test('a document runs only the checks that always run, on one system', () => {
    const selected = selectChecks(checks, ['doc_web_interne/docs/test-login.md'], false);
    assert.deepEqual(names(selected).sort(), ['boundaries', 'jest-full', 'migration-grants', 'node-runtime', 'repository-hygiene', 'source-contracts']);
    assert.deepEqual(planLanes(selected).map(({ name, runner }) => [name, runner]), [['checks', RUNNERS.linux], ['tests', RUNNERS.linux]]);
  });

  test('a surface brings its own lane, with its installs only', () => {
    const lanesFor = (file) => planLanes(selectChecks(checks, [file], false));
    const edge = lanesFor('supabase/functions/api/index.ts').find(({ name }) => name === 'edge');
    assert.deepEqual({ root: edge.root, deno: edge.deno, e2e: edge.e2e }, { root: false, deno: true, e2e: false });
    const journeys = lanesFor('apps/dreamer/features/quota/limits.ts').find(({ name }) => name === 'journeys');
    assert.deepEqual({ checks: journeys.checks, chromium: journeys.chromium, e2e: journeys.e2e }, { checks: 'parcours-touches smoke-journeys', chromium: true, e2e: true });
    assert.ok(!lanesFor('docs-src/templates/x.html').some(({ name }) => name === 'meditation'));
  });

  test('a lane installs everything its checks require', () => {
    // A `requires` no install answers would fail the lane on every run.
    const known = [/tools\/e2e\/node_modules/, /apps\/meditation\/node_modules/, /apps\/site\/node_modules/, /docs\/node_modules/, /deno --version/, /pr-gate\.mjs probe/];
    for (const check of [...selectChecks(checks, [], true), ...checks.filter((candidate) => candidate.kinds.includes('pr'))]) {
      if (!check.requires) continue;
      assert.ok(known.some((pattern) => pattern.test(check.requires.command)), `${check.name} requires \`${check.requires.command}\`: add its install to INSTALLS`);
      const [lane] = planLanes([check]);
      assert.ok(Object.keys(INSTALLS).some((install) => install !== 'root' && lane[install]), `${check.name} gets its install`);
    }
  });

  test('master runs every shared release check, and nothing a publication target owns', () => {
    const selected = names(selectChecks(checks, [], true));
    for (const name of ['jest-full', 'meditation', 'edge-functions', 'site', 'smoke-journeys', 'testerarmy-tooling']) assert.ok(selected.includes(name), name);
    for (const name of ['jest-changed', 'web-build', 'e2e-backend', 'testerarmy-site']) assert.ok(!selected.includes(name), name);
  });

  test('a check a system cannot run yet is named with its reason, and still runs elsewhere', () => {
    const lanes = planLanes(selectChecks(checks, [], true), { full: true });
    for (const [system, reasons] of Object.entries(NOT_YET)) {
      for (const [name, reason] of Object.entries(reasons)) {
        assert.ok(checks.some((check) => check.name === name) && reason, name);
        const ran = lanes.filter((lane) => lane.checks.split(' ').includes(name)).map(({ runner }) => runner);
        assert.deepEqual(ran, Object.values(RUNNERS).filter((runner) => runner !== RUNNERS[system]), name);
      }
    }
  });

  test('a pull request on the tooling runs all of Jest on Linux and what its diff selects elsewhere', () => {
    const lanes = planLanes(selectChecks(checks, ['scripts/docs-build.js'], false), { everySystem: true });
    const jest = Object.fromEntries(lanes.map((lane) => [lane.name, /\bjest-\w+/.exec(lane.checks)?.[0]]));
    assert.deepEqual([jest.tests, jest['tests (macos)'], jest['tests (windows)']], ['jest-full', 'jest-changed', 'jest-changed']);
    // Those tests may be the configuration's own, which list every package.
    assert.ok(lanes.filter(({ name }) => name.startsWith('tests')).every((lane) => lane.e2e && lane.meditation && lane.deno));
  });

  test('the lanes without a browser run on the three systems for the tooling and the pipeline', () => {
    const lanes = planLanes(selectChecks(checks, [], true), { full: true }).map(({ name }) => name);
    for (const lane of ['checks', 'tests', 'meditation']) {
      for (const name of [lane, `${lane} (macos)`, `${lane} (windows)`]) assert.ok(lanes.includes(name), name);
    }
    assert.deepEqual(lanes.filter((name) => /^(?:edge|site|journeys)/.test(name)), ['edge', 'site', 'journeys']);
    for (const file of [...PIPELINE, 'scripts/verify-local.mjs', '.githooks/pre-push', 'package-lock.json']) assert.ok(matchesAny(file, TOOLING), file);
    for (const file of ['apps/dreamer/app/index.tsx', 'tools/e2e/tests/journal.test.ts', 'scripts/README.md']) assert.ok(!matchesAny(file, TOOLING), file);
  });
});

describe('a run', () => {
  /** A branch of a scratch repository, whose checks log to a file. */
  function branch(files) {
    const repo = makeRepository();
    repo.git(['checkout', '--quiet', '-b', 'feature']);
    repo.commit('feature', files);
    const said = [];
    const summaryFile = path.join(path.dirname(repo.work), 'summary.md');
    const outputFile = path.join(path.dirname(repo.work), 'output');
    const env = { ...repo.env, GITHUB_STEP_SUMMARY: summaryFile, GITHUB_OUTPUT: outputFile };
    const call = (argv, more = {}) => main(argv, { root: repo.work, env: { ...env, ...more }, write: (text) => said.push(String(text)) });
    return { repo, call, said: () => said.join(''), read: (file) => readFileSync(file, 'utf8'), summaryFile, outputFile };
  }

  test('plans from the merge base, or from the first parent of a merge commit in Actions', async () => {
    const { repo, call, said, read, outputFile } = branch({ 'site/index.html': '<p>ok</p>\n' });
    assert.equal(await call(['plan']), 0);
  assert.match(said(), /^Changed files: 1 since [0-9a-f]{12}\. Checks: 3\. Runners: 2\.$/m);
    const lanes = () => JSON.parse(read(outputFile).match(/^lanes=(.*)$/gm).at(-1).slice('lanes='.length)).map(({ name, checks: planned }) => `${name}: ${planned}`);
    assert.deepEqual(lanes(), ['checks: lint test', 'site: site']);
    assert.match(read(outputFile), /^mode=$/m);
    // master moved meanwhile: the merge commit GitHub checks out has it as first parent.
    repo.git(['checkout', '--quiet', 'main']);
    repo.commit('elsewhere', { 'db/1.sql': 'select 1;\n' });
    repo.git(['merge', '--quiet', '--no-ff', '-m', 'merge', 'feature']);
    assert.equal(await call(['plan'], { GITHUB_ACTIONS: 'true' }), 0);
    assert.deepEqual(lanes(), ['checks: lint test', 'site: site'], 'the other change is not in the diff');
  });

  test('says when a change weakens what verifies it', async () => {
    const { call, said } = branch({ '.github/workflows/other.yml': 'on: push\n' });
    assert.equal(await call(['plan']), 0);
    assert.match(said(), /^::warning title=Checks changed::.*\.github\/workflows\/other\.yml$/m);
  });

  test('goes to its end, and names each failure with the command that replays it', async () => {
    const { repo, call, said, read, summaryFile } = branch({ 'src/b.js': '1\n' });
    assert.equal(await call(['run', 'test', 'lint', 'site'], { FAIL_TEST: '1' }), 1);
    assert.deepEqual(repo.runs(), ['lint', 'test', 'site-check'], 'the checks after a failure still run');
    assert.match(said(), /^FAILED \(1\) test in \d+ s$/m);
    assert.match(said(), /^::error title=test::.*%0AReplay: node scripts\/ci-checks\.mjs run test$/m);
    assert.match(read(summaryFile), /\| test \| \*\*failed\*\* \|/);
    assert.equal(await call(['run', 'test', 'lint']), 0);
  });

  test('a missing install fails the check, and an unknown name runs nothing', async () => {
    const { repo, call, said } = branch({ 'src/b.js': '1\n' });
    assert.equal(await call(['run', 'db'], { DB_AVAILABLE: '' }), 1);
    assert.match(said(), /failed: start the database/);
    assert.equal(await call(['run', 'lint', 'nope']), 64);
    assert.match(said(), /Unknown check: nope\./);
    for (const argv of [[], ['run', '--all'], ['plan', 'lint']]) assert.equal(await call(argv), 64);
    assert.deepEqual(repo.runs(), []);
  });

  test('hands the checks the diff base and hides what would narrow them', async () => {
    const { repo, call } = branch({ 'src/b.js': '1\n' });
    assert.equal(await call(['run', '--full', 'build'], { JEST_CHANGED_SINCE: 'HEAD' }), 0);
    assert.deepEqual(repo.runs(), [`build:${repo.git(['rev-parse', 'HEAD'])}`]);
  });

  test('works in a directory of its own, and removes nothing else', async () => {
    const { repo, call } = branch({ 'src/b.js': '1\n' });
    const temporary = path.join(path.dirname(repo.work), 'temporary');
    mkdirSync(temporary);
    writeFileSync(path.join(temporary, 'evidence'), 'kept');
    assert.deepEqual(await Promise.all([call(['run', 'lint'], { RUNNER_TEMP: temporary }), call(['run', 'test'], { RUNNER_TEMP: temporary })]), [0, 0]);
    assert.deepEqual(readdirSync(temporary), ['evidence']);
  });

  test('never runs more than its size at once, and keeps the order', async () => {
    let active = 0;
    let most = 0;
    const results = await pool([30, 5, 20, 1], 2, async (ms) => {
      most = Math.max(most, ++active);
      await new Promise((resolve) => setTimeout(resolve, ms));
      active -= 1;
      return ms;
    });
    assert.deepEqual({ results, most }, { results: [30, 5, 20, 1], most: 2 });
  });

  test('a Jest failure is replayed by its own suites', () => {
    const output = '\u001b[1mFAIL\u001b[0m node scripts/a.test.js (5 s)\nPASS expo b.test.ts\nFAIL apps/dreamer/c.test.tsx\nFAIL node scripts/a.test.js\n';
    assert.equal(reproduce({ name: 'jest-full', output }, true), 'npm run test:file -- scripts/a.test.js apps/dreamer/c.test.tsx');
    assert.equal(reproduce({ name: 'site', output }, true), 'node scripts/ci-checks.mjs run --full site');
  });

  test('a report shows the failure itself, or the end of the output, readable whatever it holds', () => {
    assert.equal(excerpt('\u001b[31mred\u001b[0m\none\ntwo\n\n', 2), 'one\ntwo');
    assert.equal(excerpt('PASS node a.test.js\nFAIL node b.test.js\n  ● a case outside any suite\n    expected 1\nTests: 1 failed\nTime: 2 s\n', 3), 'FAIL node b.test.js\n  ● a case outside any suite\n    expected 1');
    assert.equal(excerpt('ok\n✖ failing tests:\n\ntest at x\n', 9), '✖ failing tests:\n\ntest at x');
    assert.equal(annotation('error', 'a:b,c', '50%\nnext'), '::error title=a%3Ab%2Cc::50%25%0Anext');
    const text = summary([{ name: 'ok', status: 0, ms: 1400, output: '' }, { name: 'bad', status: 1, ms: 0, output: '```js\nx\n```\n' }], true);
    assert.match(text, /\| ok \| passed \| 1 s \|/);
    assert.match(text, /Replay: `node scripts\/ci-checks\.mjs run --full bad`\n\n````text\n```js/);
  });
});

describe('the workflows', () => {
  const directory = path.join(ROOT, '.github/workflows');
  const workflows = readdirSync(directory).map((name) => [name, readFileSync(path.join(directory, name), 'utf8')]);
  const ci = Object.fromEntries(workflows)['ci.yml'];

  test('hold no secret, write nothing and run only pinned actions', () => {
    // A pull request runs its own code there, forks included.
    for (const [name, text] of workflows) {
      assert.doesNotMatch(text, /pull_request_target|\bsecrets\b|: write\b/, name);
      assert.match(text, /^permissions:\n {2}contents: read$/m, name);
      for (const [, action] of text.matchAll(/uses:\s*(\S+)/g)) assert.match(action, /@[0-9a-f]{40}$/, `${name}: ${action} is pinned by its commit`);
      assert.equal(text.match(/actions\/checkout@/g)?.length, text.match(/persist-credentials: false/g)?.length, `${name} leaves no token in the checkout`);
    }
  });

  test('CI installs what a lane asks for, with the Deno of mise.toml', () => {
    for (const install of Object.keys(INSTALLS)) assert.ok(ci.includes(`matrix.lane.${install}`), install);
    const deno = /^deno\s*=\s*"([^"]+)"/m.exec(readFileSync(path.join(ROOT, 'mise.toml'), 'utf8'))[1];
    assert.match(ci, new RegExp(`deno-version: ${deno.replaceAll('.', '\\.')}$`, 'm'));
  });

  test('CI passes only when the plan and every lane passed', () => {
    const gate = ci.slice(ci.indexOf('\n  ci:'));
    assert.match(gate, /name: CI\n {4}needs: \[plan, checks\]\n {4}if: always\(\)/);
    assert.match(gate, /test "\$RESULTS" = 'success success'/);
    assert.match(ci, /fail-fast: false/);
  });
});
