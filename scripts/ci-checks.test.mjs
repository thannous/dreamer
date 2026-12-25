// The checks GitHub Actions runs on a pull request and on master
// (scripts/ci-checks.mjs), and the workflow that calls them. Run by
// ci-contracts (ci-checks.config.mjs).
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { annotation, excerpt, INSTALLS, laneOf, LANES, main, NOT_YET, PIPELINE, planLanes, pool, reproduce, RUNNERS, selectChecks, summary, TOOLING } from './ci-checks.mjs';
import { assertChecks, cleanGitEnv, createGit, loadConfig, matchesAny, posixShell } from './lib/checks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { checks } = await loadConfig(ROOT);
const names = (selected) => selected.map((check) => check.name);

describe('which checks run', () => {
  test('every lane names checks that exist, and a check no lane names still runs', () => {
    const known = new Set(names(checks));
    for (const [lane, { checks: named = [] }] of Object.entries(LANES)) {
      for (const name of named) assert.ok(known.has(name), `${lane} names ${name}`);
    }
    assert.equal(laneOf('a check added tomorrow'), 'checks');
  });

  test('the whole Jest suite runs on every change, unfiltered', () => {
    // No check names a suite it already runs: it must run them all.
    assert.equal(checks.find((check) => check.name === 'jest-full').command, 'npm run test:fast');
    assert.equal(JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts['test:fast'], 'jest --silent');
    for (const full of [true, false]) {
      const selected = names(selectChecks(checks, ['doc_web_interne/x.md'], full));
      assert.ok(selected.includes('jest-full') && !selected.includes('jest-changed'));
    }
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
    for (const check of selectChecks(checks, [], true)) {
      if (!check.requires) continue;
      assert.ok(known.some((pattern) => pattern.test(check.requires.command)), `${check.name} requires \`${check.requires.command}\`: add its install to INSTALLS`);
      const [lane] = planLanes([check]);
      assert.ok(Object.keys(INSTALLS).some((install) => install !== 'root' && lane[install]), `${check.name} gets its install`);
    }
  });

  test('master runs all of them but the campaigns left to a machine', () => {
    const selected = names(selectChecks(checks, [], true));
    const byHand = names(checks.filter((check) => check.byHand));
    assert.deepEqual(byHand, ['e2e-backend', 'testerarmy-site', 'testerarmy-dreamer', 'testerarmy-lucid', 'testerarmy-meditation', 'bugbash-repros']);
    assert.deepEqual(selected, names(checks).filter((name) => !byHand.includes(name) && name !== 'jest-changed'));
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
    for (const file of [...PIPELINE, 'scripts/verify-pr.mjs', '.githooks/pre-push', 'package-lock.json']) assert.ok(matchesAny(file, TOOLING), file);
    for (const file of ['apps/dreamer/app/index.tsx', 'tools/e2e/tests/journal.test.ts', 'scripts/README.md']) assert.ok(!matchesAny(file, TOOLING), file);
  });
});

