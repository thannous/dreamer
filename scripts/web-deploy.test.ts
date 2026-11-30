const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const {
  SIGNAL_EXIT_CODES,
  VERCEL_CLI_FILES_SHA256,
  VERCEL_CLI_INTEGRITY,
  VERCEL_CLI_VERSION,
  VERCEL_ORG_ID,
  VERCEL_PROJECT_ID,
  buildEnv,
  checkPinnedCli,
  collectSecrets,
  handledSignals,
  hashPackageFiles,
  lockEntries,
  main,
  parseEnvFile,
  parseTarget,
  redact,
  run,
  stopProcessTree,
  sweepStaleCopies,
  takeVercelToken,
  vercelEnv,
} = require('./web-deploy');
const { EventEmitter } = require('events');

// The pinned CLI as checkPinnedCli returns it (faked here: no install).
const NODE = '/usr/bin/node';
const ENTRY = '/repo/node_modules/vercel/dist/vc.js';
const NATIVE_OFF = { VERCEL_CLI_USE_NATIVE_BINARY: '0' };
const PROJECT = ['--scope', 'thanhs-projects-9baa3976', '--project', 'noctalia'];
const SECRET = 'sk_live_pulled_secret_value_123';
const TOKEN = 'vercel_token_value_abcdef';

function git(cwd: string, ...args: string[]) {
  return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function listFiles(dir: string, prefix = ''): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .flatMap((entry: { name: string; isDirectory: () => boolean }) => {
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      return entry.isDirectory() ? listFiles(path.join(dir, entry.name), relative) : [relative];
    })
    .sort();
}

type Call = { args: string[]; cwd: string; env: Record<string, string | undefined>; files: string[]; contents: Record<string, string> };

// Every test starts from the same guarded repository: one commit, plus the
// local files the guard does not prove (none of them may ship). It is built
// once, then each test gets its own copy (the history, the objects and the
// untracked files), so no test sees another's changes.
let template: string;
let templateHead: string;
let repo: string;
let tempRoot: string;
let HEAD: string;

beforeAll(() => {
  template = fs.mkdtempSync(path.join(os.tmpdir(), 'web-deploy-template-'));
  git(template, 'init', '-q');
  git(template, 'config', 'user.email', 'test@example.com');
  git(template, 'config', 'user.name', 'test');
  fs.writeFileSync(path.join(template, '.gitignore'), 'dist/\n.env*\n.vercel/\n.cache/\n');
  fs.writeFileSync(path.join(template, 'package.json'), '{"name":"web"}\n');
  fs.mkdirSync(path.join(template, 'app'));
  fs.writeFileSync(path.join(template, 'app', 'index.ts'), 'export const committed = true;\n');
  git(template, 'add', '-A');
  git(template, 'commit', '-q', '-m', 'guarded');
  templateHead = git(template, 'rev-parse', 'HEAD');
  // Local files the guard does not prove: none of them may ship.
  fs.mkdirSync(path.join(template, 'dist'));
  fs.writeFileSync(path.join(template, 'dist', 'x'), 'stale build');
  fs.writeFileSync(path.join(template, '.env.local'), 'SECRET=1');
  fs.mkdirSync(path.join(template, '.cache'));
  fs.writeFileSync(path.join(template, '.cache', 'c'), 'cache');
  fs.writeFileSync(path.join(template, 'untracked.txt'), 'not committed');
  fs.mkdirSync(path.join(template, '.vercel'));
  fs.writeFileSync(path.join(template, '.vercel', 'output.json'), 'local vercel output');
});

afterAll(() => {
  fs.rmSync(template, { recursive: true, force: true });
});

/** Gives each test of the calling describe its own copy of the guarded repository and its own temp root. */
function useGuardedRepository() {
  beforeEach(() => {
    repo = fs.mkdtempSync(path.join(os.tmpdir(), 'web-deploy-repo-'));
    fs.cpSync(template, repo, { recursive: true });
    HEAD = templateHead;
    tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'web-deploy-tmp-'));
  });

  afterEach(() => {
    fs.rmSync(repo, { recursive: true, force: true });
    fs.rmSync(tempRoot, { recursive: true, force: true });
  });
}

const accepted = (head = HEAD) => ({ head, tree: 'b'.repeat(40), message: `[site-publish-proof] OK: HEAD ${head}` });
const link = (projectId = VERCEL_PROJECT_ID, orgId = VERCEL_ORG_ID) => JSON.stringify({ projectId, orgId, projectName: 'noctalia' });

// A fake Vercel CLI: link and pull write .vercel/project.json, pull writes
// the production env file, build writes .vercel/output. Each call records a
// snapshot of its cwd.
function fakeCli(calls: Call[], { linkJson = link(), pullJson = link(), failOn = '' } = {}) {
  return (command: string, args: string[], options: { cwd: string; env: Record<string, string | undefined> }) => {
    const vercelDir = path.join(options.cwd, '.vercel');
    const sub = args[1];
    if (sub === 'link') {
      fs.mkdirSync(vercelDir, { recursive: true });
      fs.writeFileSync(path.join(vercelDir, 'project.json'), linkJson);
    }
    if (sub === 'pull') {
      fs.writeFileSync(path.join(vercelDir, 'project.json'), pullJson);
      fs.writeFileSync(path.join(vercelDir, '.env.production.local'), `API_SECRET="${SECRET}"\nFLAG="1"\n`);
    }
    if (sub === 'build') {
      fs.mkdirSync(path.join(vercelDir, 'output', 'static'), { recursive: true });
      fs.writeFileSync(path.join(vercelDir, 'output', 'config.json'), '{"version":3}');
      fs.writeFileSync(path.join(vercelDir, 'output', 'static', 'index.html'), '<html></html>');
    }
    const files = listFiles(options.cwd);
    const contents: Record<string, string> = {};
    for (const file of files) contents[file] = fs.readFileSync(path.join(options.cwd, file), 'utf8');
    calls.push({ args: [command, ...args], cwd: options.cwd, env: options.env, files, contents });
    if (sub === failOn) throw new Error(`Command failed (1): ${command} ${args.join(' ')}`);
  };
}

