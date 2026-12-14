// Final step of the local benchmark archiver. The archiver records the directory
// identities in revisions.json before copying evidence, closes the campaign,
// then calls this script with the completed output directory. Never scan slots.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const run = (cmd, args) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 128 * 1024 ** 2 });
const git = (cwd, ...args) => run('git', ['--no-optional-locks', '-C', cwd, ...args]).trimEnd();
const json = file => JSON.parse(readFileSync(file, 'utf8'));
const digest = file => createHash('sha256').update(readFileSync(file)).digest('hex');
function requireSafe(ok, reason) {
  if (!ok) throw new Error(reason);
}

function directory(path, id) {
  const stat = lstatSync(path);
  requireSafe(stat.isDirectory() && realpathSync(path) === path &&
    stat.dev === id.device && stat.ino === id.inode, 'directory replaced');
}

function manifest(folder) {
  const receipt = json(join(folder, '.storage-guard-run.json'));
  requireSafe(receipt.repository === 'noctalia' && receipt.state === 'completed' &&
    receipt.run_path === folder, 'archive not closed');
  directory(folder, receipt.directory_identity);
  const files = new Map();
  for (const line of readFileSync(join(folder, 'SHA256SUMS'), 'utf8').trimEnd().split('\n')) {
    const [, hash, name] = /^([0-9a-f]{64})  (.+)$/.exec(line) ?? [];
    const file = folder + sep + name;
    requireSafe(hash && !files.has(name) && resolve(file) === file && realpathSync(file) === file &&
      digest(file) === hash, 'archive checksum mismatch');
    files.set(name, hash);
  }
  requireSafe(files.has('revisions.json'), 'unverified index');
  return files;
}

