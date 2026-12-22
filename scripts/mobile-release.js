#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { syncMobileBuildVersions } = require('./sync-mobile-build-versions');
const { checkSubmission } = require('./check-android-dex');
const { iosLinksHealthKit, missingHealthPurposeKeys } = require('./lib/ios-healthkit-linking');
const { requireBuildRuntimeEnvironment } = require('./lib/ios-build-environment');

const ROOT = path.resolve(__dirname, '..');
const STATE = 'release/mobile-versions.json';
const { APPS, countsAsPublished } = require('./lib/mobile-publication.cjs');
const LEVELS = ['none', 'patch', 'minor', 'major'];
// Commits about the tooling around the app (tests, CI, release scripts) never make it a
// feature or a breaking release, whatever their type says: at most a patch.
const TOOLING_SCOPES = new Set(['e2e', 'test', 'tests', 'ci', 'verify', 'tooling', 'docs']);
// package.json scripts that change what is installed or built; the others are tooling.
const RUNTIME_SCRIPTS = new Set(['preinstall', 'install', 'postinstall', 'prepublish', 'preprepare', 'prepare', 'postprepare', 'dependencies']);

function git(root, ...args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 32 * 1024 * 1024 });
}

function readJson(root, file) {
  return JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
}

function bump(version, level) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Invalid release version: ${version}`);
  const [major, minor, patch] = version.split('.').map(Number);
  if (level === 'major') return `${major + 1}.0.0`;
  if (level === 'minor') return `${major}.${minor + 1}.0`;
  if (level === 'patch') return `${major}.${minor}.${patch + 1}`;
  return version;
}

// Conservative shared-runtime routing. App-specific paths do not bump siblings.
function affects(app, file) {
  if (/(^|\/)(__tests__|tests)\//.test(file)
      || /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) || /\.md$/.test(file)) return false;
  if (file.startsWith('apps/meditation/')) return app === 'meditation';
  if (file.startsWith('apps/lucid/')) return app === 'lucid';
  // Lucid's bundle holds none of apps/dreamer: verify:pr proves it on every PR (the
  // `boundaries` check, scripts/check-monorepo-boundaries.js). Keep the two together.
  if (file.startsWith('apps/dreamer/')) return app === 'noctalia';
  if (file.startsWith('apps/') || file.startsWith('docs') || file.startsWith('release/')) return false;
  if (app === 'meditation') return false;
  const lucid = /(^|\/)(lucid[^/]*|Lucid[^/]*)\//.test(file)
    || /(^|\/)(useLucid|lucid|Lucid)[^/]*\.[jt]sx?$/.test(file);
  if (lucid) return app === 'lucid';
  if (/^app\/[_+][^/]*\.[jt]sx?$/.test(file)) return true;
  if (/^(app\/|assets\/images\/|shared\/i18n\/locales\/)/.test(file)) return app === 'noctalia';
  return /^(components|context|hooks|lib|services|shared|constants|assets|plugins|patches|data)\//.test(file)
    || /^scripts\/(build-android[^/]*|expo-safe-runner|sync-android-native-version|sync-mobile-build-versions)\.js$/.test(file)
    || /^(app\.config\.ts|app\.json|package(-lock)?\.json|eas\.json|metro\.config\.js|babel\.config\.js|global\.css)$/.test(file);
}

// Release metadata alone must not generate another release after its PR merges.
function normalized(file, value) {
  if (/(^|\/)(package(-lock)?|app)\.json$/.test(file)) {
    const data = JSON.parse(value);
    if (data === null) return 'null';
    delete data.version;
    if (/(^|\/)package\.json$/.test(file) && data.scripts) {
      data.scripts = Object.fromEntries(Object.entries(data.scripts)
        .filter(([name]) => RUNTIME_SCRIPTS.has(name) || name.startsWith('eas-build-')));
    }
    if (data.packages?.['']) delete data.packages[''].version;
    if (data.expo) {
      delete data.expo.version;
      if (data.expo.android) delete data.expo.android.versionCode;
      if (data.expo.ios) delete data.expo.ios.buildNumber;
    }
    return JSON.stringify(data);
  }
  return value;
}

function contents(root, ref, file) {
  try { return git(root, 'show', `${ref}:${file}`); }
  catch { return null; } // Added/deleted file; git diff below already validated the revisions.
}

function gitBytes(root, args, input) {
  return execFileSync('git', ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...args], {
    cwd: root,
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    maxBuffer: 32 * 1024 * 1024,
  });
}

// One diff-tree and one cat-file for the whole range. prepare() plans every app
// against the same commits, so the parsed range is reused until that call ends.
let commitRangeCache = null;

function readCommitRange(root, sourceRef, head) {
  const key = `${root}\0${sourceRef}\0${head}`;
  const cached = commitRangeCache?.get(key);
  if (cached) return cached;
  const listed = git(root, 'rev-list', '--no-merges', `${sourceRef}..${head}`).trim();
  const commits = listed ? listed.split('\n').filter(Boolean) : [];
  const touched = new Map(commits.map(commit => [commit, []]));
  const messages = new Map();
  if (commits.length) {
    // Keep a record for --allow-empty commits so the following paths still
    // map to the right hash in the rev-list sequence.
    const diff = gitBytes(root, ['diff-tree', '--stdin', '--root', '--always', '--name-only', '--no-renames', '-r', '-z'], `${commits.join('\n')}\n`);
    const parts = diff.toString('utf8').split('\0');
    if (parts.at(-1) === '') parts.pop();
    let index = 0;
    let current = null;
    for (const part of parts) {
      if (index < commits.length && part === commits[index]) {
        current = commits[index];
        index += 1;
        continue;
      }
      if (!current) throw new Error(`diff-tree output before commit ${commits[index] ?? '<end>'}`);
      touched.get(current).push(part);
    }
    if (index !== commits.length) throw new Error(`diff-tree reported ${index} of ${commits.length} commits`);

    const raw = gitBytes(root, ['cat-file', '--batch'], `${commits.join('\n')}\n`);
    let offset = 0;
    for (const commit of commits) {
      const newline = raw.indexOf(0x0a, offset);
      if (newline < 0) throw new Error(`cat-file truncated before ${commit}`);
      const header = raw.subarray(offset, newline).toString('utf8');
      const match = header.match(/^([a-f0-9]{40}) commit (\d+)$/);
      if (!match || match[1] !== commit) throw new Error(`Unexpected cat-file record for ${commit}: ${header}`);
      const size = Number(match[2]);
      const start = newline + 1;
      const end = start + size;
      const body = raw.subarray(start, end).toString('utf8');
      const split = body.indexOf('\n\n');
      if (split < 0) throw new Error(`Commit ${commit} has no message`);
      messages.set(commit, body.slice(split + 2).trim());
      offset = end + 1;
    }
  }
  const range = { commits, touched, messages };
  commitRangeCache?.set(key, range);
  return range;
}

function changeLevel(message) {
  const subject = message.split('\n')[0];
  const scope = subject.match(/^[a-z]+\(([^)\n]*)\)/i)?.[1]?.trim().toLowerCase();
  if (scope && TOOLING_SCOPES.has(scope)) return 'patch';
  if (/^[a-z]+(?:\([^\n]*\))?!:/i.test(subject) || /^BREAKING[ -]CHANGE:\s/m.test(message)) return 'major';
  if (/^feat(?:\([^\n]*\))?:/i.test(subject)) return 'minor';
  // Runtime changes with non-conventional or maintenance titles still need a patch.
  return 'patch';
}

function verify(root, app) {
  if (!APPS.includes(app)) throw new Error(`Unknown app: ${app}`);
  const state = readJson(root, STATE);
  if (state.schemaVersion !== 1) throw new Error('Unsupported mobile release state');
  const entry = state.apps[app];
  bump(entry.version, 'none');
  if (!/^[a-f0-9]{40}$/.test(entry.sourceRef)) throw new Error(`Invalid sourceRef for ${app}`);
  if (entry.published !== undefined && typeof entry.published !== 'boolean') throw new Error(`Invalid published flag for ${app}`);
  const eas = readJson(root, app === 'meditation' ? 'apps/meditation/eas.json' : 'eas.json');
  const profile = app === 'lucid' ? 'lucid-production' : 'production';
  if (eas.cli?.appVersionSource !== 'remote' || eas.build?.[profile]?.autoIncrement !== true) {
    throw new Error(`${app} distribution requires remote EAS versions and autoIncrement on ${profile}`);
  }
  // Dreamer's purpose strings live in app.json. Lucid sets its own in app.config.ts,
  // and check-eas-build-inputs checks them on the resolved Info.plist.
  if (app === 'noctalia' && iosLinksHealthKit(root, 'noctalia')) {
    const missing = missingHealthPurposeKeys(readJson(root, 'app.json').expo.ios?.infoPlist);
    if (missing.length) throw new Error(`HealthKit-linked iOS app needs ${missing.join(', ')} in app.json before a Store build`);
  }
  if (app !== 'lucid') {
    const prefix = app === 'meditation' ? 'apps/meditation/' : '';
    const versions = [readJson(root, `${prefix}app.json`).expo.version,
      readJson(root, `${prefix}package.json`).version,
      readJson(root, `${prefix}package-lock.json`).version,
      readJson(root, `${prefix}package-lock.json`).packages[''].version];
    if (versions.some(version => version !== entry.version)) throw new Error(`Version drift for ${app}: ${versions.join(', ')} vs ${entry.version}`);
  }
  return entry;
}

// EAS runs `verify` as the eas-build-pre-install hook, with the build's EAS environment: a Store
// IPA without the App Store RevenueCat key or the Google client IDs stops here, not in review.
function assertEasStoreBuildEnvironment(env = process.env) {
  if (env.EAS_BUILD_PLATFORM !== 'ios' || env.EAS_BUILD_PROFILE !== 'production') return;
  try { requireBuildRuntimeEnvironment(env); }
  catch (error) { throw new Error(`EAS production iOS build stopped before install: ${error.message} Set it in the EAS production environment.`); }
}

// The change a version number already stands for: x.0.0 a major, x.y.0 a minor, else a patch.
function impliedLevel(version) {
  const [, minor, patch] = version.split('.').map(Number);
  return minor === 0 && patch === 0 ? 'major' : patch === 0 ? 'minor' : 'patch';
}

// A manifest counts in a commit only when its runtime content changed in that commit.
function changedInCommit(root, commit, file) {
  if (!/(^|\/)(package(-lock)?|app)\.json$/.test(file)) return true;
  return normalized(file, contents(root, `${commit}^`, file) ?? 'null') !== normalized(file, contents(root, commit, file) ?? 'null');
}

function plan(root, app) {
  const entry = verify(root, app);
  const head = git(root, 'rev-parse', 'HEAD').trim();
  try { git(root, 'cat-file', '-e', `${entry.sourceRef}^{commit}`); }
  catch { throw new Error(`Missing baseline ${entry.sourceRef}; fetch the release history before planning. No version guessed.`); }
  const files = git(root, 'diff', '--name-only', '--no-renames', '-z', entry.sourceRef, head).split('\0').filter(Boolean)
    .filter(file => affects(app, file))
    .filter(file => !/(^|\/)(package(-lock)?|app)\.json$/.test(file)
      || normalized(file, contents(root, entry.sourceRef, file) ?? 'null') !== normalized(file, contents(root, head, file) ?? 'null'));
  const relevant = new Set(files);
  let level = files.length ? 'patch' : 'none';
  const reasons = [];
  // No --first-parent: ordinary merge commits often hide the feat/fix subjects.
  const range = files.length ? readCommitRange(root, entry.sourceRef, head) : { commits: [], touched: new Map(), messages: new Map() };
  for (const commit of range.commits) {
    if (!(range.touched.get(commit) ?? []).some(file => relevant.has(file) && changedInCommit(root, commit, file))) continue;
    const message = range.messages.get(commit) ?? '';
    const impact = changeLevel(message);
    if (LEVELS.indexOf(impact) > LEVELS.indexOf(level)) level = impact;
    reasons.push({ commit, impact, subject: message.split('\n')[0] });
  }
  // Until a build of the prepared version goes to App Review or past Play internal testing, the
  // version takes the latest master: it moves to the new commit and keeps its number, unless the
  // new changes need more than that number gives.
  const unpublished = entry.published === false;
  const action = level === 'none' ? 'none'
    : unpublished && LEVELS.indexOf(level) <= LEVELS.indexOf(impliedLevel(entry.version)) ? 'pin' : 'bump';
  const next = action === 'bump' ? bump(entry.version, level) : entry.version;
  return { app, current: entry.version, next, level, action, published: !unpublished, sourceRef: entry.sourceRef, head, files, reasons };
}

function withoutBuildNumbers(data) {
  for (const [platform, field] of [['android', 'versionCode'], ['ios', 'buildNumber']]) {
    if (data.expo?.[platform]) {
      delete data.expo[platform][field];
      if (Object.keys(data.expo[platform]).length === 0) delete data.expo[platform];
    }
  }
  return JSON.stringify(data);
}

function assertClean(root, { allowBuildNumbers = false } = {}) {
  const status = git(root, 'status', '--porcelain', '-z', '--untracked-files=all');
  if (!status) return;
  // A completed Android build can refresh the EAS counters before the iOS build.
  // Permit only that unstaged metadata delta, never source or staged changes.
  if (allowBuildNumbers && status === ' M app.json\0') {
    if (withoutBuildNumbers(readJson(root, 'app.json')) === withoutBuildNumbers(JSON.parse(git(root, 'show', 'HEAD:app.json')))) return;
  }
  throw new Error('Commit or isolate your changes before preparing/building a release. Nothing was changed.');
}

function prepare(root, apps, allowMajor = false) {
  commitRangeCache = new Map();
  try {
    assertClean(root);
    // Keep the recorded source reachable even when the generated release PR is squashed.
    const head = git(root, 'rev-parse', 'HEAD').trim();
    if (head !== git(root, 'rev-parse', 'refs/remotes/origin/master').trim()) throw new Error('Prepare from the current origin/master snapshot (on a release branch). Fetch first.');
    const plans = apps.map(app => plan(root, app));
    if (!allowMajor && plans.some(item => item.level === 'major' && item.action === 'bump')) throw new Error('Breaking change detected. Inspect release:plan, then use --allow-major intentionally.');
    const state = readJson(root, STATE);
    const writes = new Map();
    for (const item of plans.filter(item => item.level !== 'none')) {
      state.apps[item.app] = { version: item.next, sourceRef: head, published: false, baseline: 'Prepared source snapshot; not a Store publication claim' };
      if (item.app === 'lucid' || item.action === 'pin') continue;
      const prefix = item.app === 'meditation' ? 'apps/meditation/' : '';
      for (const name of ['app.json', 'package.json', 'package-lock.json']) {
        const file = prefix + name;
        const data = readJson(root, file);
        if (name === 'app.json') data.expo.version = item.next;
        else {
          data.version = item.next;
          if (data.packages?.['']) data.packages[''].version = item.next;
        }
        writes.set(file, data);
      }
    }
    if (writes.size || plans.some(item => item.level !== 'none')) writes.set(STATE, state);
    // Validate every plan before writing any file. No commit, tag, build or upload here.
    for (const [file, value] of writes) fs.writeFileSync(path.join(root, file), `${JSON.stringify(value, null, 2)}\n`);
    return plans;
  } finally {
    commitRangeCache = null;
  }
}

// Once a build of a version goes to App Review or past Play internal testing, that number is
// spent: record the commit that build came from, so every later commit counts toward the next.
function markPublished(root, app, ref, { evidence, dryRun = false } = {}) {
  if (!APPS.includes(app)) throw new Error('release:published takes one app: --app noctalia|lucid|meditation');
  const entry = verify(root, app);
  if (!/^[a-f0-9]{40}$/.test(ref ?? '')) throw new Error('release:published needs --ref <full commit SHA of the published build> (EAS gitCommitHash)');
  try { git(root, 'merge-base', '--is-ancestor', ref, 'HEAD'); }
  catch { throw new Error(`Published build commit ${ref} is not in this history; fetch it first.`); }
  const shipped = JSON.parse(contents(root, ref, STATE) ?? 'null')?.apps?.[app]?.version;
  if (shipped !== entry.version) throw new Error(`The build at ${ref.slice(0, 12)} carries ${app} ${shipped ?? 'no version'}, not ${entry.version}.`);
  if (dryRun || evidence !== undefined) {
    if (!evidence) throw new Error('Publication preflight needs --evidence <JSON file with candidate and receipt>');
    const data = fs.readFileSync(path.resolve(root, evidence), 'utf8');
    let input;
    try { input = JSON.parse(data); }
    catch { throw new Error('Invalid publication evidence JSON'); }
    if (!countsAsPublished(input?.candidate, input?.receipt)
      || input.candidate.app !== app || input.candidate.version !== entry.version || input.candidate.sourceRef !== ref) {
      throw new Error('No matching publication receipt for this build');
    }
    if (dryRun) return { app, version: entry.version, sourceRef: ref, eligible: true, dryRun: true };
  }
  const state = readJson(root, STATE);
  state.apps[app] = { version: entry.version, sourceRef: ref, published: true, baseline: 'Published build source' };
  fs.writeFileSync(path.join(root, STATE), `${JSON.stringify(state, null, 2)}\n`);
  return { app, version: entry.version, sourceRef: ref, published: true };
}

function parseArgs(args) {
  const options = { action: args[0], app: process.env.NOCTALIA_APP_VARIANT === 'lucid' ? 'lucid' : 'noctalia', platform: null, id: null, dryRun: false, allowMajor: false };
  for (let i = 1; i < args.length; i++) {
    if (options.action === 'published' && args[i] !== '--dry-run') {
      if (!['--app', '--ref', '--evidence'].includes(args[i])) {
        throw new Error('Use published --app APP --ref SHA [--evidence FILE] [--dry-run]');
      }
      if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Missing value for ${args[i]}`);
    }
    if (args[i] === '--app') options.app = args[++i];
    else if (args[i] === '--platform') options.platform = args[++i];
    else if (args[i] === '--id') options.id = args[++i];
    else if (args[i] === '--dry-run') options.dryRun = true;
    else if (args[i] === '--allow-major') options.allowMajor = true;
    else if (args[i] === '--evidence') {
      if (options.action !== 'published') throw new Error('Use published --evidence <file>');
      options.evidence = args[++i];
    }
    else if (args[i] === '--ref') options.ref = args[++i];
    else if (args[i] === '--message') options.message = args[++i];
    else throw new Error(`Unknown option: ${args[i]}`);
  }
  if (![...APPS, 'all'].includes(options.app)) throw new Error('Choose --app noctalia|lucid|meditation|all');
  if (options.dryRun && !['submit-internal', 'update', 'published'].includes(options.action)) throw new Error('--dry-run is only available for submit-internal, update and published');
  if (options.message !== undefined && options.action !== 'update') throw new Error('--message is only available for update');
  if (options.ref !== undefined && options.action !== 'published') throw new Error('--ref is only available for published');
  return options;
}