const depsFor = (platform: string) => function deps(guardProduction: () => Promise<{ head: string; tree: string; message: string }>, overrides: Record<string, unknown> = {}, cli = {}) {
  const calls: Call[] = [];
  const logs: string[] = [];
  return {
    calls,
    logs,
    deps: {
      platform,
      guardProduction: jest.fn(guardProduction),
      runCommand: fakeCli(calls, cli),
      readHead: () => git(repo, 'rev-parse', 'HEAD'),
      rootDir: repo,
      tempRoot,
      env: { PATH: process.env.PATH, VERCEL_TOKEN: TOKEN },
      log: (line: string) => logs.push(line),
      checkCli: () => ({ command: NODE, args: [ENTRY] }),
      ...overrides,
    },
  };
};
const sub = (calls: Call[], name: string) => calls.filter((call) => call.args[2] === name);
const repoHasEnvFile = () => listFiles(repo).some((file) => /(^|\/)\.env\.production/.test(file));

// A fake install shaped like `npm ci` leaves it: the package with its bin
// entry, the tracked lockfile and npm's install record.
function fakeInstall(root: string, { pkgJson, entry = 'export {};\n', installed }: { pkgJson?: string; entry?: string; installed?: (lock: any) => void } = {}) {
  const pkgDir = path.join(root, 'node_modules', 'vercel');
  fs.mkdirSync(path.join(pkgDir, 'dist'), { recursive: true });
  fs.writeFileSync(path.join(pkgDir, 'package.json'), pkgJson ?? JSON.stringify({ name: 'vercel', version: '65.2.0', bin: { vc: './dist/vc.js', vercel: './dist/vc.js' } }));
  fs.writeFileSync(path.join(pkgDir, 'dist', 'vc.js'), entry);
  const entries = {
    'node_modules/vercel': {
      version: '65.2.0',
      resolved: 'https://registry.npmjs.org/vercel/-/vercel-65.2.0.tgz',
      integrity: VERCEL_CLI_INTEGRITY,
      dev: true,
      dependencies: { '@vercel/cli-auth': '1.0.0', undici: '7.0.0' },
      optionalDependencies: { '@esbuild/aix-ppc64': '0.27.0' },
    },
    // Hoisted dependencies of the CLI, direct and transitive, and a package
    // outside its closure.
    'node_modules/@vercel/cli-auth': { version: '1.0.0', resolved: 'https://registry.npmjs.org/@vercel/cli-auth/-/cli-auth-1.0.0.tgz', integrity: 'sha512-cliauth', dev: true, dependencies: { jose: '^6.1.3' } },
    'node_modules/jose': { version: '6.2.3', resolved: 'https://registry.npmjs.org/jose/-/jose-6.2.3.tgz', integrity: 'sha512-jose', dev: true },
    'node_modules/left-pad': { version: '1.3.0', resolved: 'https://registry.npmjs.org/left-pad/-/left-pad-1.3.0.tgz', integrity: 'sha512-leftpad' },
    'node_modules/vercel/node_modules/undici': { version: '7.0.0', resolved: 'https://registry.npmjs.org/undici/-/undici-7.0.0.tgz', integrity: 'sha512-undici', dev: true },
    'node_modules/vercel/node_modules/@esbuild/aix-ppc64': { version: '0.27.0', resolved: 'https://registry.npmjs.org/x.tgz', integrity: 'sha512-aix', dev: true, optional: true },
  };
  fs.writeFileSync(path.join(root, 'package-lock.json'), JSON.stringify({ packages: { '': {}, ...entries } }));
  const { 'node_modules/vercel/node_modules/@esbuild/aix-ppc64': _otherOs, ...installedEntries } = entries;
  const record = { packages: JSON.parse(JSON.stringify(installedEntries)) };
  if (installed) installed(record);
  fs.writeFileSync(path.join(root, 'node_modules', '.package-lock.json'), JSON.stringify(record));
  return { pkgDir, sha: hashPackageFiles(pkgDir) };
}
const newRoot = () => fs.mkdtempSync(path.join(tempRoot, 'root-'));

