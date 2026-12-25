const fs = require('fs');
const childProcess = require('node:child_process');
const path = require('path');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function writeJson(filePath, value) {
  ensureDir(path.dirname(filePath));
  fs.writeFileSync(filePath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

function walkFiles(dirPath, predicate = null) {
  if (!fs.existsSync(dirPath)) return [];

  const files = [];
  const stack = [dirPath];

  while (stack.length > 0) {
    const current = stack.pop();
    const entries = fs.readdirSync(current, { withFileTypes: true });

    for (const entry of entries) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        stack.push(entryPath);
        continue;
      }

      if (!entry.isFile()) continue;
      if (predicate && !predicate(entryPath)) continue;
      files.push(entryPath);
    }
  }

  return files.sort((a, b) => a.localeCompare(b));
}

function toPosix(value) {
  return String(value).split(path.sep).join('/');
}

function parseSourceDocument(raw, filePath = '<inline>') {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) {
    throw new Error(`Invalid source document front matter in ${filePath}`);
  }

  let meta;
  try {
    meta = JSON.parse(match[1]);
  } catch (error) {
    throw new Error(`Invalid JSON front matter in ${filePath}: ${error.message}`);
  }

  return {
    meta,
    body: match[2],
  };
}

function readSourceDocument(filePath) {
  return parseSourceDocument(fs.readFileSync(filePath, 'utf8'), filePath);
}

function writeSourceDocument(filePath, meta, body) {
  ensureDir(path.dirname(filePath));
  const payload = `---\n${JSON.stringify(meta, null, 2)}\n---\n${body}`;
  fs.writeFileSync(filePath, payload, 'utf8');
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Node's COPYFILE_FICLONE can silently copy every byte on macOS. Batch
// /bin/cp -c into a private directory on the destination volume instead.
// Each callback gets an independent file it may rename, or null to use the
// portable path. Never hard-link the input, even for immutable media.
function withClones(items, parent, visit) {
  if (!items.length) return;
  if (process.platform !== 'darwin') {
    for (const item of items) visit(item, null);
    return;
  }
  const batch = new Map();
  let bytes = 0;
  function flush() {
    const staging = fs.mkdtempSync(path.join(parent, '.media-copies-'));
    try {
      const sources = [...batch.values()].map(item => path.resolve(item.source));
      const { status } = childProcess.spawnSync('/bin/cp', ['-c', ...sources, path.resolve(staging)], { stdio: 'ignore' });
      // Some filesystems fold case and Unicode. Refuse an incomplete batch.
      const ok = status === 0 && fs.readdirSync(staging).length === batch.size;
      for (const item of batch.values()) {
        visit(item, ok ? path.join(staging, path.basename(item.source)) : null);
      }
    } finally {
      fs.rmSync(staging, { recursive: true, force: true });
    }
    batch.clear();
    bytes = 0;
  }
  for (const item of items) {
    const name = path.basename(item.source).normalize('NFD').toLowerCase();
    const length = Buffer.byteLength(path.resolve(item.source)) + 1;
    if (batch.size && (batch.has(name) || bytes + length > 64 * 1024)) flush();
    batch.set(name, item);
    bytes += length;
  }
  flush();
}

function copyFiles(items, targetDir) {
  if (!items.length) return;
  ensureDir(targetDir);
  withClones(items, targetDir, ({ source, target }, clone) => {
    ensureDir(path.dirname(target));
    if (clone) fs.renameSync(clone, target);
    else {
      const previous = fs.lstatSync(target, { throwIfNoEntry: false });
      if (previous?.isSymbolicLink() || previous?.nlink > 1) {
        const staging = fs.mkdtempSync(path.join(path.dirname(target), '.media-copy-'));
        const tmp = path.join(staging, 'file');
        try {
          fs.copyFileSync(source, tmp, fs.constants.COPYFILE_FICLONE);
          fs.renameSync(tmp, target);
        } finally { fs.rmSync(staging, { recursive: true, force: true }); }
      } else fs.copyFileSync(source, target, fs.constants.COPYFILE_FICLONE);
    }
  });
}

function copyFile(source, target) {
  copyFiles([{ source, target }], path.dirname(target));
}

// Only for a fresh, private destination under the caller's staging root.
// Unlike copyDir, preserve empty directories and copy the entire artifact.
function copyArtifact(source, target) {
  if (process.platform === 'darwin' && !fs.existsSync(target)) {
    const staging = fs.mkdtempSync(path.join(path.dirname(target), '.artifact-'));
    const clone = path.join(staging, 'tree');
    try {
      const { status } = childProcess.spawnSync('/bin/cp', ['-cR', path.resolve(source), path.resolve(clone)], { stdio: 'ignore' });
      if (status === 0) return fs.renameSync(clone, target);
    } finally { fs.rmSync(staging, { recursive: true, force: true }); }
  }
  fs.cpSync(source, target, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
}

function copyDir(sourceDir, targetDir) {
  if (!fs.existsSync(sourceDir)) return;

  const files = walkFiles(sourceDir);
  const pending = [];
  for (const filePath of files) {
    const relativePath = path.relative(sourceDir, filePath);
    const targetPath = path.join(targetDir, relativePath);
    // rsync-style freshness check: docs-src/static weighs hundreds of MiB,
    // so unconditional copies dominate repeated builds for no benefit.
    if (fs.existsSync(targetPath)) {
      const sourceStat = fs.statSync(filePath);
      const targetStat = fs.lstatSync(targetPath);
      // A newer image may still be a same-length edit to the generated tree.
      if (
        targetStat.isFile() && targetStat.nlink === 1 &&
        targetStat.size === sourceStat.size &&
        targetStat.mtimeMs >= sourceStat.mtimeMs &&
        (!relativePath.startsWith('img' + path.sep) || fs.readFileSync(filePath).equals(fs.readFileSync(targetPath)))
      ) {
        continue;
      }
    }
    pending.push({ source: filePath, target: targetPath });
  }
  copyFiles(pending, targetDir);
}

function normalizePrettyPath(urlPath) {
  let next = String(urlPath || '')
    .replace(/index\.html$/, '')
    .replace(/\.html$/, '')
    .replace(/\\/g, '/')
    .replace(/\/+/g, '/');

  if (!next.startsWith('/')) next = `/${next}`;
  if (next === '/index') next = '/';

  return next;
}

module.exports = {
  copyArtifact,
  copyFiles,
  withClones,
  copyDir,
  copyFile,
  ensureDir,
  escapeHtml,
  normalizePrettyPath,
  parseSourceDocument,
  readJson,
  readSourceDocument,
  toPosix,
  walkFiles,
  writeJson,
  writeSourceDocument,
};