describe('a run', () => {
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ci-checks-test-'));
  after(() => rmSync(scratch, { recursive: true, force: true }));
  const CONFIG = `export default { checks: [
    { name: 'lint', command: 'echo lint >> "$RUN_LOG"' },
    { name: 'test', command: 'echo test >> "$RUN_LOG" && test -z "$GIT_DIR" && test -z "$FAIL_TEST"' },
    { name: 'db', command: 'echo db >> "$RUN_LOG"', when: ['db/'], requires: { command: 'test -n "$DB_AVAILABLE"', hint: 'start the database' } },
    { name: 'site', command: 'echo site >> "$RUN_LOG"', when: ['site/'] },
    { name: 'build', command: 'echo "build:$CI_CHECKS_KIND:$CI_CHECKS_MERGE_BASE:$JEST_CHANGED_SINCE" >> "$RUN_LOG"', masterOnly: true },
  ] };\n`;

  /** A branch of a scratch repository, whose checks log to a file. */
  function branch(files) {
    const base = mkdtempSync(path.join(scratch, 'case-'));
    const work = path.join(base, 'work');
    const log = path.join(base, 'run.log');
    mkdirSync(work);
    const env = {
      ...cleanGitEnv(), RUN_LOG: log, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: path.join(base, 'none'),
      GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@noctalia.invalid', GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@noctalia.invalid',
      GITHUB_STEP_SUMMARY: path.join(base, 'summary.md'), GITHUB_OUTPUT: path.join(base, 'output'),
    };
    delete env.GITHUB_ACTIONS;
    const git = createGit(work, env);
    const commit = (changes) => {
      for (const [file, content] of Object.entries(changes)) {
        mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
        writeFileSync(path.join(work, file), content);
      }
      git(['add', '-A']);
      git(['commit', '--quiet', '-m', 'change']);
    };
    git(['init', '--quiet', '--initial-branch=master']);
    commit({ 'ci-checks.config.mjs': CONFIG, 'src/a.js': '1\n', 'package.json': '{ "version": "1.0.0", "scripts": { "a": "b" } }\n' });
    git(['update-ref', 'refs/remotes/origin/master', 'HEAD']);
    git(['checkout', '--quiet', '-b', 'feature']);
    commit(files);
    const said = [];
    const call = (argv, more = {}) => main(argv, { root: work, env: { ...env, ...more }, write: (text) => said.push(String(text)) });
    return {
      base, work, git, commit, call, said: () => said.join(''), read: (file) => readFileSync(file, 'utf8'),
      runs: () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []), summaryFile: env.GITHUB_STEP_SUMMARY, outputFile: env.GITHUB_OUTPUT,
    };
  }

  test('plans from the merge base, or from the first parent of a merge commit in Actions', async () => {
    const { git, commit, call, said, read, outputFile } = branch({ 'site/index.html': '<p>ok</p>\n' });
    assert.equal(await call(['plan']), 0);
    assert.match(said(), /^Changed files: 1 since [0-9a-f]{12}\. Checks: 3\. Runners: 2\.$/m);
    const lanes = () => JSON.parse(read(outputFile).match(/^lanes=(.*)$/gm).at(-1).slice('lanes='.length)).map(({ name, checks: planned }) => `${name}: ${planned}`);
    assert.deepEqual(lanes(), ['checks: lint test', 'site: site']);
    assert.match(read(outputFile), /^mode=$/m);
    // master moved meanwhile: the merge commit GitHub checks out has it as first parent.
    git(['checkout', '--quiet', 'master']);
    commit({ 'db/1.sql': 'select 1;\n' });
    git(['merge', '--quiet', '--no-ff', '-m', 'merge', 'feature']);
    assert.equal(await call(['plan'], { GITHUB_ACTIONS: 'true' }), 0);
    assert.deepEqual(lanes(), ['checks: lint test', 'site: site'], 'the other change is not in the diff');
  });

  test('says when a change weakens what verifies it', async () => {
    const warned = async (files) => {
      const { call, said } = branch(files);
      assert.equal(await call(['plan']), 0);
      return /^::warning title=Checks changed::.*: (.*)$/m.exec(said())?.[1];
    };
    assert.equal(await warned({ '.github/workflows/other.yml': 'on: push\n', 'src/a.js': '2\n' }), '.github/workflows/other.yml');
    // A script of package.json is what a check runs; its version and dependencies are not.
    assert.equal(await warned({ 'package.json': '{ "version": "1.0.0", "scripts": { "a": "true" } }\n' }), 'package.json');
    assert.equal(await warned({ 'package.json': '{ "scripts": { "a": "b" }, "version": "2.0.0", "dependencies": { "x": "1" } }\n' }), undefined);
  });

  test('goes to its end, and names each failure with the command that replays it', async () => {
    const { runs, call, said, read, summaryFile } = branch({ 'src/b.js': '1\n' });
    assert.equal(await call(['run', 'test', 'lint', 'site'], { FAIL_TEST: '1' }), 1);
    assert.deepEqual(runs(), ['lint', 'test', 'site'], 'the checks after a failure still run');
    assert.match(said(), /^FAILED \(1\) test in \d+ s$/m);
    assert.match(said(), /^::error title=test::.*%0AReplay: node scripts\/ci-checks\.mjs run test$/m);
    assert.match(read(summaryFile), /\| test \| \*\*failed\*\* \|/);
    assert.equal(await call(['run', 'test', 'lint']), 0);
  });

  test('a missing install fails the check, and an unknown name runs nothing', async () => {
    const { runs, call, said } = branch({ 'src/b.js': '1\n' });
    assert.equal(await call(['run', 'db'], { DB_AVAILABLE: '' }), 1);
    assert.match(said(), /failed: start the database/);
    assert.equal(await call(['run', 'lint', 'nope']), 64);
    assert.match(said(), /Unknown check: nope\./);
    for (const argv of [[], ['run', '--all'], ['plan', 'lint']]) assert.equal(await call(argv), 64);
    assert.deepEqual(runs(), []);
  });

  test('hands the checks the diff base and hides what would narrow them', async () => {
    const { git, runs, call } = branch({ 'src/b.js': '1\n' });
    assert.equal(await call(['run', '--full', 'build'], { JEST_CHANGED_SINCE: 'HEAD' }), 0);
    assert.deepEqual(runs(), [`build:full:${git(['rev-parse', 'HEAD~1'])}:`]);
  });

  test('works in a directory of its own, and removes nothing else', async () => {
    const { base, call } = branch({ 'src/b.js': '1\n' });
    const temporary = path.join(base, 'temporary');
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

describe('the list of checks', () => {
  test('is refused when it would leave a check out without a word', () => {
    const check = { name: 'a', command: 'true' };
    assert.doesNotThrow(() => assertChecks([check, { ...check, name: 'b', when: ['src/', '!**/*.md'], byHand: true }]));
    for (const [list, reason] of [
      [[{ name: 'a' }], /needs a name and a command/],
      [[check, check], /declared twice/],
      [[{ ...check, kinds: ['release'] }], /unknown key kinds/],
      [[{ ...check, when: [] }], /must start with a glob that takes files/],
      [[{ ...check, when: ['!docs/'] }], /must start with a glob that takes files/],
    ]) assert.throws(() => assertChecks(list), reason);
  });

  test('reads globs as .gitignore does: the last one that matches decides', () => {
    const scope = ['src/', '*.json', '!**/*.md', 'src/kept.md'];
    for (const file of ['src/a/b.ts', 'package.json', 'src/kept.md']) assert.ok(matchesAny(file, scope), file);
    for (const file of ['src/a.md', 'apps/x/package.json', 'other/src/a.ts']) assert.ok(!matchesAny(file, scope), file);
  });

  test('runs its commands in a POSIX shell, that of Git for Windows there', () => {
    assert.equal(posixShell({}, 'linux'), '/bin/sh');
    assert.equal(posixShell({}, 'win32', () => ({ status: 1 })), null);
    assert.equal(posixShell({}, 'win32', () => ({ status: 0, stdout: 'C:/nowhere/mingw64/libexec/git-core\n' })), null);
    assert.ok(existsSync(posixShell()));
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
