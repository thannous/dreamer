'use strict';

const { execFileSync } = require('node:child_process');
const { readFileSync, realpathSync } = require('node:fs');
const path = require('node:path');

const suite = path.join(__dirname, 'verify-local-config.test.js');
const publication = ['docs-deploy.test.ts', 'web-deploy.test.ts'].map(name => path.join(__dirname, name));
const guard = 'test collection collects every test file in a check, save the listed exceptions';

// Both invocations discover the whole suite. Require the exact same inventory,
// with a single pass and a single name-filtered pending result for each case.
function complete(reports) {
  if (reports.length !== 2) return false;
  const cases = new Map();
  for (const [index, report] of reports.entries()) {
    if (report.success !== true || report.wasInterrupted !== false || report.testResults.length !== 1
        || report.numFailedTests !== 0 || report.numPassedTestSuites !== 1) return false;
    const [result] = report.testResults;
    // Jest reports a successful -t suite as focused.
    if (result.name !== suite || result.status !== 'focused' || result.assertionResults.length !== report.numTotalTests
        || report.numPassedTests !== (index === 0 ? 1 : report.numTotalTests - 1)) return false;
    const seen = new Set();
    for (const { fullName, status } of result.assertionResults) {
      if (typeof fullName !== 'string' || !fullName || seen.has(fullName)) return false;
      seen.add(fullName);
      const shouldRun = (fullName === guard) === (index === 0);
      if (status !== (shouldRun ? 'passed' : 'pending')) return false;
      cases.set(fullName, (cases.get(fullName) ?? 0) + 1);
    }
  }
  return cases.size > 1 && cases.has(guard) && [...cases.values()].every(count => count === 2);
}

// The publication guard runs two entire suites, without a name filter.
function completePublicationSuites(report) {
  if (report.success !== true || report.wasInterrupted !== false || report.numFailedTests !== 0
      || report.testResults.length !== publication.length || report.numPassedTestSuites !== publication.length) return false;
  const count = report.testResults.reduce((n, result) => n + result.assertionResults.length, 0);
  return count === report.numTotalTests && count === report.numPassedTests && publication.every(file => {
    const result = report.testResults.find(row => row.name === file);
    return result?.status === 'passed' && result.assertionResults.length > 0
      && result.assertionResults.every(row => row.status === 'passed');
  });
}

// The engine creates a new temp directory and run ID for each isolated copy.
// No receipt crosses runs, even when the verifier reused a previous check.
function sameRun(env) {
  const { VERIFY_LOCAL_TREE: tree, VERIFY_LOCAL_SHA: sha, VERIFY_LOCAL_MERGE_BASE: base, VERIFY_LOCAL_RUN_ID: id } = env;
  if (env.VERIFY_LOCAL_KIND !== 'pr' || env.JEST_CHANGED_SINCE || !/^[a-f0-9]{16}$/.test(id)
      || ![tree, sha, base].every(value => /^[a-f0-9]{40}$/.test(value))) return false;
  try {
    if (realpathSync(env.TMPDIR) !== process.cwd() + '.tmp') return false;
    const git = (...args) => execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return git('rev-parse', 'HEAD', 'HEAD^{tree}') === sha + '\n' + tree
      && git('merge-base', 'HEAD', base) === base && git('diff', '--quiet', 'HEAD', '--') === '';
  } catch {
    return false;
  }
}

// Jest calls this after its normal --changedSince selection, once per project.
module.exports = async function verifiedJestFilter(paths) {
  const env = process.env;
  const selected = paths.filter(file => file === suite || publication.includes(file));
  if (!selected.length || !sameRun(env)) return { filtered: paths };
  const read = name => JSON.parse(readFileSync(path.join(env.TMPDIR, name + '-' + env.VERIFY_LOCAL_RUN_ID + '.json'), 'utf8'));
  const covered = new Set();
  try {
    if (selected.includes(suite) && complete([read('collection'), read('config')])) covered.add(suite);
    if (selected.some(file => publication.includes(file)) && completePublicationSuites(read('publish'))) {
      for (const file of publication) covered.add(file);
    }
  } catch {
    // A check reused from an earlier commit leaves no report here.
    return { filtered: paths };
  }
  for (const file of selected) {
    if (covered.has(file)) console.log('[jest-changed] ' + path.basename(file) + ' already passed in full in this PR run.');
  }
  return { filtered: paths.filter(file => !covered.has(file)) };
};