function buildEnv(app, profile, base = process.env) {
  // EAS Build sets EAS_BUILD_PROFILE on its workers but EAS CLI 25 does not set it when it
  // fingerprints the app here, and app.config.ts picks the App Attest entitlement from it.
  // Without it the local runtime version differs and EAS stops the build at expo-updates.
  const variant = app === 'lucid' ? 'lucid' : 'noctalia';
  return { ...base, EAS_BUILD_PROFILE: profile, EXPO_NO_DOTENV: '1', NOCTALIA_APP_VARIANT: variant, EXPO_PUBLIC_APP_VARIANT: variant };
}

function internalSubmitArgs(platform, id) {
  if (!['android', 'ios'].includes(platform)) throw new Error('Internal submission needs --platform android|ios');
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id ?? '')) throw new Error('Internal submission needs an explicit EAS build ID');
  // EAS CLI 25 sets up an internal TestFlight group on every iOS submit; keep submit as it was on 21.
  return ['--yes', 'eas-cli@28.5.0', 'submit', '--platform', platform,
    '--profile', platform === 'android' ? 'internal' : 'production', '--id', id, '--non-interactive',
    ...(platform === 'ios' ? ['--no-auto-testflight-setup'] : [])];
}

// Where a submission reads its profile and app identity. Meditation is its own Expo project,
// with no App Store record yet: its iOS submission stays refused until eas.json names one.
function internalTarget(root, app, platform) {
  if (!['noctalia', 'meditation'].includes(app)) throw new Error('Internal submission is configured only for Noctalia and Meditation');
  const directory = app === 'meditation' ? 'apps/meditation' : '.';
  const submit = readJson(root, path.join(directory, 'eas.json')).submit;
  if (submit?.internal?.android?.track !== 'internal' || (platform === 'ios' && !submit?.production?.ios?.ascAppId)) {
    throw new Error(`Internal ${platform} submission profile is missing for ${app} or could target the wrong app/track`);
  }
  const { version, extra } = readJson(root, path.join(directory, 'app.json')).expo;
  if (!extra?.eas?.projectId) throw new Error(`Missing EAS project ID for ${app}`);
  return { cwd: path.join(root, directory), projectId: extra.eas.projectId, version };
}

