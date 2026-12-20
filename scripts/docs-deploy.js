#!/usr/bin/env node


'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');
const {
  createDeployStaging,
  summarizeDeployStaging,
} = require('./lib/docs-deploy-staging');

const { openStage, verifyStage } = require('./lib/site-release');

const ROOT_DIR = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join('docs-src', 'config', 'cloudflare-pages.json');

function loadCloudflarePagesConfig(rootDir = ROOT_DIR) {
  const configPath = path.join(rootDir, CONFIG_PATH);
  if (!fs.existsSync(configPath)) {
    throw new Error(`Missing Cloudflare Pages config: ${CONFIG_PATH}`);
  }

  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  for (const key of [
    'projectName',
    'previewBranch',
    'productionBranch',
    'buildCommand',
    'buildOutputDirectory',
  ]) {
    if (typeof config[key] !== 'string' || config[key].trim() === '') {
      throw new Error(`Invalid Cloudflare Pages config: "${key}" must be a non-empty string.`);
    }
  }

  if (typeof config.rootDirectory !== 'string') {
    throw new Error('Invalid Cloudflare Pages config: "rootDirectory" must be a string.');
  }

  return {
    projectName: config.projectName.trim(),
    // Raw, not trimmed: assertPreviewBranch compares it byte for byte, so
    // " preview" in the file is refused rather than normalised.
    previewBranch: config.previewBranch,
    productionBranch: config.productionBranch.trim(),
    rootDirectory: config.rootDirectory.trim(),
    buildCommand: config.buildCommand.trim(),
    buildOutputDirectory: config.buildOutputDirectory.trim(),
  };
}

// The only branch a preview may upload to, compared byte for byte: no trim,
// no case folding, so `master`, `refs/heads/master`, `Preview` or a unicode
// lookalike of `preview` are all refused. A preview upload to any other branch
// could update noctalia.app without the production guard.
const PREVIEW_BRANCH = 'preview';

function assertPreviewBranch(config) {
  if (config.previewBranch !== PREVIEW_BRANCH || config.productionBranch === PREVIEW_BRANCH) {
    throw new Error(
      `Preview refused: previewBranch in ${CONFIG_PATH} must be exactly "${PREVIEW_BRANCH}" and differ from productionBranch ` +
        `(got previewBranch ${JSON.stringify(config.previewBranch)}, productionBranch ${JSON.stringify(config.productionBranch)}). ` +
        'A preview never uploads to production; publish production only with npm run docs:deploy:prod.'
    );
  }
  return PREVIEW_BRANCH;
}

function buildWranglerDeployArgs(config, target, deployDir = 'docs', commitHash) {
  const branch = target === 'prod' ? config.productionBranch : assertPreviewBranch(config);
  const args = [
    'wrangler',
    'pages',
    'deploy',
    deployDir,
    '--project-name',
    config.projectName,
    '--branch',
    branch,
  ];
  if (commitHash) {
    args.push('--commit-hash', commitHash);
  }
  return args;
}

function readHeadCommit(rootDir = ROOT_DIR) {
  const result = spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: rootDir,
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    throw new Error('Cloudflare publish requires a git checkout so --commit-hash can record the SHA.');
  }
  const hash = String(result.stdout || '').trim();
  if (!/^[0-9a-f]{40}$/i.test(hash)) {
    throw new Error(`Cloudflare publish requires a full 40-character commit SHA (got "${hash}").`);
  }
  return hash;
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: ROOT_DIR,
    shell: process.platform === 'win32',
    stdio: 'inherit',
    ...options,
  });

  if (result.status !== 0) {
    throw new Error(`Command failed (${result.status ?? 'unknown'}): ${[command, ...args].join(' ')}`);
  }
}

function printHelp() {
  console.log(`Usage: node scripts/docs-deploy.js <preview|prod>

Uses the verified allowlisted site for prod, builds and checks preview, and uploads
that runtime-only directory to Cloudflare Pages. The upload records git HEAD
with --commit-hash. Configuration lives in ${CONFIG_PATH}.

prod refuses unless HEAD is the fetched origin/master, the checkout is clean,
and \`npm run verify:release:site\` (the site target) passed on HEAD
(scripts/check-site-publish-proof.mjs). There is no override. preview is not guarded.`);
}

