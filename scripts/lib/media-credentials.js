'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const BUCKET = 'noctalia-site-media';
const SIGNATURE = 'anchor apple generic and identifier "com.1password.op" and certificate leaf[subject.OU] = "2BUA8C4S2C"';
// Keep the service token out of Node, the shell arguments and the parent environment.
// The shell receives only fixed commands and validated identifiers as positional arguments.
const WITH_KEYCHAIN = `set -eu
OP_SERVICE_ACCOUNT_TOKEN=$(/usr/bin/security find-generic-password -s app.noctalia.media.1password -a noctalia-site-media -w)
test -n "$OP_SERVICE_ACCOUNT_TOKEN"
export OP_SERVICE_ACCOUNT_TOKEN
exec "$@"`;

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { throw new Error('Cannot read media credential configuration. Check the file and JSON format.'); }
}

function validated(value) {
  const { accessKeyId, secretAccessKey } = value ?? {};
  if (![accessKeyId, secretAccessKey].every(field => typeof field === 'string' && /^\S+$/.test(field))) {
    throw new Error('A complete bucket-scoped R2 Object Read & Write key is required');
  }
  return { accessKeyId, secretAccessKey };
}

function from1Password(config, { home, platform, run, exists }) {
  const file = path.join(home, '.config/noctalia/r2-1password.json');
  if (platform !== 'darwin' || !exists(file)) {
    throw new Error('Configure 1Password for R2 or provide explicit media credentials. See site-media-storage.md.');
  }
  const settings = readJson(file);
  if (config.bucket !== BUCKET || settings?.bucket !== BUCKET || settings.accountId !== config.accountId ||
      !/^[a-f0-9]{32}$/.test(config.accountId) || !['keychain', 'desktop'].includes(settings.auth) ||
      ![settings.vault, settings.document].every(id => typeof id === 'string' && /^[a-z2-7]{26}$/.test(id))) {
    throw new Error('1Password configuration does not match the Noctalia R2 destination or document.');
  }
  const op = ['/opt/homebrew/bin/op', '/usr/local/bin/op'].find(exists);
  const options = {
    env: { HOME: home, PATH: '/usr/bin:/bin' },
    stdio: ['ignore', 'pipe', 'ignore'], timeout: 60000, maxBuffer: 16384, encoding: 'utf8',
  };
  if (!op || run('/usr/bin/codesign', ['--verify', '--strict', '-R=' + SIGNATURE, op], options).status !== 0) {
    throw new Error('The signed 1Password CLI is required for R2.');
  }
  const args = ['document', 'get', settings.document, '--vault', settings.vault, '--cache=false'];
  const service = settings.auth === 'keychain';
  const result = service
    ? run('/bin/sh', ['-c', WITH_KEYCHAIN, 'noctalia-r2', op, ...args],
      { ...options, env: { ...options.env, OP_BIOMETRIC_UNLOCK_ENABLED: 'false' } })
    : run(op, args, options);
  // Never relay a CLI diagnostic or a JSON parse error. Both can contain secrets.
  if (result.status === 0 && !result.error) {
    try { return validated(JSON.parse(result.stdout)); } catch { /* report a fixed message below */ }
  }
  throw new Error('Could not read the R2 document from 1Password. Check access, document and expiration.');
}

function mediaCredentials(config, { env = process.env, home = os.homedir(), platform = process.platform,
  run = spawnSync, exists = fs.existsSync } = {}) {
  if (env.NOCTALIA_MEDIA_CREDENTIALS) return validated(readJson(env.NOCTALIA_MEDIA_CREDENTIALS));
  if (env.R2_ACCESS_KEY_ID !== undefined || env.R2_SECRET_ACCESS_KEY !== undefined) {
    return validated({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY });
  }
  return from1Password(config, { home, platform, run, exists });
}

module.exports = { mediaCredentials };