function assertInternalBuild(build, platform, expected) {
  if (build?.status !== 'FINISHED') throw new Error('Internal submission requires a FINISHED EAS build');
  if (build.platform !== platform.toUpperCase()) throw new Error(`EAS build platform does not match ${platform}`);
  if (build.distribution !== 'STORE') throw new Error('Internal Store testing requires a STORE build, not a preview/ad hoc build');
  if (build.buildProfile !== 'production') throw new Error('Internal Store testing requires the production build profile');
  if (build.app?.id !== expected.projectId) throw new Error('EAS build belongs to a different project');
  if (build.appVersion !== expected.version) throw new Error('EAS build version does not match the prepared release');
  if (!build.artifacts?.buildUrl) throw new Error('EAS build has no downloadable Store artifact');
}

function assertBuildSource(root, build, app = 'noctalia') {
  const config = app === 'meditation' ? 'apps/meditation/app.json' : 'app.json';
  const ref = build?.gitCommitHash;
  if (!/^[a-f0-9]{40}$/.test(ref ?? '')) throw new Error('EAS build has no verifiable source commit');
  try { git(root, 'cat-file', '-e', `${ref}^{commit}`); }
  catch { throw new Error(`EAS build source commit ${ref} is unavailable locally; fetch it before submission`); }
  const changed = git(root, 'diff', '--name-only', '--no-renames', '-z', ref, 'HEAD').split('\0').filter(Boolean)
    .filter(file => affects(app, file))
    .filter(file => file !== config
      || withoutBuildNumbers(JSON.parse(contents(root, ref, file))) !== withoutBuildNumbers(JSON.parse(contents(root, 'HEAD', file))));
  if (changed.length) throw new Error(`EAS build predates mobile source changes: ${changed.slice(0, 5).join(', ')}. Build a new binary before submission.`);
}

