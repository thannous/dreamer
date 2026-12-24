const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const { PROJECT_REF, main, parseArgs, readProduction } = require('./server-deploy');

type Live = {
  migrations: string[];
  functions: { slug: string; version: number; status: string; verifyJwt: boolean; files: Record<string, string> | null }[];
};
type Step = { args: string[]; cwd: string; env: Record<string, string>; api: string; stray: boolean };

const TOKEN = 'sbp_synthetic_access_token';
const API = 'supabase/functions/api/index.ts';
const WORKER = 'supabase/functions/worker/index.ts';
const CONFIG = '[functions.api]\nverify_jwt = false\n\n[functions."worker"]\nverify_jwt = true\n';
const FIRST = '20260101000000_first.sql';
const SECOND = '20260202000000_second.sql';

let root: string;
let first: string;
let head: string;

const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const write = (file: string, content: string) => {
  fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
  fs.writeFileSync(path.join(root, file), content);
};
const commit = (message: string) => {
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};

beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'server-deploy-test-')));
  git('init', '-q', '-b', 'master');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'test');
  git('config', 'core.autocrlf', 'false');
  write('supabase/config.toml', CONFIG);
  write(API, 'api 1\n');
  write(WORKER, 'worker 1\n');
  write(`supabase/migrations/${FIRST}`, 'select 1;\n');
  first = commit('first');
  write(API, 'api 2\n');
  write(`supabase/migrations/${SECOND}`, 'select 2;\n');
  head = commit('second');
  // The published branch is its own remote here: fetching needs no network.
  git('remote', 'add', 'origin', root);
  git('fetch', '-q', 'origin');
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

/** Production as the first commit left it. */
const liveFirst = (): Live => ({
  migrations: [FIRST.slice(0, -4)],
  functions: [
    { slug: 'api', version: 7, status: 'ACTIVE', verifyJwt: false, files: { [API]: 'api 1\n' } },
    { slug: 'worker', version: 3, status: 'ACTIVE', verifyJwt: true, files: { [WORKER]: 'worker 1\n' } },
    { slug: 'elsewhere', version: 1, status: 'ACTIVE', verifyJwt: true, files: null },
  ],
});

/** A fake server: the CLI steps change it as Supabase would. */
function server(live: Live, { failOn = '', ignore = false } = {}) {
  const steps: Step[] = [];
  const logs: string[] = [];
  const env: Record<string, string | undefined> = { PATH: process.env.PATH, SUPABASE_ACCESS_TOKEN: TOKEN, SUPABASE_DB_URL: 'postgres://elsewhere', EXPO_PUBLIC_API_URL: 'https://ambient' };
  const guard = jest.fn(async () => ({ head, tree: 'tree', message: 'guard accepted' }));
  const deps = {
    rootDir: root,
    env,
    guard,
    log: (line: string) => logs.push(line),
    production: async (token: string) => {
      expect(token).toBe(TOKEN);
      return structuredClone(live);
    },
    cli: () => '/cli',
    run: (_entry: string, args: string[], context: { cwd: string; env: Record<string, string> }) => {
      const read = (file: string) => fs.readFileSync(path.join(context.cwd, file), 'utf8');
      steps.push({ args, ...context, api: read(API), stray: fs.existsSync(path.join(context.cwd, 'untracked.txt')) });
      if (args[0] === failOn) throw new Error(`supabase ${args[0]} failed (1).`);
      if (ignore) return;
      if (args[0] === 'db') live.migrations = fs.readdirSync(path.join(context.cwd, 'supabase/migrations')).map((name: string) => name.slice(0, -4));
      else {
        for (const item of live.functions) {
          if (!args.includes(item.slug)) continue;
          item.version += 1;
          item.files = { [`supabase/functions/${item.slug}/index.ts`]: read(`supabase/functions/${item.slug}/index.ts`) };
        }
      }
    },
  };
  return { deps, env, guard, logs, steps, run: (...argv: string[]) => main(argv, deps) as Promise<void> };
}