function parseTarget(argv = process.argv.slice(2)) {
  const target = argv[0];
  if (target === 'preview' || target === 'prod') return target;
  if (target === '-h' || target === '--help') return 'help';
  throw new Error('Expected deployment target: preview or prod.');
}

// The production guard (scripts/check-site-publish-proof.mjs): HEAD is the
// fetched origin/master, the checkout is clean, and a passed `release` proof
// of HEAD covers the `site` target, which `npm run verify:release:site` runs
// (the TesterArmy site campaign); the app checks (native backend journey,
// TesterArmy app campaigns) are not needed. It throws the refusal. There is no
// override. Preview uploads are not guarded.
async function guardProductionPublish() {
  const { SITE_TARGETS, assertSitePublishProof } = await import('./check-site-publish-proof.mjs');
  return assertSitePublishProof({ root: ROOT_DIR, targets: [...SITE_TARGETS] });
}

async function main(argv = process.argv.slice(2), deps = {}) {
  const {
    guardProduction = guardProductionPublish,
    runCommand = run,
    loadConfig = loadCloudflarePagesConfig,
    createStaging = createDeployStaging,
    loadStage = openStage,
    checkStage = verifyStage,
    summarizeStaging = summarizeDeployStaging,
    readHead = readHeadCommit,
    log = console.log,
  } = deps;
  const target = parseTarget(argv);
  if (target === 'help') {
    printHelp();
    return;
  }

  let accepted = null;
  if (target === 'prod') {
    // Before anything else: a refused publish builds and uploads nothing.
    accepted = await guardProduction();
    log(accepted.message);
  }

  const config = loadConfig();
  // A preview to a production branch is refused before any build.
  if (target === 'preview') assertPreviewBranch(config);

  if (target === 'preview') {
    runCommand('npm', ['run', 'docs:build']);
    runCommand('npm', ['run', 'docs:check']);
  } else if (!/^[0-9a-f]{64}$/.test(accepted.siteArtifact)) {
    throw new Error('No verified runtime files. Run npm run verify:release:site again in this checkout.');
  }

  const staging = accepted ? loadStage(accepted.siteArtifact) : createStaging();
  try {
    if (accepted) {
      // Recheck live links on exactly the bytes about to go to Cloudflare.
      runCommand('node', ['scripts/check-docs-links.js', '--external', '--docs-dir=' + staging.deployDir]);
    }
    const summary = summarizeStaging(staging.deployDir);
    log(
      `[docs-deploy] Clean staging: ${summary.files} runtime files, ${summary.bytes} bytes.`
    );
    let commitHash;
    if (target === 'prod') {
      // Right before the irreversible upload: fetch origin/master again and
      // rerun every check, which must accept the same HEAD. origin/master may
      // have moved, or HEAD or the tree changed, during live link checks.
      const recheck = await guardProduction();
      if (recheck.head !== accepted.head) {
        throw new Error(
          `production publish of noctalia.app refused: HEAD moved from ${accepted.head} to ${recheck.head} between the guard and the upload. There is no override.`
        );
      }
      const head = readHead();
      if (head !== accepted.head) {
        throw new Error(
          `production publish of noctalia.app refused: HEAD is ${head}, not the guarded ${accepted.head}. There is no override.`
        );
      }
      if (recheck.siteArtifact !== accepted.siteArtifact)
        throw new Error('The verified site artifact changed before upload.');
      checkStage(staging.deployDir, accepted.siteArtifact);
      log(recheck.message);
      commitHash = accepted.head;
    } else {
      commitHash = readHead();
    }
    const wranglerArgs = buildWranglerDeployArgs(config, target, staging.deployDir, commitHash);
    runCommand('npx', wranglerArgs);
  } finally {
    staging.cleanup();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[docs-deploy] Failed: ${error.message || error}`);
    process.exit(1);
  });
}

module.exports = {
  assertPreviewBranch,
  buildWranglerDeployArgs,
  loadCloudflarePagesConfig,
  main,
  parseTarget,
  readHeadCommit,
};