// An over-the-air update is bundled here, not on an EAS Build worker, so it gets none of the
// build profile's `env`: give it the same EXPO_PUBLIC_* values the store build was made with.
function profileEnv(eas, profile) {
  const chain = [];
  for (let name = profile; name; name = eas.build?.[name]?.extends) {
    if (chain.includes(name) || !eas.build?.[name]) throw new Error(`Unknown or circular EAS build profile: ${name}`);
    chain.unshift(name);
  }
  return Object.assign({}, ...chain.map(name => eas.build[name].env ?? {}));
}

function updateEnv(eas, base = process.env) {
  return { ...buildEnv('noctalia', 'production', base), ...profileEnv(eas, 'production') };
}

// `eas env:list --include-sensitive` prints `Environment: <name>`, then one NAME=value line per
// variable; a secret's value stays masked. The values stay in memory, never in a log.
function remoteEnv(output) {
  const plain = String(output ?? '').replace(/\u001b\[[0-9;]*m/g, '');
  const variables = new Map();
  for (const line of plain.split(/\r?\n/)) {
    const match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line.trim());
    if (match) variables.set(match[1], match[2].trim());
  }
  return variables;
}

// EAS Update overlays the EAS production environment on the bundling process, while a store
// build keeps the eas.json profile value: a key defined in both must hold the same value there.
function assertNoEnvOverlap(profile, remote) {
  if (!remote.size) throw new Error('Could not read the EAS production environment; no update published');
  const masked = Object.keys(profile).filter(key => remote.has(key) && /\*{3,}/.test(remote.get(key)));
  if (masked.length) throw new Error(`Cannot compare ${masked.join(', ')}: masked in the EAS production environment and also set in eas.json production env. No update published.`);
  const differing = Object.keys(profile).filter(key => remote.has(key) && remote.get(key) !== String(profile[key]));
  if (differing.length) throw new Error(`Different in eas.json production env and in the EAS production environment: ${differing.join(', ')}. The update would bundle another value than the store build; make them equal first.`);
}