const saved = () => {
  const dir = path.join(root, '.git', 'server-deploys');
  return fs.existsSync(dir) ? fs.readdirSync(dir).map((name: string) => path.join(dir, name)) : [];
};

it('applies the migrations, then publishes every function, from a clean copy of the guarded commit', async () => {
  write('untracked.txt', 'local');
  const target = server(liveFirst());
  await target.run('prod');

  expect(target.guard).toHaveBeenCalledTimes(1);
  expect(target.steps.map((step) => step.args)).toEqual([
    ['db', 'push', `--remote=${PROJECT_REF}`, '--skip-vault', '--yes'],
    ['functions', 'deploy', 'api', 'worker', `--remote=${PROJECT_REF}`, '--use-api', '--yes'],
  ]);
  for (const step of target.steps) {
    expect(step).toMatchObject({ api: 'api 2\n', stray: false });
    expect(step.cwd).not.toContain(root);
    expect(step.env.SUPABASE_ACCESS_TOKEN).toBe(TOKEN);
    expect(step.env).not.toHaveProperty('SUPABASE_DB_URL');
    expect(step.env).not.toHaveProperty('EXPO_PUBLIC_API_URL');
    expect(fs.existsSync(step.cwd)).toBe(false);
  }
  expect(target.env).not.toHaveProperty('SUPABASE_ACCESS_TOKEN');
  expect(target.logs.join('\n')).not.toContain(TOKEN);
  expect(target.logs.at(-1)).toBe(`Production runs ${head}: api v8, worker v4.`);
});

it('saves what production ran before changing it', async () => {
  await server(liveFirst()).run('prod');
  const [dir] = saved();
  expect(fs.readFileSync(path.join(dir, 'api', API), 'utf8')).toBe('api 1\n');
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'report.json'), 'utf8'))).toMatchObject({
    action: 'prod', commit: head, versionsBefore: { api: 7, worker: 3, elsewhere: 1 }, migrations: [SECOND],
  });
});

it('publishes the functions first when a migration removes what the old code uses', async () => {
  const target = server(liveFirst());
  await target.run('prod', '--functions-first');
  expect(target.steps.map((step) => step.args[0])).toEqual(['functions', 'db']);
});

it('refuses to erase a function that was published without reaching master', async () => {
  const live = liveFirst();
  live.functions[0].files = { [API]: 'a fix nobody merged\n' };
  const target = server(live);
  await expect(target.run('prod')).rejects.toThrow(/version of api that was never on master.*api\/index\.ts/);
  expect(target.steps).toEqual([]);
  expect(saved()).toEqual([]);
});

it('refuses when production has a migration that master does not', async () => {
  const live = liveFirst();
  live.migrations.push('20260301000000_elsewhere');
  const target = server(live);
  await expect(target.run('prod')).rejects.toThrow(/migrations this commit does not: 20260301000000_elsewhere/);
  expect(target.steps).toEqual([]);
});

it('asks before applying a migration older than the newest applied one', async () => {
  const live = liveFirst();
  live.migrations = [SECOND.slice(0, -4)];
  await expect(server(live).run('prod')).rejects.toThrow(/20260101000000_first\.sql: older than/);
  const target = server(live);
  await target.run('prod', '--include-older');
  expect(target.steps[0].args).toContain('--include-all');
});

it('takes Windows line endings for the same source', async () => {
  const live = liveFirst();
  const fetch = async (url: string) => {
    if (url.endsWith('/database/migrations')) return Response.json([]);
    if (url.endsWith('/functions')) return Response.json([{ slug: 'api', version: 7, status: 'ACTIVE', verify_jwt: false }]);
    const form = new FormData();
    form.append('metadata', '{}');
    form.append('file', new File(['api 1\r\n'], '/tmp/user_fn_x/source/supabase/functions/api/index.ts'));
    return new Response(form);
  };
  const { functions } = await readProduction(TOKEN, ['api'], { fetch });
  expect(functions[0].files).toEqual(live.functions[0].files);
});