// Both open files and a process using the checkout as an argument indicate use.
// A failed process inventory must leave the copy in place.
function inUse(dir) {
  const paths = run('lsof', ['-nP', '-Fn']) + '\n' + run('ps', ['-A', '-o', 'command=']);
  requireSafe(paths.includes('\nn/'), 'cannot inspect open files');
  return paths.includes(dir.replace(/^\/private\/var\//, '/var/'));
}

function checkEvidence(dir, tmp, archived) {
  function check(file, name) {
    requireSafe(realpathSync(file) === file && digest(file) === archived(name), 'evidence not archived');
  }
  function visit(path, name) {
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return;
    if (stat.isDirectory()) {
      for (const entry of readdirSync(path)) visit(join(path, entry), name + '/' + entry);
    } else {
      requireSafe(stat.isFile(), 'unexpected evidence type');
      check(path, name);
    }
  }
  for (const root of ['tools/e2e/.e2e', 'test-results', 'playwright-report', 'artifacts', '.docs-build-state.json', 'docs/version.txt']) {
    visit(join(dir, root), root);
  }
  for (const file of readdirSync(tmp)) {
    if (/^(parallel|collection|config|publish)-.*\.json$/.test(file)) check(join(tmp, file), 'receipts/' + file);
    else requireSafe(/^(node-compile-cache|event-log-\d+|metro-cache|metro-file-map-expo-[a-f0-9-]+|jest_dx|atlas-tools-[\w-]+|[a-f0-9]{32}|parallel-[a-f0-9]{16}(\.cjs)?)$/.test(file), 'unknown temporary file');
  }
}

function generatedFiles(dir, archived) {
  const status = git(dir, 'status', '--porcelain', '--ignored', '--untracked-files=normal').split('\n').filter(Boolean);
  for (const line of status.filter(s => s.startsWith('!! '))) {
    requireSafe(/^(?:(?:(?:apps\/(?:meditation|site)|tools\/(?:e2e|expo-agent)|supabase\/functions|doc_web_interne\/docs)\/)?node_modules\/|\.expo\/|\.cache\/|expo-env\.d\.ts|\.docs-build-state\.json|docs\/|docs-src\/static\/img\/.+|tools\/e2e\/\.e2e\/|test-results\/|playwright-report\/|artifacts\/)$/.test(line.slice(3)), 'unexpected ignored files');
  }
  const changes = status.filter(s => !s.startsWith('!! '));
  if (!changes.length) return { restore: [] };
  const fixture = ['tools/e2e/decision-verdict.mjs', 'tools/e2e/zones.mjs'];
  if (changes.join('\n') === fixture.map(f => ' M ' + f).join('\n')) {
    const patch = execFileSync('git', ['-C', dir, 'diff', '--binary', '--', ...fixture]);
    requireSafe(createHash('sha256').update(patch).digest('hex') === archived('fixture.patch'), 'fixture changed');
    return { restore: fixture };
  }
  const prefix = 'docs-src/static/js/experience/';
  const main = prefix + 'experience.js';
  const removed = changes.find(s => s.startsWith(' D '))?.slice(3);
  const added = changes.find(s => s.startsWith('?? '))?.slice(3);
  const bundle = /^docs-src\/static\/js\/experience\/lenis-[\w-]+\.js$/;
  requireSafe(changes.length === 3 && changes.includes(' M ' + main) && bundle.test(removed) && bundle.test(added)
    && archived('.docs-build-state.json') && json(join(dir, '.docs-build-state.json')).status === 'ready', 'unrelated changes');
  for (const file of [main, added]) {
    const source = join(dir, file);
    const output = join(dir, 'docs/js/experience', basename(file));
    requireSafe(realpathSync(source) === source && realpathSync(output) === output && digest(source) === digest(output)
      && digest(source) === archived('generated/' + basename(file)), 'bundle changed');
  }
  return { restore: [main, removed], added };
}

export function retireVerifiedCopies(repo, folder, busy = inUse) {
  const base = join(realpathSync(tmpdir()), 'verify-local');
  requireSafe(dirname(folder) === join(repo, 'outputs') && basename(folder) !== '', 'unexpected archive path');
  const files = manifest(folder);
  for (const [name, record] of Object.entries(json(join(folder, 'revisions.json')))) {
    const { cwd: dir, sha, status, copy, cache } = record;
    const tmp = dir + '.tmp';
    const archived = path => files.get(name + '/' + path);
    requireSafe(/^[\w-]+$/.test(name) && dirname(dir) === base && /^noctalia-(?:[a-f0-9]{6}-)?(?:[0-3]|[a-f0-9]{6})$/.test(basename(dir))
      && /^[a-f0-9]{40}$/.test(sha) && archived('measurement.log'), 'invalid measurement');
    const log = readFileSync(join(folder, name, 'measurement.log'), 'utf8').trimEnd();
    const result = JSON.parse(log.split('\n').at(-1));
    const kept = [dir, dir.replace(/^\/private\/var\//, '/var/')].some(path => log.includes('isolated copy kept at ' + path + '.'));
    requireSafe(result.name === name && Number.isInteger(status) && result.status === status &&
      log.includes(sha) && kept, 'unfinished measurement');
    if (!existsSync(dir) && !existsSync(tmp)) continue;
    const check = () => {
      directory(dir, copy);
      directory(tmp, cache);
      requireSafe(!lstatSync(dir + '.owner', { throwIfNoEntry: false }) &&
        git(repo, 'worktree', 'list', '--porcelain').split('\n\n').includes('worktree ' + dir + '\nHEAD ' + sha + '\ndetached')
        && git(dir, 'rev-parse', 'HEAD') === sha && !git(dir, 'diff', '--cached', '--name-only'), 'active, locked or changed worktree');
    };
    check();
    requireSafe(!busy(dir), 'copy in use');
    checkEvidence(dir, tmp, archived);
    const { restore, added } = generatedFiles(dir, archived);
    check();
    if (!git(repo, 'for-each-ref', '--contains', sha, '--format=%(refname)')) {
      git(repo, 'branch', 'archive/' + new Date().toISOString().slice(0, 10) + '/' + basename(dir) + '-' + sha.slice(0, 12), sha);
    }
    if (restore.length) git(dir, 'restore', '--worktree', '--', ...restore);
    if (added) unlinkSync(join(dir, added));
    requireSafe(!git(dir, 'status', '--porcelain'), 'worktree not clean');
    check();
    git(repo, 'worktree', 'remove', dir);
    directory(tmp, cache);
    rmSync(tmp, { recursive: true });
    console.log('Retired', name, basename(dir));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const repo = dirname(realpathSync(git(process.cwd(), 'rev-parse', '--path-format=absolute', '--git-common-dir')));
  retireVerifiedCopies(repo, resolve(process.argv[2]));
}