function updateArgs(platform, message) {
  if (!['android', 'ios'].includes(platform)) throw new Error('An update needs --platform android|ios');
  if (typeof message !== 'string' || !message.trim()) throw new Error('An update needs --message "what it changes"');
  return ['--yes', 'eas-cli@28.5.0', 'update', '--channel', 'production', '--environment', 'production',
    '--platform', platform, '--message', message.trim(), '--non-interactive'];
}

// The update rides on an installed store binary: it must be a production Store build of this
// version, on the production channel, with the native fingerprint this checkout still has.
function assertUpdateTarget(build, platform, expected) {
  if (build?.status !== 'FINISHED') throw new Error('An update targets a FINISHED EAS build');
  if (build.platform !== platform.toUpperCase()) throw new Error(`EAS build platform does not match ${platform}`);
  if (build.distribution !== 'STORE' || build.buildProfile !== 'production') throw new Error('An update targets a production STORE build');
  if (build.app?.id !== expected.projectId) throw new Error('EAS build belongs to a different project');
  if (build.appVersion !== expected.version) throw new Error(`EAS build is ${build.appVersion}, not ${expected.version}`);
  // `eas build:view --json` (eas-cli 25.1.1) names them updateChannel.name and runtime.version.
  const channel = build.updateChannel?.name;
  if (channel !== 'production') throw new Error(`EAS build listens to channel ${channel ?? 'none'}, not production`);
  const runtime = build.runtime?.version;
  if (!runtime || runtime !== expected.runtimeVersion) {
    throw new Error(`Native fingerprint changed since this build (${runtime ?? 'none'} vs ${expected.runtimeVersion}): this change needs a new store build, not an update.`);
  }
}