it('reads only production, with the token in the header, and stops on an error', async () => {
  const seen: { url: string; authorization: string }[] = [];
  const answer = (name: string, status = 200) => async (url: string, init: { headers: Record<string, string> }) => {
    seen.push({ url, authorization: init.headers.Authorization });
    if (url.endsWith('/body')) {
      const form = new FormData();
      form.append('file', new File(['x'], name));
      return new Response(form);
    }
    return Response.json(url.endsWith('/functions') ? [{ slug: 'api', version: 1, status: 'ACTIVE', verify_jwt: false }] : [], { status });
  };
  await readProduction(TOKEN, ['api'], { fetch: answer('functions/api/index.ts') });
  expect(seen.every(({ url, authorization }) => url.startsWith(`https://api.supabase.com/v1/projects/${PROJECT_REF}/`) && !url.includes(TOKEN) && authorization === `Bearer ${TOKEN}`)).toBe(true);
  await expect(readProduction(TOKEN, ['api'], { fetch: answer('functions/api/index.ts', 403) })).rejects.toThrow('403');
});

describe('the names Supabase gives to published files', () => {
  const read = async (entrypoint: string, names: string[]) => {
    const fetch = async (url: string) => {
      if (url.endsWith('/database/migrations')) return Response.json([]);
      if (url.endsWith('/functions')) return Response.json([{ slug: 'api', version: 7, status: 'ACTIVE', verify_jwt: false, entrypoint_path: entrypoint }]);
      const form = new FormData();
      form.append('metadata', '{}');
      names.forEach((name) => form.append('file', new File(['x'], name)));
      return new Response(form);
    };
    return (await readProduction(TOKEN, ['api'], { fetch })).functions[0];
  };
  const expected = { [API]: 'x', 'supabase/functions/_shared/a.ts': 'x' };

  it('finds those of a function that uses only its own folder', async () => {
    const entrypoint = 'file:///tmp/user_fn_x/source/supabase/functions/api/index.ts';
    expect((await read(entrypoint, ['api/index.ts', 'api/lib/a.ts'])).files).toEqual({ [API]: 'x', 'supabase/functions/api/lib/a.ts': 'x' });
  });

  it.each([
    ['the CLI', 'file:///tmp/user_fn_x/source/supabase/functions/api/index.ts', ['/tmp/user_fn_x/source/supabase/functions/api/index.ts', '/tmp/user_fn_x/source/supabase/functions/_shared/a.ts']],
    ['the dashboard editor', 'file:///tmp/user_fn_x/source/index.ts', ['index.ts', '../_shared/a.ts']],
    ['the dashboard editor, in full', 'file:///tmp/user_fn_x/source/index.ts', ['/tmp/user_fn_x/source/index.ts', '/tmp/user_fn_x/source/../_shared/a.ts']],
  ])('finds the repository files published by %s', async (_from, entrypoint, names) => {
    expect((await read(entrypoint, names)).files).toEqual(expected);
  });

  it.each([[['functions/../../x.ts']], [['../../../../../x.ts']], [[]]])('keeps the body it cannot place: %j', async (names) => {
    const { files, raw, unreadable } = await read('index.ts', names);
    expect(files).toBeNull();
    expect(unreadable).toMatch(/file/);
    expect(raw.length).toBeGreaterThan(0);
  });
});

it('refuses to publish over a source it cannot read, but still rolls back and keeps the body', async () => {
  const live = liveFirst();
  Object.assign(live.functions[0], { files: null, raw: Buffer.from('as received'), unreadable: 'no file returned' });
  const refused = server(live);
  await expect(refused.run('prod')).rejects.toThrow(/source of api in production cannot be compared/);
  expect(refused.steps).toEqual([]);
  const target = server(live);
  // The fake server gives readable files again once published.
  const { run } = target.deps;
  target.deps.run = (...args) => {
    run(...args);
    Object.assign(live.functions[0], { raw: undefined, unreadable: undefined });
  };
  await target.run('rollback', first, 'api');
  expect(target.logs.join('\n')).toMatch(/Saved as received.*: api/);
  expect(fs.readFileSync(path.join(saved()[0], 'api', 'body.multipart'), 'utf8')).toBe('as received');
});

