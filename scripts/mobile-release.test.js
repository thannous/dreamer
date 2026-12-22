'use strict';
/* global afterAll, afterEach, beforeAll, describe, expect, it */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { affects, bump, changeLevel, impliedLevel, markPublished, normalized, plan, prepare, verify, assertEasStoreBuildEnvironment, parseArgs, buildEnv, internalSubmitArgs, internalTarget, assertInternalBuild, assertBuildSource, assertClean, profileEnv, updateEnv, updateArgs, remoteEnv, assertNoEnvOverlap, assertUpdateTarget, assertUpdateSource, main } = require('./mobile-release');

const fixtures = [];
let baselineRoot = null;
const git = (root, ...args) => execFileSync('git', ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
function write(root, file, value) {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), typeof value === 'string' ? value : JSON.stringify(value));
}
function commit(root, message) {
  git(root, 'add', '.'); git(root, 'commit', '-m', message);
  return git(root, 'rev-parse', 'HEAD');
}
function buildBaseline() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-release-base-'));
  git(root, 'init', '-b', 'master');
  git(root, 'config', 'user.name', 'Release Test');
  git(root, 'config', 'user.email', 'test@example.invalid');
  fs.mkdirSync(path.join(root, 'empty-hooks'));
  git(root, 'config', 'core.hooksPath', path.join(root, 'empty-hooks'));
  git(root, 'config', 'commit.gpgsign', 'false');
  for (const prefix of ['', 'apps/meditation/']) {
    write(root, `${prefix}eas.json`, { cli: { appVersionSource: 'remote' }, build: { production: { autoIncrement: true }, 'lucid-production': { autoIncrement: true } } });
    write(root, `${prefix}package.json`, { version: '3.1.0', scripts: {} });
    write(root, `${prefix}app.json`, { expo: { version: '3.1.0', android: { versionCode: 68 } } });
    write(root, `${prefix}package-lock.json`, { version: '3.1.0', packages: { '': { version: '3.1.0' } } });
  }
  write(root, 'app/home.tsx', 'original');
  write(root, 'apps/lucid/core/lib/routine.ts', 'original');
  const base = commit(root, 'feat: baseline');
  write(root, 'release/mobile-versions.json', { schemaVersion: 1, apps: Object.fromEntries(['noctalia', 'lucid', 'meditation'].map(app => [app, { version: '3.1.0', sourceRef: base }])) });
  commit(root, 'chore: release baseline');
  git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
  return root;
}
function fixture() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mobile-release-'));
  fixtures.push(root);
  fs.cpSync(baselineRoot, root, { recursive: true });
  return root;
}
beforeAll(() => { baselineRoot = buildBaseline(); });
afterEach(() => fixtures.splice(0).forEach(root => fs.rmSync(root, { recursive: true, force: true })));
afterAll(() => { if (baselineRoot) fs.rmSync(baselineRoot, { recursive: true, force: true }); });

describe('synchronized build counters', () => {
  it('allows only build-counter drift for distribution, keeping source changes blocked', () => {
    const root = fixture();
    const file = path.join(root, 'app.json');
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    value.expo.android.versionCode = 82;
    value.expo.ios = { buildNumber: '11' };
    fs.writeFileSync(file, JSON.stringify(value));
    expect(() => assertClean(root, { allowBuildNumbers: true })).not.toThrow();
    expect(() => assertClean(root)).toThrow();
    value.expo.version = '3.5.0';
    fs.writeFileSync(file, JSON.stringify(value));
    expect(() => assertClean(root, { allowBuildNumbers: true })).toThrow();
  });
});