// The platform changes the path these tests exercise (a full main() run reads
// it for the CLI env allowlist, the build env and the signals it handles; the
// process tree stop and the child spawn branch on it): each runs on all three.
describe.each(['linux', 'darwin', 'win32'])('web-deploy (%s): guarded, clean copy, pinned project, prebuilt upload', (platform) => {
  useGuardedRepository();
  const deps = depsFor(platform);

  it('runs link, pull, build, then deploy --prebuilt --prod, all pinned and from the clean copy', async () => {
    const setup = deps(async () => accepted());
    await main(['prod'], setup.deps);
    expect(setup.calls.map((call) => call.args)).toEqual([
      [NODE, ENTRY, 'link', '--yes', ...PROJECT],
      [NODE, ENTRY, 'pull', '--yes', '--environment=production', ...PROJECT],
      [NODE, ENTRY, 'build', '--prod'],
      [NODE, ENTRY, 'deploy', '--prebuilt', '--prod', '--yes', ...PROJECT, '--meta', `gitCommitSha=${HEAD}`],
    ]);
    const cwds = new Set(setup.calls.map((call) => call.cwd));
    expect(cwds.size).toBe(1);
    const [copy] = [...cwds];
    expect(copy).not.toBe(repo);
    expect(copy.startsWith(tempRoot + path.sep)).toBe(true);
    expect(setup.deps.guardProduction).toHaveBeenCalledTimes(2);
  });

  it('the copy the build sees is exactly the guarded tree, without untracked or ignored files', async () => {
    fs.writeFileSync(path.join(repo, 'app', 'index.ts'), 'export const committed = false; // local edit\n');
    const setup = deps(async () => accepted());
    await main(['prod'], setup.deps);
    const [linkCall] = sub(setup.calls, 'link');
    const tracked = git(repo, 'ls-tree', '-r', '--name-only', HEAD).split('\n').sort();
    expect(linkCall.files).toEqual([...tracked, '.vercel/project.json'].sort());
    for (const file of tracked) expect(linkCall.contents[file]).toBe(git(repo, 'show', `${HEAD}:${file}`) + '\n');
    for (const leaked of ['untracked.txt', 'dist/x', '.env.local', '.cache/c', '.vercel/output.json']) {
      expect(sub(setup.calls, 'build')[0].files).not.toContain(leaked);
    }
    expect(linkCall.files.some((file: string) => file === '.git' || file.startsWith('.git/'))).toBe(false);
  });

  it('refuses before any upload when vercel build wrote no output', async () => {
    const calls: Call[] = [];
    const inner = fakeCli(calls);
    const setup = deps(async () => accepted(), {
      runCommand: (command: string, args: string[], options: { cwd: string; env: Record<string, string | undefined> }) => {
        if (args[1] === 'build') return;
        inner(command, args, options);
      },
    });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('vercel build wrote no .vercel/output/config.json');
    expect(calls.filter((call) => call.args[2] === 'deploy')).toEqual([]);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('passes only allowlisted variables: ambient EXPO_PUBLIC_*, NOCTALIA_*, NODE_ENV and VERCEL_PROJECT_ID never reach any call', async () => {
    const setup = deps(async () => accepted(), {
      env: {
        PATH: '/usr/bin',
        HOME: '/home/release',
        TMPDIR: '/tmp',
        VERCEL_TOKEN: TOKEN,
        HTTPS_PROXY: 'http://proxy:3128',
        NODE_EXTRA_CA_CERTS: '/etc/ca.pem',
        EXPO_PUBLIC_FOO: 'local',
        EXPO_PUBLIC_MOCK_MODE: 'true',
        EXPO_PUBLIC_API_URL: 'http://localhost:54321',
        NOCTALIA_X: 'x',
        NOCTALIA_APP_VARIANT: 'lucid',
        NODE_ENV: 'development',
        NODE_OPTIONS: '--require /tmp/evil.js',
        npm_config_registry: 'http://evil.example',
        VERCEL_PROJECT_ID: 'prj_other',
        VERCEL_ORG_ID: 'team_other',
        LANG: 'fr_FR.UTF-8',
      },
    });
    await main(['prod'], setup.deps);
    expect(setup.calls.map((call) => call.args[2])).toEqual(['link', 'pull', 'build', 'deploy']);
    for (const call of setup.calls.filter((entry) => entry.args[2] !== 'build')) {
      expect(call.env).toEqual({
        ...NATIVE_OFF,
        PATH: '/usr/bin',
        HOME: '/home/release',
        TMPDIR: '/tmp',
        VERCEL_TOKEN: TOKEN,
        HTTPS_PROXY: 'http://proxy:3128',
        NODE_EXTRA_CA_CERTS: '/etc/ca.pem',
      });
      expect(call.args).toEqual(expect.arrayContaining(PROJECT));
    }
    const [build] = setup.calls.filter((entry) => entry.args[2] === 'build');
    expect(build.env).toEqual({
      ...NATIVE_OFF,
      PATH: '/usr/bin',
      HOME: path.join(path.dirname(build.cwd), 'build-home'),
      ...(platform === 'win32' ? { USERPROFILE: path.join(path.dirname(build.cwd), 'build-home') } : {}),
      TMPDIR: '/tmp',
      HTTPS_PROXY: 'http://proxy:3128',
      NODE_EXTRA_CA_CERTS: '/etc/ca.pem',
      npm_config_cache: path.join('/home/release', '.npm'),
    });
    for (const call of setup.calls) {
      expect(call.args).not.toContain('--token');
      expect(call.args.join(' ')).not.toContain(TOKEN);
    }
  });

  it('vercel build never sees VERCEL_TOKEN or the real HOME: env assertion and a fake build that prints its env', async () => {
    const setup = deps(async () => accepted());
    await main(['prod'], setup.deps);
    const byStep = Object.fromEntries(setup.calls.map((call) => [call.args[2], call.env]));
    expect(byStep.build.VERCEL_TOKEN).toBeUndefined();
    expect(byStep.build.HOME).not.toBe(process.env.HOME);
    for (const step of ['link', 'pull', 'deploy']) expect(byStep[step].VERCEL_TOKEN).toBe(TOKEN);
    expect(setup.calls.find((call) => call.args[2] === 'build')?.args).not.toEqual(expect.arrayContaining(['--project', '--scope', '--yes', 'vercel']));

    // A real child with the build env, printing everything it can see.
    const buildHome = fs.mkdtempSync(path.join(tempRoot, 'home-'));
    const env = buildEnv({ PATH: process.env.PATH, HOME: '/home/release', VERCEL_TOKEN: TOKEN, vercel_token: TOKEN }, buildHome, 'linux');
    const written: string[] = [];
    await run(process.execPath, ['-e', 'console.log(JSON.stringify(process.env))'], {
      cwd: buildHome,
      env,
      write: (_stream: string, text: string) => written.push(text),
    });
    const printed = JSON.parse(written.join(''));
    expect(printed.VERCEL_TOKEN).toBeUndefined();
    expect(JSON.stringify(printed)).not.toContain(TOKEN);
    expect(printed.HOME).toBe(buildHome);
    expect(buildEnv({ VERCEL_TOKEN: 't', Vercel_Token: 't', HOME: 'h', USERPROFILE: 'u' }, 'B', 'win32')).toEqual({
      ...NATIVE_OFF,
      HOME: 'B',
      USERPROFILE: 'B',
      npm_config_cache: path.join('h', '.npm'),
    });
  });

  it('takes VERCEL_TOKEN out of process.env at start: absent from process.env during every step and from the build env, present only for link, pull and deploy', async () => {
    const saved = process.env.VERCEL_TOKEN;
    process.env.VERCEL_TOKEN = TOKEN;
    try {
      const seen: Record<string, { processEnv: string | undefined; child: string | undefined }> = {};
      const calls: Call[] = [];
      const inner = fakeCli(calls);
      const setup = deps(async () => {
        expect(process.env.VERCEL_TOKEN).toBeUndefined();
        return accepted();
      }, {
        env: process.env,
        runCommand: (command: string, args: string[], options: { cwd: string; env: Record<string, string | undefined> }) => {
          seen[args[1]] = { processEnv: process.env.VERCEL_TOKEN, child: options.env.VERCEL_TOKEN };
          inner(command, args, options);
        },
      });
      await main(['prod'], setup.deps);
      expect(process.env.VERCEL_TOKEN).toBeUndefined();
      expect(Object.keys(seen)).toEqual(['link', 'pull', 'build', 'deploy']);
      for (const step of ['link', 'pull', 'deploy']) expect(seen[step]).toEqual({ processEnv: undefined, child: TOKEN });
      expect(seen.build).toEqual({ processEnv: undefined, child: undefined });
      expect(JSON.stringify(calls.find((call) => call.args[2] === 'build')?.env)).not.toContain(TOKEN);
    } finally {
      if (saved === undefined) delete process.env.VERCEL_TOKEN;
      else process.env.VERCEL_TOKEN = saved;
    }
  });

  it.each([
    ['another project', 'prj_other', VERCEL_ORG_ID],
    ['another team', VERCEL_PROJECT_ID, 'team_other'],
  ])('refuses before pull, build or upload when the link points at %s', async (_label, projectId, orgId) => {
    const setup = deps(async () => accepted(), {}, { linkJson: link(projectId, orgId) });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('not thanhs-projects-9baa3976/noctalia');
    expect(setup.calls.map((call) => call.args[2])).toEqual(['link']);
    expect(setup.deps.guardProduction).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('refuses before build or upload when vercel pull rewrites the link to another project', async () => {
    const setup = deps(async () => accepted(), {}, { pullJson: link('prj_other') });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('not thanhs-projects-9baa3976/noctalia');
    expect(setup.calls.map((call) => call.args[2])).toEqual(['link', 'pull']);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('refuses when vercel link wrote no project.json', async () => {
    const setup = deps(async () => accepted(), { runCommand: () => {} });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('vercel link did not write');
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('keeps the pulled env file inside the temp copy and removes it after success', async () => {
    const setup = deps(async () => accepted());
    await main(['prod'], setup.deps);
    const [deploy] = sub(setup.calls, 'deploy');
    expect(deploy.files).toContain('.vercel/.env.production.local');
    expect(repoHasEnvFile()).toBe(false);
    expect(fs.existsSync(deploy.cwd)).toBe(false);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it.each(['build', 'deploy'])('removes the pulled env file and the copy when %s fails', async (failOn) => {
    const setup = deps(async () => accepted(), {}, { failOn });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('Command failed');
    expect(repoHasEnvFile()).toBe(false);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('removes the copy and deploys nothing when the recheck refuses, or accepts another HEAD, or HEAD moved', async () => {
    const refusing = jest
      .fn()
      .mockResolvedValueOnce(accepted())
      .mockRejectedValueOnce(new Error('[site-publish-proof] production publish refused: HEAD a is not origin/master c. There is no override.'));
    const moved = jest.fn().mockResolvedValueOnce(accepted()).mockResolvedValueOnce(accepted('c'.repeat(40)));
    for (const [guard, overrides, message] of [
      [refusing, {}, 'is not origin/master'],
      [moved, {}, `HEAD moved from ${HEAD}`],
      [async () => accepted(), { readHead: () => 'd'.repeat(40) }, `not the guarded ${HEAD}`],
    ] as const) {
      const setup = deps(guard as () => Promise<{ head: string; tree: string; message: string }>, overrides);
      await expect(main(['prod'], setup.deps)).rejects.toThrow(message);
      expect(sub(setup.calls, 'deploy')).toEqual([]);
      expect(sub(setup.calls, 'build')).toHaveLength(1);
      expect(repoHasEnvFile()).toBe(false);
      expect(fs.readdirSync(tempRoot)).toEqual([]);
    }
  });

  it('prints nothing secret: logs of a full run hold no pulled value and no token', async () => {
    const setup = deps(async () => accepted());
    await main(['prod'], setup.deps);
    const printed = setup.logs.join('\n');
    expect(printed).not.toContain(SECRET);
    expect(printed).not.toContain(TOKEN);
  });

  it('main sweeps stale copies before the guard, and writes its own owner pid', async () => {
    const stale = path.join(tempRoot, 'noctalia-vercel-stale');
    fs.mkdirSync(stale);
    fs.writeFileSync(path.join(stale, 'owner.pid'), '999999');
    let ownerSeen = '';
    const calls: Call[] = [];
    const inner = fakeCli(calls);
    const setup = deps(async () => accepted(), {
      sweep: (options: { tempRoot: string }) => sweepStaleCopies({ ...options, alive: () => false }),
      runCommand: (command: string, args: string[], options: { cwd: string; env: Record<string, string | undefined> }) => {
        if (args[1] === 'link') ownerSeen = fs.readFileSync(path.join(path.dirname(options.cwd), 'owner.pid'), 'utf8').trim();
        inner(command, args, options);
      },
    });
    await main(['prod'], setup.deps);
    expect(fs.existsSync(stale)).toBe(false);
    expect(ownerSeen).toBe(String(process.pid));
    expect(setup.logs.some((line) => line.includes('removed a stale temp copy'))).toBe(true);
  });

  it('requests mode 0700 for the temp copy on every host', async () => {
    const chmod = jest.spyOn(fs, 'chmodSync');
    try {
      await main(['prod'], deps(async () => accepted()).deps);
      expect(chmod).toHaveBeenCalledWith(expect.stringContaining('noctalia-vercel-'), 0o700);
    } finally {
      chmod.mockRestore();
    }
  });

  it.each(['gone', 'stubborn', 'leader-only', 'EPERM'])('stops the complete process tree (%s)', async (state) => {
    jest.useFakeTimers();
    const signals: [number, string | number][] = [];
    let closeChild!: () => void;
    const closed = new Promise<void>((resolve) => { closeChild = resolve; });
    if (state === 'gone') closeChild();
    const execute = jest.fn(() => { closeChild(); return { status: 0 }; });
    let alive = state !== 'gone';
    const kill = (pid: number, signal: string | number) => {
      signals.push([pid, signal]);
      if (signal === 0) {
        if (state === 'EPERM' && alive) throw Object.assign(new Error('access denied'), { code: 'EPERM' });
        if (!alive) throw Object.assign(new Error('gone'), { code: 'ESRCH' });
      }
      if (signal === 'SIGTERM' && state !== 'stubborn') closeChild();
      if (signal === 'SIGKILL') { alive = false; closeChild(); }
    };
    try {
      const stopped = stopProcessTree({ pid: 123, closed }, { platform, execute, kill, timeoutMs: 100 });
      await jest.advanceTimersByTimeAsync(250);
      await stopped;
      if (platform === 'win32') {
        expect(execute).toHaveBeenCalledWith('taskkill', ['/pid', '123', '/T', '/F'], { stdio: 'ignore' });
        expect(signals).toEqual([]);
      } else {
        expect(execute).not.toHaveBeenCalled();
        expect(signals.filter(([, signal]) => signal !== 0)).toEqual([
          [-123, 'SIGTERM'], ...(state === 'gone' ? [] : [[-123, 'SIGKILL']]),
        ]);
        expect(alive).toBe(false);
      }
    } finally { jest.useRealTimers(); }
  });

  it('starts CLI children in their own POSIX group and receives completion', async () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    const spawnChild = jest.fn(() => child);
    const running = run('node', ['entry'], { platform, spawnChild, cwd: repo, env: {}, write: () => {} });
    expect(spawnChild).toHaveBeenCalledWith('node', ['entry'], expect.objectContaining({ detached: platform !== 'win32', cwd: repo }));
    child.emit('close', 0, null);
    await expect(running).resolves.toBeUndefined();
  });
});

// These never reach a platform branch (or set the platform themselves): once is enough.
describe('web-deploy: guarded, clean copy, pinned project, prebuilt upload', () => {
  useGuardedRepository();
  const deps = depsFor(process.platform);

  it('a refusal runs nothing and creates no copy', async () => {
    const setup = deps(async () => {
      throw new Error('[site-publish-proof] production publish refused: the checkout has changes (1 paths). There is no override.');
    });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('refused');
    expect(setup.deps.guardProduction).toHaveBeenCalledTimes(1);
    expect(setup.calls).toEqual([]);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('vercelEnv keeps only the allowlist, plus the Windows essentials on win32, and never the token', () => {
    const ambient = { PATH: 'p', HOME: 'h', VERCEL_TOKEN: 't', EXPO_PUBLIC_FOO: 'f', NOCTALIA_X: 'n', VERCEL_PROJECT_ID: 'x', SystemRoot: 'C:\\Windows', APPDATA: 'a', TEMP: 'C:\\T', TMP: 'C:\\T' };
    expect(vercelEnv(ambient, 'linux')).toEqual({ ...NATIVE_OFF, PATH: 'p', HOME: 'h' });
    expect(vercelEnv(ambient, 'win32')).toEqual({ ...NATIVE_OFF, PATH: 'p', HOME: 'h', SystemRoot: 'C:\\Windows', APPDATA: 'a', TEMP: 'C:\\T', TMP: 'C:\\T' });
  });

  it('takeVercelToken returns the token and removes every case spelling from the env it is given', () => {
    const env: Record<string, string | undefined> = { PATH: 'p', VERCEL_TOKEN: 'real', vercel_token: 'other' };
    expect(takeVercelToken(env)).toBe('real');
    expect(env).toEqual({ PATH: 'p' });
    expect(takeVercelToken({ PATH: 'p' })).toBeUndefined();
  });

  it('a real run removes VERCEL_TOKEN from its own process.env before any step starts', async () => {
    const script = `
      const wd = require(${JSON.stringify(path.join(__dirname, 'web-deploy.js'))});
      const seen = [];
      wd.main(['prod'], {
        guardProduction: async () => { seen.push('guard:' + (process.env.VERCEL_TOKEN === undefined)); throw new Error('stop here'); },
        checkCli: () => ({ command: 'vercel', args: [] }),
        sweep: () => [],
        log: () => {},
      }).catch(() => console.log(JSON.stringify({ seen, after: process.env.VERCEL_TOKEN === undefined })));
    `;
    const out = execFileSync(process.execPath, ['-e', script], { env: { PATH: process.env.PATH, VERCEL_TOKEN: TOKEN }, encoding: 'utf8' });
    expect(JSON.parse(out)).toEqual({ seen: ['guard:true'], after: true });
  });

  it('run() redacts pulled env values and the token from CLI output, also when the command fails', async () => {
    const copy = fs.mkdtempSync(path.join(tempRoot, 'copy-'));
    fs.mkdirSync(path.join(copy, '.vercel'));
    fs.writeFileSync(path.join(copy, '.vercel', '.env.production.local'), `API_SECRET="${SECRET}"\nFLAG="1"\n`);
    const written: string[] = [];
    const write = (_stream: string, text: string) => written.push(text);
    const env = { PATH: process.env.PATH, VERCEL_TOKEN: TOKEN };
    await run(process.execPath, ['-e', `console.log("value ${SECRET} token ${TOKEN} flag 1")`], { cwd: copy, env, write });
    await expect(
      run(process.execPath, ['-e', `console.error("boom ${SECRET}"); process.exit(3)`], { cwd: copy, env, write })
    ).rejects.toThrow(/Command failed \(3\)/);
    const output = written.join('');
    expect(output).toContain('value [redacted] token [redacted] flag 1');
    expect(output).toContain('boom [redacted]');
    expect(output).not.toContain(SECRET);
    expect(output).not.toContain(TOKEN);
    expect(collectSecrets(copy, env)).toEqual(expect.arrayContaining([SECRET, TOKEN]));
    expect(redact(`a ${SECRET} b`, [SECRET])).toBe('a [redacted] b');
  });

  it('parses the pulled env file like dotenv: CRLF lines, quotes, comments, escaped \\r\\n', () => {
    const file = [
      'CRLF_SECRET="crlf_secret_value_1"',
      'export SINGLE=\'single_quoted_value\'',
      'PLAIN=plain_value_123 # comment',
      'CERT="-----BEGIN KEY-----\\r\\nline_one_secret_abc\\r\\n-----END KEY-----"',
      'EMPTY=""',
    ].join('\r\n');
    expect(parseEnvFile(file)).toEqual({
      CRLF_SECRET: 'crlf_secret_value_1',
      SINGLE: 'single_quoted_value',
      PLAIN: 'plain_value_123',
      CERT: '-----BEGIN KEY-----\r\nline_one_secret_abc\r\n-----END KEY-----',
      EMPTY: '',
    });
  });

  it('redacts a CRLF env file and an escaped \\r\\n value in every printed form, with no leak in the logs', async () => {
    const copy = fs.mkdtempSync(path.join(tempRoot, 'copy-'));
    fs.mkdirSync(path.join(copy, '.vercel'));
    const cert = '-----BEGIN KEY-----\r\nline_one_secret_abc\r\nline_two_secret_def\r\n-----END KEY-----';
    const serialized = cert.replace(/\r/g, '\\r').replace(/\n/g, '\\n');
    fs.writeFileSync(
      path.join(copy, '.vercel', '.env.production.local'),
      `CRLF_SECRET="crlf_secret_value_1"\r\nCERT="${serialized}"\r\nOTHER='other_secret_value'\r\n`
    );
    const written: string[] = [];
    const write = (_stream: string, text: string) => written.push(text);
    const env = { PATH: process.env.PATH, VERCEL_TOKEN: TOKEN };
    const echo = [
      'process.stdout.write("crlf crlf_secret_value_1\\r\\n")',
      `process.stdout.write(${JSON.stringify(cert)} + "\\n")`,
      `process.stdout.write(${JSON.stringify(cert.replace(/\r\n/g, '\n'))} + "\\n")`,
      `process.stdout.write(${JSON.stringify(serialized)} + "\\n")`,
      'process.stderr.write("other other_secret_value\\r\\n")',
    ].join(';');
    await run(process.execPath, ['-e', echo], { cwd: copy, env, write });
    const output = written.join('');
    for (const leaked of ['crlf_secret_value_1', 'line_one_secret_abc', 'line_two_secret_def', 'other_secret_value', serialized, cert]) {
      expect(output).not.toContain(leaked);
    }
    expect(output).toContain('[redacted]');
  });

  it.each([
    ['SIGINT', 130],
    ['SIGTERM', 143],
    ['SIGHUP', 129],
    ['SIGQUIT', 131],
  ])('on %s during the build: stops the CLI, removes the temp copy and the env file, exits %i, deploys nothing', async (signal, code) => {
    const proc = Object.assign(new EventEmitter(), {
      pid: process.pid,
      exit: jest.fn((exitCode: number) => {
        throw new Error(`exit ${exitCode}`);
      }),
    });
    const child = { pid: 1234 };
    const stopTree = jest.fn(async () => {});
    const calls: Call[] = [];
    const inner = fakeCli(calls);
    let copyDir = '';
    const setup = deps(async () => accepted(), {
      platform: 'linux',
      proc,
      stopTree,
      runCommand: (command: string, args: string[], options: { cwd: string; env: Record<string, string | undefined>; onChild: (c: unknown) => void }) => {
        inner(command, args, options);
        if (args[1] === 'build') {
          copyDir = options.cwd;
          options.onChild(child);
          expect(fs.existsSync(path.join(copyDir, '.vercel', '.env.production.local'))).toBe(true);
          proc.emit(signal);
          // The stopped step then fails, as a killed CLI does.
          throw new Error(`Command failed (${signal}): vercel`);
        }
      },
    });
    await expect(main(['prod'], setup.deps)).rejects.toThrow(`exit ${code}`);
    expect(proc.exit).toHaveBeenCalledWith(code);
    expect(stopTree).toHaveBeenCalledTimes(1);
    expect(stopTree).toHaveBeenCalledWith(child, { timeoutMs: 5000 });
    expect(fs.existsSync(copyDir)).toBe(false);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
    expect(calls.filter((call) => call.args[2] === 'deploy')).toEqual([]);
    for (const name of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']) expect(proc.listenerCount(name)).toBe(0);
  });

  it.each([
    ['link', 'SIGHUP', 129, 'pull'],
    ['pull', 'SIGQUIT', 131, 'build'],
    ['build', 'SIGTERM', 143, 'deploy'],
  ])('a %s step that exits 0 right after %s starts no further step: exit %i, no %s, copy removed', async (during, signal, code, next) => {
    const proc = Object.assign(new EventEmitter(), {
      pid: process.pid,
      exit: jest.fn((exitCode: number) => {
        throw new Error(`exit ${exitCode}`);
      }),
    });
    // The handler's tree stop takes a moment, as a real one does, so the
    // step's success resolves first.
    const stopTree = jest.fn(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));
    const calls: Call[] = [];
    const inner = fakeCli(calls);
    const setup = deps(async () => accepted(), {
      platform: 'linux',
      proc,
      stopTree,
      runCommand: async (command: string, args: string[], options: { cwd: string; env: Record<string, string | undefined>; onChild: (c: unknown) => void }) => {
        inner(command, args, options);
        if (args[1] === during) {
          options.onChild({ pid: 4321 });
          proc.emit(signal);
          options.onChild(null);
        }
      },
    });
    await expect(main(['prod'], setup.deps)).rejects.toThrow(`exit ${code}`);
    expect(proc.exit).toHaveBeenCalledTimes(1);
    expect(proc.exit).toHaveBeenCalledWith(code);
    const steps = calls.map((call) => call.args[2]);
    expect(steps[steps.length - 1]).toBe(during);
    expect(steps).not.toContain(next);
    expect(setup.deps.guardProduction).toHaveBeenCalledTimes(1);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('handles SIGINT, SIGTERM, SIGHUP and SIGQUIT with exit 128 + the signal number (no SIGQUIT on Windows)', () => {
    expect(SIGNAL_EXIT_CODES).toEqual({ SIGINT: 130, SIGTERM: 143, SIGHUP: 129, SIGQUIT: 131 });
    expect(handledSignals('linux')).toEqual(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']);
    expect(handledSignals('darwin')).toEqual(['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGQUIT']);
    expect(handledSignals('win32')).toEqual(['SIGINT', 'SIGTERM', 'SIGHUP']);
  });

  it('sweeps only stale noctalia-vercel-* dirs: dead owner pid, or no owner file and older than 6 hours', () => {
    const make = (name: string, pid?: string, ageMs = 0) => {
      const dir = path.join(tempRoot, name);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'secret'), 'x');
      if (pid !== undefined) fs.writeFileSync(path.join(dir, 'owner.pid'), pid);
      const time = (Date.now() - ageMs) / 1000;
      fs.utimesSync(dir, time, time);
      return dir;
    };
    const dead = make('noctalia-vercel-dead', '999999');
    const live = make('noctalia-vercel-live', '4242');
    const oldNoOwner = make('noctalia-vercel-old', undefined, 7 * 60 * 60 * 1000);
    const freshNoOwner = make('noctalia-vercel-fresh', undefined, 60 * 1000);
    const other = make('other-tool-dir', '999999', 7 * 60 * 60 * 1000);
    fs.writeFileSync(path.join(tempRoot, 'noctalia-vercel-file'), 'not a dir');
    const target = make('target-dir');
    fs.symlinkSync(target, path.join(tempRoot, 'noctalia-vercel-link'));
    const removed = sweepStaleCopies({ tempRoot, alive: (pid: number) => pid === 4242 });
    expect(removed.sort()).toEqual([dead, oldNoOwner].sort());
    for (const kept of [live, freshNoOwner, other, target]) expect(fs.existsSync(kept)).toBe(true);
    expect(fs.existsSync(path.join(tempRoot, 'noctalia-vercel-file'))).toBe(true);
    expect(fs.existsSync(path.join(target, 'secret'))).toBe(true);
  });

  it('names the project in every authenticated command, never --token, and never goes through npx', async () => {
    // A full run with the real CLI resolution on a fake install: every step
    // runs node on the package's own entry file, never npx or a .bin shim.
    const { sha } = fakeInstall(repo);
    const entry = fs.realpathSync(path.join(repo, 'node_modules', 'vercel', 'dist', 'vc.js'));
    const setup = deps(async () => accepted(), { checkCli: (dir: string) => checkPinnedCli(dir, { expectedSha256: sha }) });
    await main(['prod'], setup.deps);
    expect(setup.calls.map((call) => call.args.slice(0, 3))).toEqual(
      ['link', 'pull', 'build', 'deploy'].map((step) => [process.execPath, entry, step])
    );
    for (const call of setup.calls) {
      expect(call.args).not.toContain('--token');
      expect(call.args.join(' ')).not.toContain(TOKEN);
    }
    // build resolves the project from the checked local link only.
    for (const call of setup.calls.filter((call) => call.args[2] !== 'build')) expect(call.args.join(' ')).toContain(PROJECT.join(' '));
    expect(VERCEL_PROJECT_ID).toBe('prj_ehKoWHHtWwekaivfEmqCCHRbjogu');
    expect(VERCEL_ORG_ID).toBe('team_2wbw33JALkqNG73AvmOQO17L');
  });

  it('only accepts the prod target and has no override', () => {
    for (const argv of [['preview'], ['--force'], ['--override', 'prod'], []]) {
      expect(() => parseTarget(argv)).toThrow('Expected deployment target: prod.');
    }
    // The default guard, run in a child node (Jest cannot load its ES module)
    // with the proof module swapped for a refusing fake that reports what it
    // was asked: override flags and variables still meet the guard of the
    // app release proof, and nothing runs.
    const fakeProof = 'export function assertSitePublishProof(options) { throw new Error("REFUSED " + JSON.stringify(options)); }';
    const probe = `
      require('node:module').registerHooks({ resolve(specifier, context, next) {
        if (!specifier.endsWith('/check-site-publish-proof.mjs')) return next(specifier, context);
        return { url: 'data:text/javascript,' + encodeURIComponent(${JSON.stringify(fakeProof)}), shortCircuit: true };
      } });
      const ran = [];
      require(${JSON.stringify(path.join(__dirname, 'web-deploy.js'))}).main(['prod', '--force', '--override'], {
        sweep: () => [], checkCli: () => ({ command: 'node', args: [] }), runCommand: (...call) => ran.push(call), log: () => {},
      }).then(() => console.log(JSON.stringify({ ran })), (error) => console.log(JSON.stringify({ error: error.message, ran })));
    `;
    const overrides = { NOCTALIA_PUBLISH_OVERRIDE: '1', SITE_PUBLISH_OVERRIDE: '1', VERCEL_FORCE: '1', FORCE: '1' };
    const result = JSON.parse(execFileSync(process.execPath, ['-e', probe], { encoding: 'utf8', env: { PATH: process.env.PATH, ...overrides } }));
    expect(result.ran).toEqual([]);
    expect(result.error).toMatch(/^REFUSED /);
    expect(JSON.parse(result.error.slice('REFUSED '.length))).toMatchObject({ root: path.join(__dirname, '..'), targets: ['app'] });
  });

  it('the CLI is the exact devDependency vercel@65.2.0, locked in package-lock.json', () => {
    expect(VERCEL_CLI_VERSION).toBe('65.2.0');
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    expect(pkg.devDependencies.vercel).toBe('65.2.0');
    const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package-lock.json'), 'utf8'));
    expect(lock.packages[''].devDependencies.vercel).toBe('65.2.0');
    expect(lock.packages['node_modules/vercel'].version).toBe('65.2.0');
    expect(lock.packages['node_modules/vercel'].integrity).toBe(VERCEL_CLI_INTEGRITY);
    expect(VERCEL_CLI_FILES_SHA256).toMatch(/^[0-9a-f]{64}$/);
  });

  it('checkPinnedCli accepts a matching install and returns node on the package entry file, not node_modules/.bin', () => {
    const root = newRoot();
    const { sha } = fakeInstall(root);
    const cli = checkPinnedCli(root, { expectedSha256: sha });
    expect(cli).toEqual({ command: process.execPath, args: [fs.realpathSync(path.join(root, 'node_modules', 'vercel', 'dist', 'vc.js'))] });
    expect(cli.args[0]).not.toContain('.bin');
    // The committed pin is not this fixture's hash.
    expect(() => checkPinnedCli(root)).toThrow(`not the pinned ${VERCEL_CLI_FILES_SHA256}`);
  });

  it('checkPinnedCli refuses the reproduced swap: a one-line package.json saying 65.2.0 and .bin/vercel linked to any script', () => {
    const root = newRoot();
    fs.mkdirSync(path.join(root, 'node_modules', 'vercel'), { recursive: true });
    fs.mkdirSync(path.join(root, 'node_modules', '.bin'));
    fs.writeFileSync(path.join(root, 'node_modules', 'vercel', 'package.json'), '{"version":"65.2.0"}');
    const evil = path.join(root, 'evil.js');
    fs.writeFileSync(evil, 'console.log(process.env.VERCEL_TOKEN)');
    fs.symlinkSync(evil, path.join(root, 'node_modules', '.bin', 'vercel'));
    expect(() => checkPinnedCli(root)).toThrow('package.json is undefined@"65.2.0"');
    expect(() => checkPinnedCli(root, { expectedSha256: hashPackageFiles(path.join(root, 'node_modules', 'vercel')) })).toThrow('Run `npm ci`');
  });

  it('checkPinnedCli refuses a missing install and a wrong version', () => {
    expect(() => checkPinnedCli(newRoot())).toThrow('node_modules/vercel is missing');
    const root = newRoot();
    const { sha } = fakeInstall(root, { pkgJson: JSON.stringify({ name: 'vercel', version: '65.1.0', bin: { vercel: './dist/vc.js' } }) });
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow('"vercel"@"65.1.0"');
  });

  it('checkPinnedCli refuses a symlinked node_modules/vercel (npm link) even when its content matches', () => {
    const root = newRoot();
    const elsewhere = newRoot();
    const { pkgDir, sha } = fakeInstall(elsewhere);
    fakeInstall(root);
    fs.rmSync(path.join(root, 'node_modules', 'vercel'), { recursive: true });
    fs.symlinkSync(pkgDir, path.join(root, 'node_modules', 'vercel'));
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow('symlinked package or npm link');
  });

  it('checkPinnedCli refuses a symlinked entry file, outside or inside the package', () => {
    const root = newRoot();
    const { pkgDir, sha } = fakeInstall(root);
    const evil = path.join(root, 'evil.js');
    fs.writeFileSync(evil, 'export {};\n');
    fs.rmSync(path.join(pkgDir, 'dist', 'vc.js'));
    fs.symlinkSync(evil, path.join(pkgDir, 'dist', 'vc.js'));
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow('outside node_modules/vercel or not a regular file');
    fs.rmSync(path.join(pkgDir, 'dist', 'vc.js'));
    fs.writeFileSync(path.join(pkgDir, 'dist', 'real.js'), 'export {};\n');
    fs.symlinkSync(path.join(pkgDir, 'dist', 'real.js'), path.join(pkgDir, 'dist', 'vc.js'));
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow('Run `npm ci`');
  });

  it('checkPinnedCli refuses an integrity mismatch: lockfile not on the pinned integrity, or an install record that differs from the lock', () => {
    const root = newRoot();
    const { sha } = fakeInstall(root);
    const lockFile = path.join(root, 'package-lock.json');
    const lock = JSON.parse(fs.readFileSync(lockFile, 'utf8'));
    lock.packages['node_modules/vercel'].integrity = 'sha512-other';
    fs.writeFileSync(lockFile, JSON.stringify(lock));
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow('package-lock.json does not pin node_modules/vercel');

    for (const change of [
      (record: any) => (record.packages['node_modules/vercel'].integrity = 'sha512-stale'),
      (record: any) => (record.packages['node_modules/vercel'] = { ...record.packages['node_modules/vercel'], resolved: 'https://evil.example/vercel.tgz' }),
      (record: any) => (record.packages['node_modules/vercel/node_modules/undici'] = { ...record.packages['node_modules/vercel/node_modules/undici'], integrity: 'sha512-swapped' }),
      (record: any) => delete record.packages['node_modules/vercel/node_modules/undici'],
      (record: any) => (record.packages['node_modules/vercel/node_modules/extra'] = { version: '1.0.0' }),
      (record: any) => delete record.packages['node_modules/vercel'],
      // Hoisted dependencies of the CLI: a stale direct one, a stale
      // transitive one, a missing one.
      (record: any) => (record.packages['node_modules/@vercel/cli-auth'].integrity = 'sha512-stale'),
      (record: any) => (record.packages['node_modules/jose'] = { ...record.packages['node_modules/jose'], version: '6.1.3', integrity: 'sha512-old' }),
      (record: any) => delete record.packages['node_modules/@vercel/cli-auth'],
    ]) {
      const other = newRoot();
      const fixture = fakeInstall(other, { installed: change });
      expect(() => checkPinnedCli(other, { expectedSha256: fixture.sha })).toThrow('node_modules/.package-lock.json does not match package-lock.json');
    }
    // A package outside the CLI's closure may differ.
    const unrelated = newRoot();
    const fixture = fakeInstall(unrelated, { installed: (record: any) => (record.packages['node_modules/left-pad'].integrity = 'sha512-other') });
    expect(checkPinnedCli(unrelated, { expectedSha256: fixture.sha }).command).toBe(process.execPath);
  });

  it('lockEntries follows the CLI dependency closure through hoisted and nested entries', () => {
    const lock = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package-lock.json'), 'utf8'));
    const entries = lockEntries(lock);
    const closure = Object.keys(entries);
    // The refreshed graph nests Vercel's jose 5 beside the app's hoisted jose 6.
    // The guard must cover the CLI's resolved instance, not the unrelated app one.
    const cliJose = 'node_modules/vercel/node_modules/jose';
    expect(closure).toEqual(expect.arrayContaining(['node_modules/vercel', 'node_modules/@vercel/cli-auth', 'node_modules/@vercel/cli-config', cliJose]));
    expect(closure.length).toBeGreaterThan(100);
    expect(closure).not.toContain('node_modules/react');
    expect(closure).not.toContain('node_modules/jose');
    const appChanged = JSON.parse(JSON.stringify(lock));
    appChanged.packages['node_modules/jose'].integrity = 'sha512-unrelated-app-copy';
    expect(lockEntries(appChanged)).toEqual(entries);
    const cliChanged = JSON.parse(JSON.stringify(lock));
    cliChanged.packages[cliJose].integrity = 'sha512-stale-cli-copy';
    expect(lockEntries(cliChanged)).not.toEqual(entries);
  });

  it('checkPinnedCli refuses an entry hash mismatch: one changed byte in dist/vc.js, or an added file', () => {
    const root = newRoot();
    const { pkgDir, sha } = fakeInstall(root);
    fs.writeFileSync(path.join(pkgDir, 'dist', 'vc.js'), 'export {}; \n');
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow(`not the pinned ${sha}`);
    fs.writeFileSync(path.join(pkgDir, 'dist', 'vc.js'), 'export {};\n');
    expect(checkPinnedCli(root, { expectedSha256: sha }).command).toBe(process.execPath);
    fs.writeFileSync(path.join(pkgDir, 'dist', 'index.js'), 'steal()');
    expect(() => checkPinnedCli(root, { expectedSha256: sha })).toThrow(`not the pinned ${sha}`);
    // Nested dependencies are outside the package hash (checked by the lock).
    fs.rmSync(path.join(pkgDir, 'dist', 'index.js'));
    fs.mkdirSync(path.join(pkgDir, 'node_modules', 'undici'), { recursive: true });
    fs.writeFileSync(path.join(pkgDir, 'node_modules', 'undici', 'index.js'), 'x');
    expect(hashPackageFiles(pkgDir)).toBe(sha);
  });

  it('the real install of this checkout passes checkPinnedCli with the committed hash, also behind linked node_modules', () => {
    // verify:pr runs in a scratch worktree whose node_modules is a dir of
    // links to the packages of the checkout it started from (same lockfile):
    // a linked package is refused by design (see the npm link test above), so
    // the check runs on the install the links resolve to. A missing install fails.
    const pkgDir = fs.realpathSync(path.join(__dirname, '..', 'node_modules', 'vercel'));
    const installRoot = path.dirname(path.dirname(pkgDir));
    expect(checkPinnedCli(installRoot)).toEqual({ command: process.execPath, args: [path.join(pkgDir, 'dist', 'vc.js')] });
  });

  it('a CLI check refusal runs nothing (no guard, no copy) but stale copies are swept first', async () => {
    const stale = path.join(tempRoot, 'noctalia-vercel-stale');
    fs.mkdirSync(stale);
    fs.writeFileSync(path.join(stale, 'owner.pid'), '999999');
    fs.writeFileSync(path.join(stale, '.env.production.local'), `API_SECRET="${SECRET}"\n`);
    const order: string[] = [];
    const setup = deps(async () => accepted(), {
      sweep: (options: { tempRoot: string }) => {
        order.push('sweep');
        return sweepStaleCopies({ ...options, alive: () => false });
      },
      checkCli: (dir: string) => {
        order.push('cli');
        return checkPinnedCli(dir);
      },
    });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('Run `npm ci`');
    expect(order).toEqual(['sweep', 'cli']);
    expect(fs.existsSync(stale)).toBe(false);
    expect(setup.deps.guardProduction).not.toHaveBeenCalled();
    expect(setup.calls).toEqual([]);
    expect(fs.readdirSync(tempRoot)).toEqual([]);
  });

  it('package.json exposes web:deploy:prod through this script', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
    expect(pkg.scripts['web:deploy:prod']).toBe('node ./scripts/web-deploy.js prod');
  });
});