it.each([false, true])('asks for an up-to-date checkout instead of calling merged work unknown (own commit: %s)', async (ownCommit) => {
  git('switch', '-q', '-c', 'feature', first);
  if (ownCommit) {
    write('note.txt', 'mine');
    commit('mine');
  }
  const live = liveFirst();
  live.migrations.push(SECOND.slice(0, -4));
  live.functions[0].files = { [API]: 'api 2\n' };
  const target = server(live);
  await target.run('plan');
  expect(target.logs.at(-1)).toMatch(/behind origin\/master/);
  expect(target.logs.join('\n')).not.toMatch(/Merge/);
});

it('says what is already live when a step fails', async () => {
  const target = server(liveFirst(), { failOn: 'functions' });
  await expect(target.run('prod')).rejects.toThrow(/Published before it: migrations\. Part of the functions may be live/);
});

it('fails when production does not run the published commit afterwards', async () => {
  await expect(server(liveFirst(), { ignore: true }).run('prod')).rejects.toThrow(/20260202000000_second\.sql is not applied; api does not run this commit/);
});

it('refuses a function whose access rule is not declared', async () => {
  write('supabase/functions/new/index.ts', 'new\n');
  head = commit('undeclared');
  await expect(server(liveFirst()).run('prod')).rejects.toThrow(/must declare verify_jwt/);
});

it('stops at the guard before reading production', async () => {
  const target = server(liveFirst());
  target.guard.mockRejectedValue(new Error('no proof'));
  target.deps.production = jest.fn();
  await expect(target.run('prod')).rejects.toThrow('no proof');
  expect(target.deps.production).not.toHaveBeenCalled();
});

it('plans without the guard and without writing', async () => {
  const live = liveFirst();
  live.migrations.push('20260301000000_elsewhere');
  const target = server(live);
  await target.run('plan');
  expect(target.guard).not.toHaveBeenCalled();
  expect(target.steps).toEqual([]);
  expect(saved()).toEqual([]);
  const text = target.logs.join('\n');
  expect(text).toMatch(/Migrations to apply: 1/);
  expect(text).toMatch(/api: version 7, 1 file\(s\) change/);
  expect(text).toMatch(/worker: version 3, same source/);
  expect(text).toMatch(/left alone: elsewhere/);
  expect(text).toMatch(/would be refused/);
});

it('rolls the named functions back to an earlier commit and leaves the database alone', async () => {
  const live = liveFirst();
  live.migrations.push(SECOND.slice(0, -4));
  live.functions[0].files = { [API]: 'a bad fix published by hand\n' };
  const target = server(live);
  await target.run('rollback', first.slice(0, 10), 'api');
  expect(target.guard).not.toHaveBeenCalled();
  expect(target.steps.map((step) => step.args)).toEqual([['functions', 'deploy', 'api', `--remote=${PROJECT_REF}`, '--use-api', '--yes']]);
  expect(target.steps[0].api).toBe('api 1\n');
  expect(target.logs.join('\n')).toMatch(/Applied since that commit, and kept:\s+20260202000000_second/);
  expect(fs.readFileSync(path.join(saved()[0], 'api', API), 'utf8')).toBe('a bad fix published by hand\n');
});

it('rolls back only to a commit of master and to functions it has', async () => {
  await expect(server(liveFirst()).run('rollback', first, 'unknown')).rejects.toThrow('unknown: not a function');
  git('switch', '-q', '-c', 'side');
  write(API, 'side\n');
  const side = commit('side');
  await expect(server(liveFirst()).run('rollback', side)).rejects.toThrow('never on master');
});

it('refuses unclear commands and a missing token', async () => {
  for (const argv of [[], ['deploy'], ['prod', 'api'], ['prod', '--force'], ['rollback'], ['rollback', 'master'], ['rollback', 'abcdef0', '--include-older']]) {
    expect(() => parseArgs(argv)).toThrow();
  }
  const target = server(liveFirst());
  delete target.env.SUPABASE_ACCESS_TOKEN;
  await expect(target.run('plan')).rejects.toThrow('SUPABASE_ACCESS_TOKEN is missing');
});