describe('semantic release policy', () => {
  it('preflights the exact build without writing and refuses mismatched evidence before any write', () => {
    const root = fixture();
    const ref = git(root, 'rev-parse', 'HEAD');
    const file = path.join(root, 'release/mobile-versions.json');
    const before = fs.readFileSync(file, 'utf8');
    const candidate = { app: 'noctalia', platform: 'ios', version: '3.1.0', build: '7', sourceRef: ref };
    const receipt = { ...candidate, channel: 'app-store', state: 'in-review' };
    const args = ['published', '--app', 'noctalia', '--ref', ref, '--evidence', 'receipt.json'];
    write(root, 'receipt.json', { candidate, receipt });
    expect(markPublished(root, 'noctalia', ref, parseArgs([...args, '--dry-run']))).toMatchObject({ eligible: true, dryRun: true });
    expect(() => main(['published', '--ref', ref, '--dry-run'], root)).toThrow('--evidence');
    expect(() => main([...args, '--platform', '--dry-run'], root)).toThrow('Use published');
    expect(() => main([...args, '--evidence'], root)).toThrow('--evidence');
    for (const flag of ['--ref', '--app', '--evidence']) {
      expect(() => main(['published', flag, '--dry-run', ...args.slice(1)], root)).toThrow(flag);
      expect(() => main([...args, flag], root)).toThrow(flag);
    }
    expect(() => main(['verify', '--evidence', 'receipt.json'], root)).toThrow('--evidence');
    expect(() => main([...args, '--app', 'lucid'], root)).toThrow('matching publication');
    for (const change of [{ build: '8' }, { channel: 'testflight' }, { state: 'uploaded' }]) {
      write(root, 'receipt.json', { candidate, receipt: { ...receipt, ...change } });
      expect(() => main(args, root)).toThrow('matching publication');
    }
    write(root, 'receipt.json', '{invalid sensitive input');
    expect(() => main(args, root)).toThrow('Invalid publication evidence JSON');
    expect(fs.readFileSync(file, 'utf8')).toBe(before);
  });

  it('uses explicit features and breaking markers, with a patch fallback', () => {
    expect(changeLevel('fix(audio): resume')).toBe('patch');
    expect(changeLevel('feat(lucid): new practice')).toBe('minor');
    expect(changeLevel('refactor!: remove old interface')).toBe('major');
    expect(changeLevel('fix: migrate\n\nBREAKING CHANGE: incompatible data')).toBe('major');
    expect(changeLevel('Update Expo patches (#183)')).toBe('patch');
    // Tooling scopes never make the app a feature or a breaking release.
    expect(changeLevel('feat(e2e): mark the error card for a journey')).toBe('patch');
    expect(changeLevel('feat(ci)!: new pipeline')).toBe('patch');
    expect(changeLevel('feat(docs): guide')).toBe('patch');
    expect(changeLevel('feat(release): stop a build without its keys')).toBe('minor');
    expect(changeLevel('feat(ios): widgets')).toBe('minor');
    expect(impliedLevel('3.8.0')).toBe('minor');
    expect(impliedLevel('3.7.1')).toBe('patch');
    expect(impliedLevel('4.0.0')).toBe('major');
    expect(bump('3.1.9', 'patch')).toBe('3.1.10');
    expect(bump('3.1.9', 'minor')).toBe('3.2.0');
    expect(bump('3.1.9', 'major')).toBe('4.0.0');
    expect(() => bump('3.1', 'patch')).toThrow();
  });
  it('routes app-specific and shared changes without counting docs or tests', () => {
    expect(affects('noctalia', 'apps/meditation/app/index.tsx')).toBe(false);
    expect(affects('meditation', 'apps/meditation/app/index.tsx')).toBe(true);
    expect(affects('lucid', 'apps/lucid/core/lib/routine.ts')).toBe(true);
    expect(affects('noctalia', 'apps/lucid/core/lib/routine.ts')).toBe(false);
    expect(affects('meditation', 'apps/lucid/core/lib/routine.ts')).toBe(false);
    expect(affects('noctalia', 'apps/dreamer/features/journal/storage/real.ts')).toBe(true);
    expect(affects('lucid', 'apps/dreamer/features/journal/storage/real.ts')).toBe(false);
    expect(affects('meditation', 'apps/dreamer/features/journal/storage/real.ts')).toBe(false);
    expect(affects('lucid', 'shared/storage/deviceStore.ts')).toBe(true);
    expect(affects('noctalia', 'shared/storage/deviceStore.ts')).toBe(true);
    expect(affects('lucid', 'app/home.tsx')).toBe(false);
    expect(affects('lucid', 'app/_layout.tsx')).toBe(true);
    expect(affects('lucid', 'components/ui/Button.tsx')).toBe(true);
    expect(affects('noctalia', 'components/ui/Button.tsx')).toBe(true);
    expect(affects('meditation', 'package-lock.json')).toBe(false);
    expect(affects('noctalia', 'patches/react-native-enriched-markdown+1.0.2.patch')).toBe(true);
    expect(affects('lucid', 'patches/react-native-enriched-markdown+1.0.2.patch')).toBe(true);
    expect(affects('meditation', 'patches/react-native-enriched-markdown+1.0.2.patch')).toBe(false);
    expect(affects('noctalia', 'lib/a.test.ts')).toBe(false);
    expect(affects('lucid', 'apps/lucid/README.md')).toBe(false);
    expect(affects('noctalia', 'docs-src/index.html')).toBe(false);
  });
  it('does not turn version-only commits into more releases', () => {
    expect(normalized('app.json', '{"expo":{"version":"3.1.0","android":{"versionCode":68}}}'))
      .toBe(normalized('app.json', '{"expo":{"version":"3.2.0","android":{"versionCode":69}}}'));
    expect(normalized('package.json', '{"version":"3.1.0","scripts":{"a":"b"}}'))
      .toBe(normalized('package.json', '{"version":"3.2.0","scripts":{"a":"b"}}'));
    expect(normalized('package.json', '{"version":"3.1.0","scripts":{}}'))
      .not.toBe(normalized('package.json', '{"version":"3.1.0","scripts":{"postinstall":"patch-native"}}'));
    expect(normalized('package.json', '{"version":"3.1.0","scripts":{}}'))
      .not.toBe(normalized('package.json', '{"version":"3.1.0","scripts":{"eas-build-pre-install":"node verify"}}'));
    expect(normalized('package.json', '{"version":"3.1.0","scripts":{}}'))
      .not.toBe(normalized('package.json', '{"version":"3.1.0","scripts":{"postprepare":"node patch-native"}}'));
    // A test or CI script is tooling, not the app.
    expect(normalized('package.json', '{"version":"3.1.0","scripts":{"test:e2e":"a"}}'))
      .toBe(normalized('package.json', '{"version":"3.1.0","scripts":{"test:e2e":"b","verify:pr":"c"}}'));
    expect(() => parseArgs(['plan', '--app', 'wrong'])).toThrow();
    expect(() => parseArgs(['plan', '--force'])).toThrow();
  });
});

