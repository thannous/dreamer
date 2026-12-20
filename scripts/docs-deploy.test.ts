const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const {
  buildWranglerDeployArgs,
  loadCloudflarePagesConfig,
  main,
} = require('./docs-deploy');
const {
  assertDeployStaging,
  createDeployStaging,
} = require('./lib/docs-deploy-staging');

const { directoryDigest, retainStage, verifyStage, openStage } = require('./lib/site-release');

describe('docs-deploy helpers', () => {
  let tmpRoot: string;

  beforeEach(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-deploy-'));
    fs.mkdirSync(path.join(tmpRoot, 'docs-src', 'config'), { recursive: true });
    fs.writeFileSync(
      path.join(tmpRoot, 'docs-src', 'config', 'cloudflare-pages.json'),
      JSON.stringify({
        projectName: 'noctalia',
        previewBranch: 'preview',
        productionBranch: 'main',
        rootDirectory: '',
        buildCommand: 'npm run docs:build && npm run docs:check',
        buildOutputDirectory: 'docs',
      }),
      'utf8'
    );
  });

  afterEach(() => {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('loads the Cloudflare Pages direct upload config', () => {
    expect(loadCloudflarePagesConfig(tmpRoot)).toEqual({
      projectName: 'noctalia',
      previewBranch: 'preview',
      productionBranch: 'main',
      rootDirectory: '',
      buildCommand: 'npm run docs:build && npm run docs:check',
      buildOutputDirectory: 'docs',
    });
  });

  it.each([' preview', 'preview ', '\tpreview', 'preview\n'])(
    'refuses a preview whose raw config previewBranch is %j, through the real loader, before any build',
    async (previewBranch) => {
      const configPath = path.join(tmpRoot, 'docs-src', 'config', 'cloudflare-pages.json');
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      fs.writeFileSync(configPath, JSON.stringify({ ...raw, previewBranch }), 'utf8');
      const config = loadCloudflarePagesConfig(tmpRoot);
      expect(config.previewBranch).toBe(previewBranch);
      expect(() => buildWranglerDeployArgs(config, 'preview', '/tmp/x', 'a'.repeat(40))).toThrow('Preview refused');
      const calls: string[][] = [];
      await expect(
        main(['preview'], {
          loadConfig: () => loadCloudflarePagesConfig(tmpRoot),
          runCommand: (command: string, args: string[]) => {
            calls.push([command, ...args]);
          },
          createStaging: jest.fn(),
          log: () => {},
        })
      ).rejects.toThrow('Preview refused');
      expect(calls).toEqual([]);
    }
  );

  it('builds a preview Wrangler deployment command from config', () => {
    const config = loadCloudflarePagesConfig(tmpRoot);

    expect(buildWranglerDeployArgs(config, 'preview')).toEqual([
      'wrangler',
      'pages',
      'deploy',
      'docs',
      '--project-name',
      'noctalia',
      '--branch',
      'preview',
    ]);
  });

  it('builds a production Wrangler deployment command from config', () => {
    const config = loadCloudflarePagesConfig(tmpRoot);

    expect(buildWranglerDeployArgs(config, 'prod')).toEqual([
      'wrangler',
      'pages',
      'deploy',
      'docs',
      '--project-name',
      'noctalia',
      '--branch',
      'main',
    ]);
  });

  it('records the publish SHA with the documented Wrangler flags', () => {
    const config = loadCloudflarePagesConfig(tmpRoot);
    const sha = '0123456789abcdef0123456789abcdef01234567';

    expect(buildWranglerDeployArgs(config, 'prod', '/tmp/noctalia-pages/public', sha)).toEqual([
      'wrangler',
      'pages',
      'deploy',
      '/tmp/noctalia-pages/public',
      '--project-name',
      'noctalia',
      '--branch',
      'main',
      '--commit-hash',
      sha,
    ]);
  });

  it('deploys an explicitly supplied clean staging directory', () => {
    const config = loadCloudflarePagesConfig(tmpRoot);

    expect(buildWranglerDeployArgs(config, 'prod', '/tmp/noctalia-pages/public')).toEqual([
      'wrangler',
      'pages',
      'deploy',
      '/tmp/noctalia-pages/public',
      '--project-name',
      'noctalia',
      '--branch',
      'main',
    ]);
  });

  it('stages runtime files while excluding source and audit artifacts', () => {
    const docsDir = path.join(tmpRoot, 'docs');
    for (const directory of ['css', 'js', 'en', 'fr', 'es', 'de', 'it', 'pt-br', 'scripts', 'data', 'video/intro']) {
      fs.mkdirSync(path.join(docsDir, directory), { recursive: true });
    }
    for (const fileName of [
      'index.html',
      'sitemap.xml',
      'robots.txt',
      '_headers',
      '_redirects',
      'llms.txt',
    ]) {
      fs.writeFileSync(path.join(docsDir, fileName), fileName, 'utf8');
    }
    fs.writeFileSync(path.join(docsDir, 'css', 'site.css'), 'body{}', 'utf8');
    fs.writeFileSync(path.join(docsDir, 'js', 'site.js'), 'void 0;', 'utf8');
    for (const lang of ['en', 'fr', 'es', 'de', 'it', 'pt-br']) {
      fs.writeFileSync(path.join(docsDir, lang, 'index.html'), `<h1>${lang}</h1>`, 'utf8');
    }
    fs.writeFileSync(path.join(docsDir, 'en', 'about.html'), '<h1>About</h1>', 'utf8');
    fs.writeFileSync(path.join(docsDir, 'AGENTS.md'), 'internal', 'utf8');
    fs.writeFileSync(path.join(docsDir, 'scripts', 'build.js'), 'internal', 'utf8');
    fs.writeFileSync(path.join(docsDir, 'data', 'symbols.json'), '{}', 'utf8');
    const dataset = 'data/dream-journal-apps-comparison-2026.csv';
    const symbolIndex = 'data/dream-symbol-index-2026-12-12.csv';
    fs.writeFileSync(path.join(docsDir, symbolIndex), 'id,category,en\ncrowd,people,Crowd\n');
    const video = 'video/noctalia-product-walkthrough-en-2026-07.mp4';
    const intro = 'video/intro/noctalia-intro-1280.webm';
    fs.writeFileSync(path.join(docsDir, dataset), 'app,platform\nNoctalia,Android\n');
    fs.writeFileSync(path.join(docsDir, 'data', 'private-feedback.csv'), 'private');
    fs.writeFileSync(path.join(docsDir, video), Buffer.from([0, 1, 2, 3]));
    fs.writeFileSync(path.join(docsDir, intro), Buffer.from([4, 5, 6, 7]));

    const stageRoot = path.join(tmpRoot, 'stage');
    const staging = createDeployStaging({ docsDir, tempRoot: stageRoot });

    expect(fs.existsSync(path.join(staging.deployDir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(staging.deployDir, 'css', 'site.css'))).toBe(true);
    expect(fs.existsSync(path.join(staging.deployDir, 'pt-br', 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(staging.deployDir, 'AGENTS.md'))).toBe(false);
    expect(fs.existsSync(path.join(staging.deployDir, 'scripts'))).toBe(false);
    for (const publicFile of [dataset, symbolIndex, video, intro]) {
      expect(fs.readFileSync(path.join(staging.deployDir, publicFile)))
        .toEqual(fs.readFileSync(path.join(docsDir, publicFile)));
    }
    expect(fs.readdirSync(path.join(staging.deployDir, 'data')).sort())
      .toEqual([path.basename(dataset), path.basename(symbolIndex)]);
    const digest = directoryDigest(staging.deployDir);
    expect(() => openStage(digest, tmpRoot)).toThrow('Missing site artifact');
    retainStage(tmpRoot, staging.deployDir, digest);
    const copy = openStage(digest, tmpRoot);
    try {
      verifyStage(copy.deployDir, digest);
      fs.writeFileSync(path.join(copy.deployDir, 'index.html'), 'modified');
      expect(() => verifyStage(copy.deployDir, digest)).toThrow('differs');
      fs.copyFileSync(path.join(staging.deployDir, 'index.html'), path.join(copy.deployDir, 'index.html'));
      fs.renameSync(path.join(copy.deployDir, 'en/about.html'), path.join(copy.deployDir, 'en/new.html'));
      expect(() => verifyStage(copy.deployDir, digest)).toThrow('differs');
      if (process.platform !== 'win32') {
        fs.symlinkSync('index.html', path.join(copy.deployDir, 'link'));
        expect(() => verifyStage(copy.deployDir, digest)).toThrow('non-file');
      }
    } finally { copy.cleanup(); }
    expect(fs.existsSync(copy.deployDir)).toBe(false);
    expect(() => openStage('c'.repeat(64), tmpRoot)).toThrow('differs');
    // A public CSV exception must not allow another data export into an upload.
    fs.writeFileSync(path.join(staging.deployDir, 'data', 'private-feedback.csv'), 'private');
    expect(() => assertDeployStaging(staging.deployDir)).toThrow('internal artifact in deployment: data/private-feedback.csv');
  });

  it('rejects incomplete Cloudflare Pages config', () => {
    fs.writeFileSync(
      path.join(tmpRoot, 'docs-src', 'config', 'cloudflare-pages.json'),
      JSON.stringify({ projectName: 'noctalia' }),
      'utf8'
    );

    expect(() => loadCloudflarePagesConfig(tmpRoot)).toThrow(/previewBranch/i);
  });
});

describe('docs-deploy production guard', () => {
  const HEAD = 'a'.repeat(40);
  const config = {
    projectName: 'noctalia',
    previewBranch: 'preview',
    productionBranch: 'master',
    rootDirectory: '',
    buildCommand: 'npm run docs:build && npm run docs:check',
    buildOutputDirectory: 'docs',
  };
  const accepted = (head = HEAD) => ({ head, siteArtifact: 'f'.repeat(64), tree: 'b'.repeat(40), message: `[site-publish-proof] OK: HEAD ${head}` });

  function deps(guardProduction: () => Promise<{ head: string; tree: string; message: string }>, overrides: Record<string, unknown> = {}) {
    const calls: string[][] = [];
    const cleanup = jest.fn();
    return {
      calls,
      cleanup,
      deps: {
        guardProduction: jest.fn(guardProduction),
        runCommand: (command: string, args: string[]) => {
          calls.push([command, ...args]);
        },
        loadConfig: () => config,
        loadStage: jest.fn(() => ({ deployDir: '/tmp/staging', cleanup })),
        checkStage: jest.fn(),
        createStaging: jest.fn(() => ({ deployDir: '/tmp/staging', cleanup })),
        summarizeStaging: () => ({ files: 1, bytes: 1 }),
        readHead: () => HEAD,
        log: () => {},
        ...overrides,
      },
    };
  }
  const wranglerCalls = (calls: string[][]) => calls.filter((call) => call[0] === 'npx');

  it('refuses a production publish before any build or upload when the guard refuses', async () => {
    const setup = deps(async () => {
      throw new Error('[site-publish-proof] production publish of noctalia.app refused: no proof for tree abc. There is no override.');
    });
    await expect(main(['prod'], setup.deps)).rejects.toThrow('production publish of noctalia.app refused');
    expect(setup.deps.guardProduction).toHaveBeenCalledTimes(1);
    expect(setup.calls).toEqual([]);
    expect(setup.deps.createStaging).not.toHaveBeenCalled();
  });

  it('publishes the guarded HEAD to the production branch after the guard accepts twice', async () => {
    const setup = deps(async () => accepted());
    await main(['prod'], setup.deps);
    expect(setup.deps.guardProduction).toHaveBeenCalledTimes(2);
    expect(setup.calls[0]).toEqual(['node', 'scripts/check-docs-links.js', '--external', '--docs-dir=/tmp/staging']);
    expect(setup.deps.loadStage).toHaveBeenCalledWith(accepted().siteArtifact);
    expect(setup.deps.checkStage).toHaveBeenCalledWith('/tmp/staging', accepted().siteArtifact);
    expect(setup.deps.createStaging).not.toHaveBeenCalled();
    expect(setup.calls[1]).toEqual(expect.arrayContaining(['npx', 'wrangler', 'pages', 'deploy', '--branch', 'master', '--commit-hash', HEAD]));
    expect(setup.cleanup).toHaveBeenCalled();
  });

  it('refuses missing or replaced proof bytes, live link failures and a modified stage', async () => {
    const absent = deps(async () => ({ ...accepted(), siteArtifact: '' }));
    await expect(main(['prod'], absent.deps)).rejects.toThrow('No verified runtime');
    expect(absent.calls).toEqual([]);
    const changed = deps(jest.fn().mockResolvedValueOnce(accepted()).mockResolvedValueOnce({ ...accepted(), siteArtifact: 'e'.repeat(64) }));
    await expect(main(['prod'], changed.deps)).rejects.toThrow('artifact changed');
    expect(wranglerCalls(changed.calls)).toEqual([]);
    for (const step of ['runCommand', 'checkStage']) {
      const setup = deps(async () => accepted(), { [step]: () => { throw new Error(step); } });
      await expect(main(['prod'], setup.deps)).rejects.toThrow(step);
      expect(wranglerCalls(setup.calls)).toEqual([]);
      expect(setup.cleanup).toHaveBeenCalled();
    }
  });

  it('refuses the upload when origin/master moved or the tree changed during the build (recheck refuses)', async () => {
    const guard = jest
      .fn()
      .mockResolvedValueOnce(accepted())
      .mockRejectedValueOnce(new Error('[site-publish-proof] production publish of noctalia.app refused: HEAD a is not origin/master c. There is no override.'));
    const setup = deps(guard);
    await expect(main(['prod'], setup.deps)).rejects.toThrow('is not origin/master');
    expect(setup.calls).toEqual([['node', 'scripts/check-docs-links.js', '--external', '--docs-dir=/tmp/staging']]);
    expect(wranglerCalls(setup.calls)).toEqual([]);
    expect(setup.cleanup).toHaveBeenCalled();
  });

  it('refuses the upload when HEAD changed between the guard and the upload', async () => {
    const guard = jest.fn().mockResolvedValueOnce(accepted()).mockResolvedValueOnce(accepted('c'.repeat(40)));
    const setup = deps(guard);
    await expect(main(['prod'], setup.deps)).rejects.toThrow(`HEAD moved from ${HEAD} to ${'c'.repeat(40)}`);
    expect(wranglerCalls(setup.calls)).toEqual([]);
  });

  it('refuses the upload when the checkout HEAD differs from the guarded HEAD', async () => {
    const setup = deps(async () => accepted(), { readHead: () => 'd'.repeat(40) });
    await expect(main(['prod'], setup.deps)).rejects.toThrow(`not the guarded ${HEAD}`);
    expect(wranglerCalls(setup.calls)).toEqual([]);
  });

  it('does not guard a preview upload', async () => {
    const setup = deps(async () => {
      throw new Error('must not be called');
    });
    await main(['preview'], setup.deps);
    expect(setup.deps.guardProduction).not.toHaveBeenCalled();
    expect(setup.calls[setup.calls.length - 1]).toEqual(expect.arrayContaining(['npx', 'wrangler', 'pages', 'deploy', '--branch', 'preview']));
  });

  it.each([
    ['master', 'master'],
    ['main', 'master'],
    ['production', 'master'],
    [' Master ', 'master'],
    ['MAIN', 'master'],
    ['refs/heads/master', 'master'],
    ['refs/heads/preview', 'master'],
    ['Preview', 'master'],
    [' preview', 'master'],
    ['preview ', 'master'],
    ['pr\u0435view', 'master'],
    ['m\u0430ster', 'master'],
    ['preview\u200b', 'master'],
    ['\uff50review', 'master'],
    ['', 'master'],
    ['staging', 'master'],
    ['preview', 'preview'],
  ])(
    'refuses a preview unless previewBranch is exactly "preview" and not productionBranch (%j, production %j)',
    async (previewBranch, productionBranch) => {
      const setup = deps(async () => accepted(), { loadConfig: () => ({ ...config, previewBranch, productionBranch }) });
      await expect(main(['preview'], setup.deps)).rejects.toThrow('Preview refused');
      expect(setup.calls).toEqual([]);
      expect(setup.deps.createStaging).not.toHaveBeenCalled();
      expect(setup.deps.guardProduction).not.toHaveBeenCalled();
    }
  );

  it('allows exactly "preview" with the real config', () => {
    const real = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs-src', 'config', 'cloudflare-pages.json'), 'utf8'));
    expect(real.previewBranch).toBe('preview');
    expect(buildWranglerDeployArgs(real, 'preview', '/tmp/x', HEAD)).toEqual(expect.arrayContaining(['--branch', 'preview']));
  });

  it('never builds preview Wrangler arguments for a production branch', () => {
    expect(() => buildWranglerDeployArgs({ ...config, previewBranch: 'master' }, 'preview', '/tmp/x', HEAD)).toThrow('Preview refused');
    expect(() => buildWranglerDeployArgs({ ...config, previewBranch: '' }, 'preview', '/tmp/x', HEAD)).toThrow('Preview refused');
  });

  const afterGuard: string[] = [];
  afterAll(() => {
    for (const dir of afterGuard) fs.rmSync(dir, { recursive: true, force: true });
  });

  it('wires the real guard by default for prod', () => {
    // A scratch repository whose HEAD is its (local) origin/master, clean, with no release
    // proof: `docs-deploy.js prod` must run the real guard and refuse before any build.
    const repoRoot = path.resolve(__dirname, '..');
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'docs-deploy-guard-'));
    afterGuard.push(tmpRoot);
    const work = path.join(tmpRoot, 'work');
    const origin = path.join(tmpRoot, 'origin.git');
    const bin = path.join(tmpRoot, 'bin');
    const calls = path.join(tmpRoot, 'calls.log');
    for (const file of [
      'scripts/docs-deploy.js', 'scripts/check-site-publish-proof.mjs', 'scripts/verify-local.mjs',
      'scripts/lib/docs-deploy-staging.js', 'scripts/lib/site-release.js', 'scripts/lib/docs-site-config.js',
      'scripts/lib/docs-source-utils.js', 'scripts/lib/site-media.js', 'verify-local.config.mjs',
      'docs-src/config/cloudflare-pages.json', 'docs-src/config/site.config.json',
      'docs-src/config/static-pages.json',
    ]) {
      fs.mkdirSync(path.dirname(path.join(work, file)), { recursive: true });
      fs.copyFileSync(path.join(repoRoot, file), path.join(work, file));
    }
    // npm and npx (build, release check, wrangler upload) only record that they ran.
    fs.mkdirSync(bin);
    for (const tool of ['npm', 'npx']) {
      fs.writeFileSync(path.join(bin, tool), `#!/bin/sh\necho "${tool} $*" >> "${calls}"\n`, { mode: 0o755 });
    }
    const env: Record<string, string> = {
      ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')) as [string, string][]),
      PATH: `${bin}${path.delimiter}${process.env.PATH}`,
      HOME: tmpRoot,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@invalid',
      GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@invalid',
    };
    const git = (args: string[], cwd = work) => {
      const result = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
      if (result.status !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr}`);
    };
    git(['init', '--quiet', '--bare', '--initial-branch=master', origin], tmpRoot);
    git(['init', '--quiet', '--initial-branch=master']);
    git(['add', '-A']);
    git(['commit', '--quiet', '-m', 'site']);
    git(['remote', 'add', 'origin', origin]);
    git(['push', '--quiet', 'origin', 'master']);

    const result = spawnSync(process.execPath, ['scripts/docs-deploy.js', 'prod'], { cwd: work, env, encoding: 'utf8' });

    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(
      /\[docs-deploy\] Failed: \[site-publish-proof\] production publish of noctalia\.app refused: no proof for tree [0-9a-f]{40};.*There is no override\./
    );
    // The proof must cover the site target: an app release alone does not run the site campaign.
    expect(result.stderr).toContain('npm run verify:release:site');
    expect(fs.existsSync(calls)).toBe(false);
  });
});
