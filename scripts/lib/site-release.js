'use strict';

const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { copyArtifact } = require('./docs-source-utils');
const { assertDeployStaging } = require('./docs-deploy-staging');

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

// Include names as well as bytes. Never follow links out of the verified tree.
// Same ordering and paths as the site's TesterArmy servedOutputs snapshot.
function directoryDigest(directory, prefix = '') {
  const files = Object.create(null);
  function visit(dir, relative) {
    if (!fs.lstatSync(dir).isDirectory()) throw new Error('Expected a real directory: ' + dir);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      const name = relative + entry.name;
      if (entry.isDirectory()) visit(file, name + '/');
      else if (entry.isFile()) files[name] = hash(fs.readFileSync(file));
      else throw new Error('Unexpected non-file in site artifact: ' + name);
    }
  }
  visit(directory, prefix);
  return hash(JSON.stringify(Object.fromEntries(Object.keys(files).sort().map(name => [name, files[name]]))));
}

function verifyStage(deployDir, digest) {
  if (!/^[0-9a-f]{64}$/.test(digest) || directoryDigest(deployDir) !== digest)
    throw new Error('Site artifact differs from the release proof. Run npm run verify:release:site again.');
  assertDeployStaging(deployDir);
}

// Only the public files already checked by docs:check. Keep a single slot in
// this checkout and give each upload a private copy, even on concurrent runs.
function stagePath(root) {
  return path.join(root, '.cache', 'noctalia-site-release');
}

function retainStage(root, source, digest) {
  verifyStage(source, digest);
  const target = stagePath(root);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const slot = fs.mkdtempSync(target + '-');
  try {
    copyArtifact(source, path.join(slot, 'public'));
    verifyStage(path.join(slot, 'public'), digest);
    // Only retire a previous slot owned by this command.
    if (fs.existsSync(target)) {
      if (!fs.existsSync(path.join(target, '.verified-site'))) throw new Error('Unrecognised site cache');
      fs.renameSync(target, path.join(slot, 'old'));
    }
    const next = path.join(slot, 'next');
    fs.mkdirSync(next);
    fs.writeFileSync(path.join(next, '.verified-site'), digest);
    fs.renameSync(path.join(slot, 'public'), path.join(next, 'public'));
    fs.renameSync(next, target);
  } finally {
    fs.rmSync(slot, { recursive: true, force: true });
  }
}

function openStage(digest, root = path.resolve(__dirname, '../..')) {
  const source = path.join(stagePath(root), 'public');
  if (!fs.existsSync(source)) throw new Error('Missing site artifact. Run npm run verify:release:site in this checkout.');
  verifyStage(source, digest);
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-publish-'));
  const deployDir = path.join(tempRoot, 'public');
  const cleanup = () => fs.rmSync(tempRoot, { recursive: true, force: true });
  try {
    copyArtifact(source, deployDir);
    verifyStage(deployDir, digest);
    return { deployDir, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

function pad(number) {
  return String(number).padStart(2, '0');
}

function generateReleaseVersion(date = new Date()) {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    '-',
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

module.exports = { generateReleaseVersion, directoryDigest, retainStage, verifyStage, openStage };
