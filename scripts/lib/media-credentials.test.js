const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { mediaCredentials } = require('./media-credentials');

const config = { accountId: 'a'.repeat(32), bucket: 'noctalia-site-media' };
const pair = { accessKeyId: 'sample-id', secretAccessKey: 'sample-secret' };
const profile = { ...config, auth: 'keychain', vault: 'b'.repeat(26), document: 'c'.repeat(26) };
const op = '/opt/homebrew/bin/op';
const script = path.resolve(__dirname, '../site-media.js');

describe('R2 upload credentials', () => {
  let home, file, run, options;
  beforeEach(() => {
    home = fs.mkdtempSync(path.join(os.tmpdir(), 'media-op-'));
    file = path.join(home, '.config/noctalia/r2-1password.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(profile));
    run = jest.fn(() => ({ status: 0, stdout: JSON.stringify(pair) }));
    options = { home, run, platform: 'darwin', env: { OP_CONNECT_HOST: 'untrusted.invalid', OP_DEBUG: 'true' },
      exists: target => target === op || fs.existsSync(target) };
  });
  afterEach(() => fs.rmSync(home, { recursive: true, force: true }));

  it('uses the pinned document once with a signed CLI and no inherited credentials or debug flags', () => {
    expect(mediaCredentials(config, options)).toEqual(pair);
    expect(run).toHaveBeenCalledTimes(2);
    expect(run.mock.calls[0][0]).toBe('/usr/bin/codesign');
    expect(run.mock.calls[0][1].at(-1)).toBe(op);
    const [program, args, settings] = run.mock.calls[1];
    expect(program).toBe('/bin/sh');
    expect(args[1]).toContain('/usr/bin/security find-generic-password');
    expect(args.slice(3)).toEqual([op, 'document', 'get', profile.document, '--vault', profile.vault, '--cache=false']);
    expect(settings.env).toEqual({ HOME: home, PATH: '/usr/bin:/bin', OP_BIOMETRIC_UNLOCK_ENABLED: 'false' });
    expect(settings.stdio).toEqual(['ignore', 'pipe', 'ignore']);
    expect(JSON.stringify(run.mock.calls)).not.toContain(pair.secretAccessKey);
  });

  it('uses the desktop only if selected explicitly', () => {
    fs.writeFileSync(file, JSON.stringify({ ...profile, auth: 'desktop' }));
    expect(mediaCredentials(config, options)).toEqual(pair);
    expect(run.mock.calls[1][0]).toBe(op);
  });

  it('passes a synthetic token only to the document reader and stops on a failed lookup', () => {
    if (process.platform === 'win32') return;
    const reader = path.join(home, 'reader');
    fs.writeFileSync(reader, `#!/bin/sh
test "$OP_SERVICE_ACCOUNT_TOKEN" = "sample token" || exit 1
test "$1" = document && test "$2" = get && test "$3" = "${profile.document}" || exit 2
test "$4" = --vault && test "$5" = "${profile.vault}" && test "$6" = --cache=false || exit 3
printf '%s' '${JSON.stringify(pair)}'
`, { mode: 0o700 });
    const simulate = lookup => (command, args, settings) => {
      if (command === '/usr/bin/codesign') return { status: 0 };
      // Only run the fixed shell logic. Never touch the actual Keychain or vault.
      const body = args[1].replace(/\/usr\/bin\/security [^\n)]+/, lookup);
      if (body.includes('security') || args[3] !== op) throw new Error('Unexpected credential invocation');
      return spawnSync(command, ['-c', body, args[2], reader, ...args.slice(4)], settings);
    };
    expect(mediaCredentials(config, { ...options, run: simulate("printf 'sample token'") })).toEqual(pair);
    expect(() => mediaCredentials(config, { ...options, run: simulate("printf 'sample token'; exit 1") })).toThrow('Could not read');
  });

  it('rejects a mismatched account, bucket, malformed IDs and missing profiles before invoking anything', () => {
    for (const change of [{ accountId: 'd'.repeat(32) }, { bucket: 'another-bucket' },
      { vault: '--debug' }, { document: 'bad-id' }, { auth: 'invalid' }]) {
      fs.writeFileSync(file, JSON.stringify({ ...profile, ...change }));
      expect(() => mediaCredentials(config, options)).toThrow('does not match');
    }
    fs.unlinkSync(file);
    expect(() => mediaCredentials(config, options)).toThrow('Configure 1Password');
    expect(run).not.toHaveBeenCalled();
  });

  it('stops before accessing the Keychain if signature verification fails', () => {
    run.mockReturnValueOnce({ status: 1 });
    expect(() => mediaCredentials(config, options)).toThrow('signed 1Password CLI');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each([{ status: 1, stderr: pair.secretAccessKey }, { status: null, error: new Error(pair.secretAccessKey) },
    { status: 0, stdout: 'malformed-' + pair.secretAccessKey }, { status: 0, stdout: JSON.stringify({ secretAccessKey: pair.secretAccessKey }) }])(
    'does not relay provider output or retry with a different source on error %#', failure => {
      run.mockReturnValueOnce({ status: 0 }).mockReturnValueOnce(failure);
      expect(() => mediaCredentials(config, options)).toThrow(/^Could not read the R2 document from 1Password\. Check access, document and expiration\.$/);
      expect(run).toHaveBeenCalledTimes(2);
    });

  it('preserves explicit sources, keeps only the two fields and never mixes partial pairs', () => {
    fs.writeFileSync(file, JSON.stringify({ ...pair, unrelated: true }));
    const env = { R2_ACCESS_KEY_ID: 'env-id', R2_SECRET_ACCESS_KEY: 'env-secret' };
    expect(mediaCredentials(config, { ...options, env: { ...env, NOCTALIA_MEDIA_CREDENTIALS: file } })).toEqual(pair);
    expect(mediaCredentials(config, { ...options, env })).toEqual({ accessKeyId: 'env-id', secretAccessKey: 'env-secret' });
    expect(() => mediaCredentials(config, { ...options, env: { R2_ACCESS_KEY_ID: 'env-id' } })).toThrow('complete');
    expect(run).not.toHaveBeenCalled();
  });

  it('checks a synthetic pair via the real CLI without printing it or echoing invalid JSON', () => {
    const check = () => spawnSync(process.execPath, [script, 'credentials-check'], {
      env: { HOME: home, NOCTALIA_MEDIA_CREDENTIALS: file }, encoding: 'utf8',
    });
    fs.writeFileSync(file, JSON.stringify(pair));
    const success = check();
    expect(success.status).toBe(0);
    expect(success.stdout).toContain('No R2 request sent');
    fs.writeFileSync(file, pair.secretAccessKey);
    const failure = check();
    expect(failure.status).toBe(1);
    expect(failure.stderr).toContain('Cannot read media credential configuration');
    for (const result of [success, failure]) {
      expect(result.stdout + result.stderr).not.toContain(pair.secretAccessKey);
      expect(result.stdout + result.stderr).not.toContain(pair.accessKeyId);
    }
  });
});
