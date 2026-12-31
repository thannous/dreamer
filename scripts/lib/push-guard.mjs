// What a push must never send: a secret, a private file or an oversized one
// cannot be taken back once it is on GitHub. scripts/verify-pr.mjs applies these
// rules to the files of a change, and to every commit a push sends.
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_SCANNED_BYTES = 2 * 1024 * 1024;

const PRIVATE_NAME = /^(?:\.env(?:\..+)?|CLAUDE\.local\.md|settings\.local\.json|id_rsa|id_ed25519|service-account.*\.json|.*\.(?:pem|p8|p12|pfx|jks|keystore))$/;
const ENV_EXAMPLE = /^\.env(?:\..+)?\.example$|^\.env\.(?:sample|template)$/;
// Tracked runtime profiles: EXPO_PUBLIC_* values and publishable keys only.
const PUBLIC_PROFILES = new Set(['.env.lucid', '.env.lucid.mock', '.env.lucid.teststore', '.env.mock', '.env.playstore', '.env.teststore']);
// PEM parsers that strip the header of a key read from the environment.
const NAMES_A_KEY_HEADER = new Set(['supabase/functions/api/lib/appleTokenRevoke.ts', 'supabase/functions/api/lib/playIntegrity.ts']);

const SECRETS = [
  { name: 'private key', pattern: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'AWS access key', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', pattern: /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{60,}\b/ },
  { name: 'Slack token', pattern: /\bxox[abprs]-[A-Za-z0-9-]{10,}/ },
  { name: 'Stripe live key', pattern: /\b(?:sk|rk)_live_[A-Za-z0-9]{20,}/ },
  { name: 'Anthropic key', pattern: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI key', pattern: /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}/ },
];

const megabytes = (bytes) => (bytes / 1024 / 1024).toFixed(1);

/** Why a file may not leave the machine, from its path and size; null when it may. */
export function refusedFile(file, size) {
  if (PRIVATE_NAME.test(path.posix.basename(file)) && !ENV_EXAMPLE.test(path.posix.basename(file)) && !PUBLIC_PROFILES.has(file)) {
    return 'forbidden file (secrets and keys stay out of git)';
  }
  if (size > MAX_FILE_BYTES) return `${megabytes(size)} MB, over the ${megabytes(MAX_FILE_BYTES)} MB limit`;
  return null;
}

/** Whether the content of a file is worth reading for a secret. */
export const isScanned = (file, size) => size <= MAX_SCANNED_BYTES && !NAMES_A_KEY_HEADER.has(file);

/** The kind of secret a text holds, or null. */
export function secretIn(text) {
  if (text.includes('\0')) return null;
  return SECRETS.find(({ pattern }) => pattern.test(text))?.name ?? null;
}

const gitInput = (root, args, input) => spawnSync('git', args, { cwd: root, input, maxBuffer: 512 * 1024 * 1024 });

/** Sizes of blobs by id; null when git does not answer for every one of them. */
export function blobSizes(root, objects, run = gitInput) {
  const result = run(root, ['cat-file', '--batch-check'], `${objects.join('\n')}\n`);
  if (result.error || result.status !== 0) return null;
  const sizes = new Map();
  for (const line of result.stdout.toString('utf8').split('\n').filter(Boolean)) {
    const match = /^([0-9a-f]+) blob (\d+)$/.exec(line);
    if (!match) return null;
    sizes.set(match[1], Number(match[2]));
  }
  return objects.every((object) => sizes.has(object)) ? sizes : null;
}

/** Texts of blobs by id; null when git does not answer for every one of them. */
export function blobTexts(root, objects, run = gitInput) {
  const result = run(root, ['cat-file', '--batch'], `${objects.join('\n')}\n`);
  if (result.error || result.status !== 0) return null;
  const texts = new Map();
  let offset = 0;
  for (const object of objects) {
    // "<object> blob <size>", then the content and a newline.
    const newline = result.stdout.indexOf(0x0a, offset);
    const match = newline < 0 ? null : /^([0-9a-f]+) blob (\d+)$/.exec(result.stdout.subarray(offset, newline).toString('utf8'));
    const end = match ? newline + 1 + Number(match[2]) : -1;
    if (match?.[1] !== object || result.stdout[end] !== 0x0a) return null;
    texts.set(object, result.stdout.subarray(newline + 1, end).toString('utf8'));
    offset = end + 1;
  }
  return texts;
}

/**
 * Every file version the commits of a push add or change, a merge counted
 * against its first parent: a key added then removed within one push still
 * travels in its history.
 */
function pushedVersions(git, sha, remote) {
  const tokens = git(['log', '--no-renames', '--diff-filter=AMT', '--raw', '--no-abbrev', '--format=', '-z', '-m', '--first-parent',
    '--max-count=300', sha, '--not', `--remotes=${remote}`]).split('\0');
  const versions = new Map();
  for (let index = 0; index + 1 < tokens.length; index += 1) {
    const meta = tokens[index].trimStart();
    if (!meta.startsWith(':')) continue;
    const [, mode, , object] = meta.split(' ');
    const file = tokens[index += 1];
    // A submodule entry names a commit of another repository, not a file.
    if (mode !== '160000') versions.set(`${object} ${file}`, { file, object });
  }
  return [...versions.values()];
}

/** The problems of the commits a push sends. A guard that cannot read them is one. */
export function guardCommit({ root, git, sha, remote, run }) {
  const versions = pushedVersions(git, sha, remote);
  if (!versions.length) return [];
  const sizes = blobSizes(root, [...new Set(versions.map(({ object }) => object))], run);
  if (!sizes) return [`git could not size the ${versions.length} pushed files, so none was checked`];
  const scanned = versions.filter(({ file, object }) => !refusedFile(file, sizes.get(object)) && isScanned(file, sizes.get(object)));
  const texts = scanned.length ? blobTexts(root, [...new Set(scanned.map(({ object }) => object))], run) : new Map();
  if (!texts) return [`git could not read the ${scanned.length} pushed files, so the secret scan did not run`];

  const last = new Map(git(['ls-tree', '-r', '-z', '--full-tree', sha]).split('\0').filter(Boolean)
    .map((line) => [line.slice(line.indexOf('\t') + 1), line.slice(0, line.indexOf('\t')).split(' ')[2]]));
  return [...new Set(versions.flatMap(({ file, object }) => {
    const secret = texts.has(object) && isScanned(file, sizes.get(object)) ? secretIn(texts.get(object)) : null;
    const problem = refusedFile(file, sizes.get(object)) ?? (secret && `looks like it holds a secret (${secret})`);
    if (!problem) return [];
    return [`${file}: ${problem}${last.get(file) === object ? '' : ' (in an earlier pushed commit: a later commit does not remove it from the history)'}`];
  }))];
}
