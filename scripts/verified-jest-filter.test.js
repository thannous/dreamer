'use strict';

const path = require('node:path');
jest.mock('node:fs', () => ({ readFileSync: jest.fn(), realpathSync: jest.fn() }));
jest.mock('node:child_process', () => ({ execFileSync: jest.fn() }));
const { readFileSync, realpathSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const filter = require('./verified-jest-filter.cjs');

const config = path.join(__dirname, 'verify-local-config.test.js');
const other = path.join(__dirname, 'another.test.js');
const paths = [other, config];
const sha = 'a'.repeat(40);
const tree = 'b'.repeat(40);
const base = 'c'.repeat(40);
const guard = 'test collection collects every test file in a check, save the listed exceptions';
const original = process.env;
let reports;

beforeEach(() => {
  process.env = { ...original, VERIFY_LOCAL_SHA: sha, VERIFY_LOCAL_TREE: tree, VERIFY_LOCAL_MERGE_BASE: base,
    TMPDIR: process.cwd() + '.tmp', VERIFY_LOCAL_RUN_ID: '1234567890abcdef', VERIFY_LOCAL_KIND: 'pr', JEST_CHANGED_SINCE: '' };
  reports = ['collection', 'config'].map((_, part) => ({
    success: true, wasInterrupted: false, numPassedTestSuites: 1, numTotalTests: 2, numFailedTests: 0, numPassedTests: 1,
    testResults: [{ name: config, status: 'focused', assertionResults: [guard, 'another case'].map((fullName, i) =>
      ({ fullName, status: i === part ? 'passed' : 'pending' })) }],
  }));
  realpathSync.mockImplementation(dir => dir);
  readFileSync.mockImplementation(file => JSON.stringify(reports[file.includes('collection-') ? 0 : 1]));
  execFileSync.mockImplementation((program, [action]) => ({ 'rev-parse': sha + '\n' + tree, 'merge-base': base, diff: '' })[action]);
});

afterEach(() => { process.env = original; });

it('removes only the twice-discovered suite in this copy with exactly one pass per case', async () => {
  expect(await filter(paths)).toEqual({ filtered: [other] });
  expect(readFileSync).toHaveBeenCalledWith(path.join(process.env.TMPDIR, 'config-1234567890abcdef.json'), 'utf8');
  expect(await filter([other])).toEqual({ filtered: [other] });
});

it.each([
  ['missing receipt', () => { reports.pop(); }],
  ['failure', () => { reports[0].success = false; }],
  ['interrupted', () => { reports[1].wasInterrupted = true; }],
  ['other suite', () => { reports[1].testResults[0].name = other; }],
  ['other case', () => { reports[1].testResults[0].assertionResults[1].fullName = 'different'; }],
  ['duplicate case', () => { reports[1].testResults[0].assertionResults[1].fullName = guard; }],
  ['unproved case', () => { reports[0].testResults[0].assertionResults[0].status = 'pending'; }],
  ['bad JSON', () => { readFileSync.mockReturnValueOnce('{'); }],
  ['standalone', () => { delete process.env.VERIFY_LOCAL_RUN_ID; }],
  ['release', () => { process.env.VERIFY_LOCAL_KIND = 'release'; }],
  ['other temp directory', () => { process.env.TMPDIR = 'different'; }],
  ['other tree', () => { process.env.VERIFY_LOCAL_TREE = sha; }],
  ['other head', () => { process.env.VERIFY_LOCAL_SHA = tree; }],
  ['other base', () => { process.env.VERIFY_LOCAL_MERGE_BASE = sha; }],
  ['dirty copy', () => { execFileSync.mockImplementation((_, [arg]) => {
    if (arg === 'diff') throw new Error('modified');
    return arg === 'merge-base' ? base : sha + '\n' + tree;
  }); }],
])('keeps the normal selection on %s', async (_, change) => {
  change();
  expect(await filter(paths)).toEqual({ filtered: paths });
});

it('requires both publication suites in full and never removes another related file', async () => {
  const files = ['docs-deploy.test.ts', 'web-deploy.test.ts'].map(name => path.join(__dirname, name));
  const publish = {
    success: true, wasInterrupted: false, numPassedTestSuites: 2, numFailedTests: 0, numPassedTests: 2, numTotalTests: 2,
    testResults: files.map(name => ({ name, status: 'passed', assertionResults: [{ status: 'passed' }] })),
  };
  readFileSync.mockImplementation(() => JSON.stringify(publish));
  expect(await filter([...files, other])).toEqual({ filtered: [other] });
  expect(await filter([files[0], other])).toEqual({ filtered: [other] });
  publish.testResults[0].assertionResults[0].status = 'pending';
  expect(await filter(files)).toEqual({ filtered: files });
  publish.testResults[0] = publish.testResults[1];
  expect(await filter(files)).toEqual({ filtered: files });
  publish.testResults.pop();
  expect(await filter(files)).toEqual({ filtered: files });
});