// An update replaces the build's JavaScript: it must carry everything the build already had.
function assertUpdateSource(root, build) {
  const ref = build?.gitCommitHash;
  if (!/^[a-f0-9]{40}$/.test(ref ?? '')) throw new Error('EAS build has no verifiable source commit');
  try { git(root, 'merge-base', '--is-ancestor', ref, 'HEAD'); }
  catch { throw new Error(`EAS build commit ${ref.slice(0, 12)} is not part of HEAD: the update would drop what that build ships.`); }
}

function main(args = process.argv.slice(2), root = ROOT) {
  const options = parseArgs(args);
  const apps = options.app === 'all' ? APPS : [options.app];
  if (['sync-versions', 'check-versions'].includes(options.action)) {
    if (options.app !== 'noctalia') throw new Error('Build counter synchronization currently supports --app noctalia only.');
    console.log(JSON.stringify(syncMobileBuildVersions({ root, platform: options.platform || 'all', check: options.action === 'check-versions' }), null, 2));
    return;
  }
  if (options.action === 'verify') {
    apps.forEach(app => verify(root, app));
    // Dreamer's store keys; Meditation's own hook (--app meditation) builds another app.
    if (apps.includes('noctalia')) assertEasStoreBuildEnvironment();
    console.log(`Mobile version metadata consistent: ${apps.join(', ')}`);
    return;
  }
  if (options.action === 'prepare') {
    console.log(JSON.stringify(prepare(root, apps, options.allowMajor), null, 2));
    return;
  }
  if (options.action === 'published') {
    console.log(JSON.stringify(markPublished(root, options.app, options.ref, options), null, 2));
    return;
  }
  if (options.action === 'update') {
    if (options.app !== 'noctalia') throw new Error('Over-the-air updates are configured only for Noctalia');
    const args = updateArgs(options.platform, options.message);
    if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(options.id ?? '')) throw new Error('An update needs --id of the installed EAS store build it targets');
    const appConfig = readJson(root, 'app.json').expo;
    if (!appConfig.updates?.url || appConfig.updates.enabled === false || appConfig.runtimeVersion?.policy !== 'fingerprint') {
      throw new Error('Noctalia store builds must load updates from EAS with a fingerprint runtime version');
    }
    assertClean(root, { allowBuildNumbers: true });
    // An update is a publication to every installed build with this fingerprint: like a web
    // deploy, it ships only the fetched origin/master, clean, with verify:release passed on it.
    const proof = spawnSync(process.execPath, [path.join(root, 'scripts/check-site-publish-proof.mjs'), '--update', '--root', root], { cwd: root, stdio: 'inherit' });
    if (proof.error || proof.status !== 0) throw new Error(`No update published: ${proof.error?.message || 'the release proof of this commit is missing or not passed (see above)'}`);
    const env = updateEnv(readJson(root, 'eas.json'));
    const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const inspected = spawnSync(command, ['--yes', 'eas-cli@28.5.0', 'build:view', options.id, '--json'], {
      cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024,
    });
    if (inspected.error || inspected.status !== 0) throw new Error(`Could not inspect EAS build before the update: ${inspected.error?.message || inspected.status}`);
    let build;
    try { build = JSON.parse(inspected.stdout); }
    catch { throw new Error('EAS build inspection returned invalid JSON; no update published'); }
    const listed = spawnSync(command, ['--yes', 'eas-cli@28.5.0', 'env:list', 'production', '--format', 'short', '--include-sensitive'], {
      cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024,
    });
    if (listed.error || listed.status !== 0) throw new Error(`Could not list the EAS production environment: ${listed.error?.message || listed.status}`);
    assertNoEnvOverlap(profileEnv(readJson(root, 'eas.json'), 'production'), remoteEnv(listed.stdout));
    const resolved = spawnSync(command, ['expo-updates', 'runtimeversion:resolve', '--platform', options.platform], {
      cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024,
    });
    let runtimeVersion;
    try { runtimeVersion = JSON.parse(resolved.stdout).runtimeVersion; }
    catch { throw new Error('Could not resolve the local runtime version; no update published'); }
    assertUpdateTarget(build, options.platform, { projectId: appConfig.extra?.eas?.projectId, version: appConfig.version, runtimeVersion });
    assertUpdateSource(root, build);
    if (options.dryRun) {
      console.log(`Update ready: ${options.platform} ${appConfig.version}, runtime ${runtimeVersion}, channel production, over build ${options.id}. Nothing published.`);
      return;
    }
    const published = spawnSync(command, args, { cwd: root, env, stdio: 'inherit' });
    if (published.error || published.status !== 0) throw new Error(`EAS update failed: ${published.error?.message || published.status}`);
    return;
  }
  if (!['plan', 'check', 'build', 'submit-internal'].includes(options.action)) throw new Error('Usage: mobile-release.js plan|prepare|published|check|verify|build|submit-internal|update|sync-versions|check-versions --app APP [--platform android|ios|all] [--id EAS_BUILD_ID] [--message TEXT] [--dry-run] [--allow-major] [--ref SHA] [--evidence FILE]');
  const plans = apps.map(app => plan(root, app));
  if (options.action === 'plan') {
    console.log(JSON.stringify(plans, null, 2));
    return;
  }
  assertClean(root, { allowBuildNumbers: options.app === 'noctalia' });
  if (plans.some(item => item.level !== 'none')) throw new Error('Unversioned mobile changes. Run release:plan and release:prepare, then commit/merge the release metadata before building.');
  if (options.action === 'check') {
    console.log('Prepared release versions cover all committed mobile changes.');
    return;
  }
  if (options.action === 'submit-internal') {
    const args = internalSubmitArgs(options.platform, options.id);
    const target = internalTarget(root, options.app, options.platform);
    const command = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    const env = { ...process.env, EXPO_NO_DOTENV: '1', NOCTALIA_APP_VARIANT: 'noctalia', EXPO_PUBLIC_APP_VARIANT: 'noctalia' };
    const inspected = spawnSync(command, ['--yes', 'eas-cli@28.5.0', 'build:view', options.id, '--json'], {
      cwd: target.cwd, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 32 * 1024 * 1024,
    });
    if (inspected.error || inspected.status !== 0) throw new Error(`Could not inspect EAS build before submission: ${inspected.error?.message || inspected.status}`);
    let build;
    try { build = JSON.parse(inspected.stdout); }
    catch { throw new Error('EAS build inspection returned invalid JSON; no submission started'); }
    assertInternalBuild(build, options.platform, target);
    // A version keeps its number until it is published, so the number alone cannot tell a
    // build that predates later runtime commits: compare the build's commit on both platforms.
    assertBuildSource(root, build, options.app);
    if (options.platform === 'android') checkSubmission(build, options.id, options.app);
    const submissionLookup = spawnSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', [
      'exec', '--yes', '--package=eas-cli@28.5.0', '--', 'node',
      path.join(root, 'scripts/check-eas-internal-submission.js'),
      '--project-id', target.projectId,
      '--platform', options.platform,
      '--build-id', options.id,
    ], { cwd: target.cwd, env, stdio: 'inherit' });
    if (submissionLookup.error || submissionLookup.status !== 0) {
      throw new Error('EAS submission history check failed; no submission started');
    }
    if (options.dryRun) {
      console.log(`Internal ${options.platform} submission ready: build ${options.id}, EAS submit profile ${options.platform === 'android' ? 'internal' : 'production'}. No submission started.`);
      return;
    }
    const submitted = spawnSync(command, args, { cwd: target.cwd, env, stdio: 'inherit' });
    if (submitted.error || submitted.status !== 0) throw new Error(`EAS internal submission failed: ${submitted.error?.message || submitted.status}`);
    return;
  }
  if (apps.length !== 1 || !['android', 'ios'].includes(options.platform)) throw new Error('Build needs one --app and --platform android|ios');
  // A store build ships what the full local validation proved: the release
  // proof of exactly this commit, checked before anything is sent to EAS.
  const proof = spawnSync(process.execPath, [path.join(root, 'scripts/check-site-publish-proof.mjs'), '--build', '--root', root], { cwd: root, stdio: 'inherit' });
  if (proof.error || proof.status !== 0) throw new Error(`No store build started: ${proof.error?.message || 'the release proof of this commit is missing or not passed (see above)'}`);
  const app = apps[0];
  const profile = app === 'lucid' ? 'lucid-production' : 'production';
  const env = buildEnv(app, profile);
  const preflight = spawnSync(process.execPath, [path.join(root, 'scripts/check-eas-build-inputs.js'), '--app', app, '--platform', options.platform], { cwd: root, env, stdio: 'inherit' });
  if (preflight.error || preflight.status !== 0) throw new Error(`Local EAS build preflight failed; no build started: ${preflight.error?.message || preflight.status}`);
  const result = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', 'eas-cli@28.5.0', 'build', '--platform', options.platform, '--profile', profile], {
    cwd: app === 'meditation' ? path.join(root, 'apps/meditation') : root,
    env,
    stdio: 'inherit',
  });
  if (app === 'noctalia') {
    try {
      const synced = syncMobileBuildVersions({ root, platform: options.platform, env });
      console.log(`EAS counters synchronized locally: ${JSON.stringify(synced)}`);
    } catch (error) {
      throw new Error(`EAS build command returned ${result.status ?? 'an error'}, but local counter sync failed: ${error.message}. Inspect the existing EAS build before retrying a build; run release:versions:sync to retry only synchronization.`);
    }
  }
  if (result.error || result.status !== 0) throw new Error(`EAS build failed: ${result.error?.message || result.status}`);
}

if (require.main === module) {
  try { main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { affects, bump, changeLevel, impliedLevel, markPublished, normalized, plan, prepare, verify, assertEasStoreBuildEnvironment, parseArgs, buildEnv, internalSubmitArgs, internalTarget, assertInternalBuild, assertBuildSource, assertClean, profileEnv, updateEnv, updateArgs, remoteEnv, assertNoEnvOverlap, assertUpdateTarget, assertUpdateSource, main };