describe('release planning against real Git histories', () => {
  it('ignores empty commits between relevant changes when planning and preparing', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'feature'); commit(root, 'feat: new home');
    git(root, 'commit', '--allow-empty', '-m', 'chore: no file changes');
    write(root, 'app/home.tsx', 'feature with fix'); commit(root, 'fix: polish home');

    const planned = plan(root, 'noctalia');
    expect(planned.next).toBe('3.2.0');
    expect(planned.reasons.map(reason => reason.subject)).toEqual(['fix: polish home', 'feat: new home']);
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(prepare(root, ['noctalia'])[0].next).toBe('3.2.0');
  });

  it('aggregates changes once, writes matching app/package/lock versions, and is idempotent after commit', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'feature'); commit(root, 'feat: new home');
    write(root, 'apps/lucid/core/lib/routine.ts', 'fix'); commit(root, 'fix(lucid): correct routine');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    const plans = prepare(root, ['noctalia', 'lucid', 'meditation']);
    expect(plans.map(p => p.next)).toEqual(['3.2.0', '3.1.1', '3.1.0']);
    expect(verify(root, 'noctalia').version).toBe('3.2.0');
    expect(verify(root, 'lucid').version).toBe('3.1.1');
    commit(root, 'chore(release): prepare versions');
    expect(plan(root, 'noctalia').level).toBe('none');
    expect(plan(root, 'lucid').level).toBe('none');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    prepare(root, ['noctalia', 'lucid']);
    expect(git(root, 'status', '--porcelain')).toBe('');
  });
  it('does not release a commit that only changes tooling scripts in package.json', () => {
    const root = fixture();
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    write(root, 'package.json', { ...pkg, scripts: { 'test:e2e': 'node e2e' } }); commit(root, 'feat(e2e): run journeys');
    expect(plan(root, 'noctalia').level).toBe('none');
    write(root, 'app/home.tsx', 'fix'); commit(root, 'fix: home');
    const planned = plan(root, 'noctalia');
    expect(planned.reasons.map(reason => reason.subject)).toEqual(['fix: home']);
  });
  it('keeps an unpublished version on the latest master until a change needs a higher number', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'feature'); commit(root, 'feat: new home');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(prepare(root, ['noctalia'])[0]).toMatchObject({ next: '3.2.0', action: 'bump' });
    const prepared = commit(root, 'chore(release): prepare 3.2.0');
    expect(JSON.parse(fs.readFileSync(path.join(root, 'release/mobile-versions.json'))).apps.noctalia.published).toBe(false);
    // Not on a Store yet: a fix and another feature stay in 3.2.0, which moves to the new head.
    write(root, 'app/home.tsx', 'feature fixed'); commit(root, 'fix: home');
    write(root, 'lib/extra.ts', 'more'); const head = commit(root, 'feat: more');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(plan(root, 'noctalia')).toMatchObject({ level: 'minor', action: 'pin', next: '3.2.0' });
    expect(prepare(root, ['noctalia'])[0].next).toBe('3.2.0');
    const state = JSON.parse(fs.readFileSync(path.join(root, 'release/mobile-versions.json')));
    expect(state.apps.noctalia).toMatchObject({ version: '3.2.0', sourceRef: head, published: false });
    expect(git(root, 'status', '--porcelain')).toBe('M release/mobile-versions.json');
    expect(verify(root, 'noctalia').version).toBe('3.2.0');
    expect(prepared).not.toBe(head);
    commit(root, 'chore(release): pin 3.2.0');
    expect(plan(root, 'noctalia').level).toBe('none');
    // A breaking change needs more than a minor number gives.
    write(root, 'app/home.tsx', 'breaking'); commit(root, 'feat!: new data');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(plan(root, 'noctalia')).toMatchObject({ action: 'bump', next: '4.0.0' });
  });
  it('raises an unpublished patch version when a feature arrives, and every version once published', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'fix'); commit(root, 'fix: home');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(prepare(root, ['noctalia'])[0].next).toBe('3.1.1');
    const shipped = commit(root, 'chore(release): prepare 3.1.1');
    write(root, 'lib/extra.ts', 'feature'); commit(root, 'feat: more');
    expect(plan(root, 'noctalia')).toMatchObject({ action: 'bump', next: '3.2.0' });
    git(root, 'reset', '--hard', 'HEAD~1');
    expect(() => markPublished(root, 'noctalia')).toThrow('--ref');
    expect(() => markPublished(root, 'noctalia', git(root, 'rev-parse', 'HEAD~1'))).toThrow('carries noctalia 3.1.0');
    expect(markPublished(root, 'noctalia', shipped)).toMatchObject({ version: '3.1.1', sourceRef: shipped, published: true });
    commit(root, 'chore(release): 3.1.1 is on the Store');
    write(root, 'app/home.tsx', 'second fix'); commit(root, 'fix: again');
    expect(plan(root, 'noctalia')).toMatchObject({ action: 'bump', next: '3.1.2', published: true });
  });
  it('counts every commit after the published build, even one a later pin already covered', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'feature'); commit(root, 'feat: home');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    prepare(root, ['noctalia']);
    const built = commit(root, 'chore(release): prepare 3.2.0');
    // While 3.2.0 waits in review, a feature lands and the version is pinned past the build.
    write(root, 'lib/extra.ts', 'feature F'); commit(root, 'feat: feature F');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(prepare(root, ['noctalia'])[0]).toMatchObject({ action: 'pin', next: '3.2.0' });
    commit(root, 'chore(release): pin 3.2.0');
    markPublished(root, 'noctalia', built);
    commit(root, 'chore(release): 3.2.0 is on the Store');
    write(root, 'app/home.tsx', 'fix'); commit(root, 'fix: home');
    // Feature F never shipped in 3.2.0, so the next number is a minor.
    expect(plan(root, 'noctalia')).toMatchObject({ action: 'bump', next: '3.3.0' });
  });
  it('ignores reverted runtime changes and documentation-only commits', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'temporary'); commit(root, 'feat!: experiment');
    write(root, 'app/home.tsx', 'original'); commit(root, 'revert: experiment');
    write(root, 'docs-src/page.md', 'new docs'); commit(root, 'feat: docs');
    expect(plan(root, 'noctalia').level).toBe('none');
  });
  it('stops before writes for major changes, dirty work or an unpublished source', () => {
    const root = fixture();
    write(root, 'app/home.tsx', 'breaking'); commit(root, 'feat!: break compatibility');
    expect(() => prepare(root, ['noctalia'])).toThrow('origin/master');
    git(root, 'update-ref', 'refs/remotes/origin/master', 'HEAD');
    expect(() => prepare(root, ['noctalia'])).toThrow('Breaking change');
    expect(verify(root, 'noctalia').version).toBe('3.1.0');
    write(root, 'notes.txt', 'keep me');
    expect(() => prepare(root, ['noctalia'], true)).toThrow('isolate');
    fs.unlinkSync(path.join(root, 'notes.txt'));
    expect(prepare(root, ['noctalia'], true)[0].next).toBe('4.0.0');
  });
  it('fails closed for missing history and metadata drift', () => {
    const root = fixture();
    const file = path.join(root, 'release/mobile-versions.json');
    const state = JSON.parse(fs.readFileSync(file));
    state.apps.noctalia.sourceRef = 'f'.repeat(40);
    fs.writeFileSync(file, JSON.stringify(state));
    expect(() => plan(root, 'noctalia')).toThrow('Missing baseline');
    write(root, 'package.json', { version: '9.0.0' });
    expect(() => verify(root, 'noctalia')).toThrow('Version drift');
  });
  it('blocks a HealthKit-linked iOS release with missing store purpose strings', () => {
    const root = fixture();
    const packageFile = path.join(root, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8'));
    pkg.dependencies = { '@kingstinct/react-native-healthkit': '14.1.0' };
    write(root, 'package.json', pkg);
    expect(() => verify(root, 'noctalia')).toThrow('NSHealthShareUsageDescription');
    const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    app.expo.ios = { infoPlist: { NSHealthShareUsageDescription: 'Reads sleep history', NSHealthUpdateUsageDescription: 'Does not write Health data' } };
    write(root, 'app.json', app);
    expect(verify(root, 'noctalia').version).toBe('3.1.0');
  });
  it('lets Dreamer ship without HealthKit purpose strings once it no longer links HealthKit', () => {
    const root = fixture();
    write(root, 'package.json', { version: '3.1.0', scripts: {}, dependencies: { '@kingstinct/react-native-healthkit': '14.1.0' } });
    write(root, 'react-native.config.js', fs.readFileSync(path.join(__dirname, '..', 'react-native.config.js'), 'utf8'));
    expect(verify(root, 'noctalia').version).toBe('3.1.0');
  });
  // eas.json leaves these to the EAS environment, which no local check can read. Without
  // them the Store IPA has no Plus products and Google sign-in throws.
  it('stops an EAS production iOS build missing the App Store RevenueCat key or the Google client IDs', () => {
    const complete = {
      EAS_BUILD_PLATFORM: 'ios', EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_MOCK_MODE: 'false',
      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: '123-web.apps.googleusercontent.com',
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: '123-ios.apps.googleusercontent.com',
      EXPO_PUBLIC_REVENUECAT_IOS_KEY: 'appl_fixture',
    };
    expect(() => assertEasStoreBuildEnvironment(complete)).not.toThrow();
    expect(() => assertEasStoreBuildEnvironment({ ...complete, EXPO_PUBLIC_REVENUECAT_IOS_KEY: 'test_fixture' })).toThrow('appl_');
    expect(() => assertEasStoreBuildEnvironment({ ...complete, EXPO_PUBLIC_REVENUECAT_IOS_KEY: '' })).toThrow('EXPO_PUBLIC_REVENUECAT_IOS_KEY is required');
    expect(() => assertEasStoreBuildEnvironment({ ...complete, EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: ' ' })).toThrow('EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID');
    expect(() => assertEasStoreBuildEnvironment({ ...complete, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: undefined })).toThrow('EAS production environment');
    // Android, the other profiles (Lucid's included) and local runs are left as they were.
    for (const other of [{ EAS_BUILD_PLATFORM: 'android' }, { EAS_BUILD_PROFILE: 'lucid-production' }, { EAS_BUILD_PLATFORM: undefined, EAS_BUILD_PROFILE: undefined }]) {
      expect(() => assertEasStoreBuildEnvironment({ ...complete, EXPO_PUBLIC_REVENUECAT_IOS_KEY: undefined, ...other })).not.toThrow();
    }
  });
  it('runs that check in the verify command EAS calls before installing dependencies', () => {
    const root = fixture();
    const keys = ['EAS_BUILD_PLATFORM', 'EAS_BUILD_PROFILE', 'EXPO_PUBLIC_MOCK_MODE', 'EXPO_PUBLIC_REVENUECAT_IOS_KEY', 'NOCTALIA_APP_VARIANT'];
    const saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
    try {
      keys.forEach(key => delete process.env[key]);
      Object.assign(process.env, { EAS_BUILD_PLATFORM: 'ios', EAS_BUILD_PROFILE: 'production', EXPO_PUBLIC_MOCK_MODE: 'false' });
      expect(() => main(['verify'], root)).toThrow('EAS production iOS build stopped before install');
      // Meditation's hook runs the same command for its own app and keys.
      expect(() => main(['verify', '--app', 'meditation'], root)).not.toThrow();
    } finally {
      keys.forEach(key => { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; });
    }
  });
  it('fingerprints a local Store build with the profile EAS Build will use', () => {
    const base = { PATH: '/bin', EAS_BUILD_PROFILE: 'release-smoke' };
    expect(buildEnv('noctalia', 'production', base)).toEqual({ PATH: '/bin', EAS_BUILD_PROFILE: 'production', EXPO_NO_DOTENV: '1', NOCTALIA_APP_VARIANT: 'noctalia', EXPO_PUBLIC_APP_VARIANT: 'noctalia' });
    expect(buildEnv('lucid', 'lucid-production', base)).toMatchObject({ EAS_BUILD_PROFILE: 'lucid-production', NOCTALIA_APP_VARIANT: 'lucid', EXPO_PUBLIC_APP_VARIANT: 'lucid' });
    expect(base.EAS_BUILD_PROFILE).toBe('release-smoke');
  });
  it('selects the internal Play track and a Starter-compatible TestFlight submission', () => {
    const id = '12345678-1234-4234-8234-123456789abc';
    const android = internalSubmitArgs('android', id);
    const ios = internalSubmitArgs('ios', id);
    expect(android).toEqual(['--yes', 'eas-cli@28.5.0', 'submit', '--platform', 'android', '--profile', 'internal', '--id', id, '--non-interactive']);
    expect(ios).toEqual(['--yes', 'eas-cli@28.5.0', 'submit', '--platform', 'ios', '--profile', 'production', '--id', id, '--non-interactive', '--no-auto-testflight-setup']);
    expect([...android, ...ios]).not.toContain('--what-to-test');
    expect(() => internalSubmitArgs('android', 'latest')).toThrow('build ID');
    expect(parseArgs(['submit-internal', '--app', 'noctalia', '--platform', 'ios', '--id', id, '--dry-run']).dryRun).toBe(true);
  });
  it('refuses an unfinished, preview or unrelated build before internal submission', () => {
    const expected = { projectId: 'project-1', version: '3.4.4' };
    const build = { status: 'FINISHED', platform: 'ANDROID', distribution: 'STORE', buildProfile: 'production',
      app: { id: 'project-1' }, appVersion: '3.4.4', artifacts: { buildUrl: 'https://expo.dev/app.aab' } };
    expect(() => assertInternalBuild(build, 'android', expected)).not.toThrow();
    expect(() => assertInternalBuild({ ...build, status: 'ERRORED' }, 'android', expected)).toThrow('FINISHED');
    expect(() => assertInternalBuild({ ...build, distribution: 'INTERNAL' }, 'android', expected)).toThrow('STORE');
    expect(() => assertInternalBuild({ ...build, buildProfile: 'preview' }, 'android', expected)).toThrow('production');
    expect(() => assertInternalBuild({ ...build, platform: 'IOS' }, 'android', expected)).toThrow('platform');
    expect(() => assertInternalBuild({ ...build, app: { id: 'other' } }, 'android', expected)).toThrow('project');
    expect(() => assertInternalBuild({ ...build, app: undefined, project: { id: 'project-1' } }, 'android', expected)).toThrow('project');
    expect(() => assertInternalBuild({ ...build, appVersion: '3.4.3' }, 'android', expected)).toThrow('version');
    expect(() => assertInternalBuild({ ...build, artifacts: {} }, 'android', expected)).toThrow('artifact');
  });
  it('submits each app from its own Expo project, and Meditation on Android only', () => {
    const repository = path.resolve(__dirname, '..');
    const meditation = internalTarget(repository, 'meditation', 'android');
    const config = require('../apps/meditation/app.json').expo;
    expect(meditation).toEqual({ cwd: path.join(repository, 'apps/meditation'), projectId: config.extra.eas.projectId, version: config.version });
    expect(internalTarget(repository, 'noctalia', 'ios').projectId).toBe(require('../app.json').expo.extra.eas.projectId);
    expect(internalTarget(repository, 'noctalia', 'android').projectId).not.toBe(meditation.projectId);
    // Google Play refuses a completed release while the app itself was never published.
    expect(require('../apps/meditation/eas.json').submit.internal.android).toEqual({ track: 'internal', releaseStatus: 'draft' });
    expect(() => internalTarget(repository, 'meditation', 'ios')).toThrow('ios submission profile is missing for meditation');
    expect(() => internalTarget(repository, 'lucid', 'android')).toThrow('only for Noctalia and Meditation');
  });
  it('refuses a submission profile that targets another Play track', () => {
    const root = fixture();
    write(root, 'apps/meditation/eas.json', { submit: { internal: { android: { track: 'production' } } } });
    expect(() => internalTarget(root, 'meditation', 'android')).toThrow('wrong app/track');
  });
  it('compares a Meditation build with Meditation sources only', () => {
    const root = fixture();
    const gitCommitHash = git(root, 'rev-parse', 'HEAD');
    write(root, 'app/home.tsx', 'Dreamer only'); commit(root, 'fix: update Dreamer');
    expect(() => assertBuildSource(root, { gitCommitHash }, 'meditation')).not.toThrow();
    const file = 'apps/meditation/app.json';
    const config = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
    config.expo.android = { versionCode: 5 };
    write(root, file, config); commit(root, 'chore: sync the Meditation counter');
    expect(() => assertBuildSource(root, { gitCommitHash }, 'meditation')).not.toThrow();
    write(root, 'apps/meditation/lib/audio.ts', 'changed after build'); commit(root, 'fix: update audio');
    expect(() => assertBuildSource(root, { gitCommitHash }, 'meditation')).toThrow('apps/meditation/lib/audio.ts');
  });
  it('rejects an iOS binary made before relevant source changes', () => {
    const root = fixture();
    const builtCommit = git(root, 'rev-parse', 'HEAD');
    write(root, 'doc_web_interne/docs/note.md', 'documentation'); commit(root, 'docs: clarify release');
    expect(() => assertBuildSource(root, { gitCommitHash: builtCommit })).not.toThrow();
    write(root, 'app/home.tsx', 'changed after build'); commit(root, 'fix: update home');
    expect(() => assertBuildSource(root, { gitCommitHash: builtCommit })).toThrow('app/home.tsx');
    expect(() => assertBuildSource(root, { gitCommitHash: null })).toThrow('source commit');
  });
  it('accepts a recorded counter sync after an iOS build but rejects other config changes', () => {
    const root = fixture();
    const builtCommit = git(root, 'rev-parse', 'HEAD');
    const config = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
    config.expo.android.versionCode = 82;
    config.expo.ios = { buildNumber: '11' };
    write(root, 'app.json', config); commit(root, 'chore: sync build counters');
    expect(() => assertBuildSource(root, { gitCommitHash: builtCommit })).not.toThrow();
    config.expo.ios.requireFullScreen = true;
    write(root, 'app.json', config); commit(root, 'fix: change native configuration');
    expect(() => assertBuildSource(root, { gitCommitHash: builtCommit })).toThrow('app.json');
  });
  it('rejects distribution configurations that can reuse a build number', () => {
    const root = fixture();
    write(root, 'eas.json', { cli: { appVersionSource: 'remote' }, build: { production: { autoIncrement: false } } });
    expect(() => verify(root, 'noctalia')).toThrow('autoIncrement');
  });
  it('includes feature commits from an ordinary merge', () => {
    const root = fixture();
    git(root, 'switch', '-c', 'feature');
    write(root, 'app/new.tsx', 'feature'); commit(root, 'feat: new screen');
    git(root, 'switch', 'master');
    git(root, 'merge', '--no-ff', 'feature', '-m', 'Merge pull request #42');
    expect(plan(root, 'noctalia').next).toBe('3.2.0');
  });
  it('can compare a divergent last-build snapshot without pretending it is an ancestor', () => {
    const root = fixture();
    git(root, 'switch', '-c', 'old-build');
    write(root, 'app/build-only.tsx', 'old build');
    const baseline = commit(root, 'fix: old build branch');
    git(root, 'switch', 'master');
    const file = path.join(root, 'release/mobile-versions.json');
    const state = JSON.parse(fs.readFileSync(file));
    state.apps.noctalia.sourceRef = baseline;
    fs.writeFileSync(file, JSON.stringify(state));
    write(root, 'app/home.tsx', 'new feature'); commit(root, 'feat: new flow');
    expect(plan(root, 'noctalia').next).toBe('3.2.0');
  });
  it('bundles an update with the production profile env the store build was made with', () => {
    const eas = { build: { base: { env: { SHARED: 'base', OVERRIDDEN: 'base' } },
      production: { extends: 'base', env: { EXPO_PUBLIC_API_URL: 'https://api', OVERRIDDEN: 'production' } } } };
    expect(profileEnv(eas, 'production')).toEqual({ SHARED: 'base', OVERRIDDEN: 'production', EXPO_PUBLIC_API_URL: 'https://api' });
    expect(updateEnv(eas, { PATH: '/bin', EAS_BUILD_PROFILE: 'preview' })).toEqual({ PATH: '/bin', EAS_BUILD_PROFILE: 'production', EXPO_NO_DOTENV: '1',
      NOCTALIA_APP_VARIANT: 'noctalia', EXPO_PUBLIC_APP_VARIANT: 'noctalia', SHARED: 'base', OVERRIDDEN: 'production', EXPO_PUBLIC_API_URL: 'https://api' });
    expect(() => profileEnv({ build: { a: { extends: 'b' }, b: { extends: 'a' } } }, 'a')).toThrow('circular');
    expect(() => profileEnv(eas, 'missing')).toThrow('Unknown');
  });
  it('publishes an update only on the production channel, per platform, with a message', () => {
    expect(updateArgs('ios', ' Quote marks per language ')).toEqual(['--yes', 'eas-cli@28.5.0', 'update', '--channel', 'production',
      '--environment', 'production', '--platform', 'ios', '--message', 'Quote marks per language', '--non-interactive']);
    expect(() => updateArgs('all', 'x')).toThrow('--platform');
    expect(() => updateArgs('android', '  ')).toThrow('--message');
    expect(parseArgs(['update', '--platform', 'ios', '--message', 'fix', '--dry-run'])).toMatchObject({ message: 'fix', dryRun: true });
    expect(() => parseArgs(['build', '--platform', 'ios', '--message', 'fix'])).toThrow('only available for update');
  });
  it('refuses an update whose bundle could take another value than the store build', () => {
    // The shape eas-cli 25.1.1 prints for `env:list production --format short --include-sensitive`.
    const listed = '\nEnvironment: production\n\u001b[1mEXPO_PUBLIC_MOCK_MODE\u001b[22m=false\nEXPO_PUBLIC_API_URL=https://api?a=b\nEXPO_PUBLIC_SUPABASE_URL=https://project.supabase.co\nUPLOAD_SECRET=********\n';
    const remote = remoteEnv(listed);
    expect([...remote.keys()]).toEqual(['EXPO_PUBLIC_MOCK_MODE', 'EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_SUPABASE_URL', 'UPLOAD_SECRET']);
    expect(remote.get('EXPO_PUBLIC_API_URL')).toBe('https://api?a=b');
    const profile = { EXPO_PUBLIC_API_URL: 'https://api?a=b', EXPO_PUBLIC_MOCK_MODE: 'false' };
    // The same key in both places with the same value is the setup of the store builds.
    expect(() => assertNoEnvOverlap(profile, remote)).not.toThrow();
    expect(() => assertNoEnvOverlap({ ...profile, EXPO_PUBLIC_MOCK_MODE: 'true' }, remote)).toThrow('Different in eas.json production env and in the EAS production environment: EXPO_PUBLIC_MOCK_MODE.');
    expect(() => assertNoEnvOverlap({ ...profile, UPLOAD_SECRET: 'x' }, remote)).toThrow('Cannot compare UPLOAD_SECRET');
    let urlMismatch;
    try { assertNoEnvOverlap({ EXPO_PUBLIC_API_URL: 'https://other' }, remote); } catch (error) { urlMismatch = error; }
    expect(urlMismatch?.message).toMatch(/^Different in eas\.json production env and in the EAS production environment: EXPO_PUBLIC_API_URL\./);
    // The refusal names the key, never either value: a URL may carry a token.
    expect(urlMismatch.message).not.toContain('https://');
    expect(() => assertNoEnvOverlap(profile, remoteEnv('\nEnvironment: production\n'))).toThrow('Could not read');
  });
  it('refuses an update over a build it cannot reach or whose native fingerprint changed', () => {
    const expected = { projectId: 'project-1', version: '4.0.0', runtimeVersion: 'abc123' };
    // The shape eas-cli 25.1.1 `build:view --json` returns for the iOS 4.0.0 (26) store build.
    const build = { status: 'FINISHED', platform: 'IOS', distribution: 'STORE', buildProfile: 'production',
      app: { id: 'project-1' }, appVersion: '4.0.0', releaseChannel: null, updateChannel: { id: 'channel-1', name: 'production' },
      runtime: { id: 'runtime-1', version: 'abc123' }, fingerprint: { id: 'fingerprint-1', hash: 'abc123' } };
    expect(() => assertUpdateTarget(build, 'ios', expected)).not.toThrow();
    expect(() => assertUpdateTarget({ ...build, status: 'IN_PROGRESS' }, 'ios', expected)).toThrow('FINISHED');
    expect(() => assertUpdateTarget({ ...build, platform: 'ANDROID' }, 'ios', expected)).toThrow('platform');
    expect(() => assertUpdateTarget({ ...build, distribution: 'INTERNAL' }, 'ios', expected)).toThrow('STORE');
    expect(() => assertUpdateTarget({ ...build, buildProfile: 'release-smoke' }, 'ios', expected)).toThrow('production STORE');
    expect(() => assertUpdateTarget({ ...build, app: { id: 'other' } }, 'ios', expected)).toThrow('project');
    expect(() => assertUpdateTarget({ ...build, appVersion: '3.8.0' }, 'ios', expected)).toThrow('not 4.0.0');
    expect(() => assertUpdateTarget({ ...build, updateChannel: { id: 'channel-2', name: 'preview' } }, 'ios', expected)).toThrow('channel preview');
    expect(() => assertUpdateTarget({ ...build, updateChannel: null }, 'ios', expected)).toThrow('channel none');
    expect(() => assertUpdateTarget({ ...build, runtime: { id: 'runtime-2', version: 'old' } }, 'ios', expected)).toThrow('needs a new store build');
    expect(() => assertUpdateTarget({ ...build, runtime: null }, 'ios', { ...expected, runtimeVersion: undefined })).toThrow('fingerprint');
  });
  it('refuses an update that would drop what the installed build ships', () => {
    const root = fixture();
    const built = git(root, 'rev-parse', 'HEAD');
    write(root, 'app/home.tsx', 'fixed after the build'); commit(root, 'fix: quote marks');
    expect(() => assertUpdateSource(root, { gitCommitHash: built })).not.toThrow();
    git(root, 'checkout', '-q', '-b', 'older', `${built}~1`);
    expect(() => assertUpdateSource(root, { gitCommitHash: built })).toThrow('not part of HEAD');
    expect(() => assertUpdateSource(root, { gitCommitHash: undefined })).toThrow('source commit');
  });
  it('rejects an update for another app, without a target build or message, before invoking EAS', () => {
    const root = fixture();
    const id = '12345678-1234-4234-8234-123456789abc';
    expect(() => main(['update', '--app', 'lucid', '--platform', 'ios', '--id', id, '--message', 'fix'], root)).toThrow('only for Noctalia');
    expect(() => main(['update', '--platform', 'ios', '--id', id], root)).toThrow('--message');
    expect(() => main(['update', '--platform', 'ios', '--message', 'fix'], root)).toThrow('--id');
    expect(() => main(['update', '--platform', 'ios', '--id', id, '--message', 'fix'], root)).toThrow('fingerprint runtime version');
  });
  it('rejects an unprepared build before invoking EAS', () => {
    const root = fixture();
    expect(() => main(['build', '--app', 'all', '--platform', 'android'], root)).toThrow('one --app');
    write(root, 'app/home.tsx', 'new fix'); commit(root, 'fix: correct home');
    expect(() => main(['build', '--platform', 'android'], root)).toThrow('Unversioned mobile changes');
  });
  it('detects binary asset changes without decoding them as UTF-8', () => {
    const root = fixture();
    fs.mkdirSync(path.join(root, 'assets/images'), { recursive: true });
    const image = path.join(root, 'assets/images/image.png');
    fs.writeFileSync(image, Buffer.from([255]));
    const baseline = commit(root, 'fix: image');
    const file = path.join(root, 'release/mobile-versions.json');
    const state = JSON.parse(fs.readFileSync(file));
    state.apps.noctalia.sourceRef = baseline;
    fs.writeFileSync(file, JSON.stringify(state));
    fs.writeFileSync(image, Buffer.from([254]));
    commit(root, 'fix: replace image');
    expect(plan(root, 'noctalia').next).toBe('3.1.1');
  });
});
