import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

// Load the consumers after replacing the environment. No inherited CLI, API
// key or user configuration is needed, even when running from a signed-in shell.
function offline(t) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'noctalia-e2e-compat-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  t.mock.property(process, 'env', {
    HOME: root, USERPROFILE: root, TMPDIR: root, PATH: '',
    XDG_DATA_HOME: join(root, 'data'), XDG_CACHE_HOME: join(root, 'cache'),
  });
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected network request'));
  return root;
}

test('Vercel CLI config keeps the full dotted app name in XDG paths', async t => {
  const root = offline(t);
  const { getDataPath, getCachePath } = await import('@vercel/cli-config/paths');
  assert.equal(getDataPath(), join(root, 'data', 'com.vercel.cli'));
  assert.equal(getCachePath(), join(root, 'cache', 'com.vercel.cli'));
});

test('Vercel CLI keeps the Windows profile directories without XDG overrides', async t => {
  const root = offline(t);
  const { getDataPath, getCachePath } = await import('@vercel/cli-config/paths');
  t.mock.property(process, 'platform', 'win32');
  delete process.env.XDG_DATA_HOME;
  delete process.env.XDG_CACHE_HOME;
  process.env.APPDATA = join(root, 'Roaming');
  process.env.LOCALAPPDATA = join(root, 'Local');
  assert.equal(getDataPath(), join(root, 'Roaming', 'com.vercel.cli', 'Data'));
  assert.equal(getCachePath(), join(root, 'Local', 'com.vercel.cli', 'Cache'));
});

test('Vercel CLI executes its local bin through execa and cancels a running command', async t => {
  const cwd = offline(t);
  mkdirSync(join(cwd, '.git')); // Stop CLI discovery at the fixture boundary.
  const bin = join(cwd, 'node_modules', '.bin');
  const pkg = join(cwd, 'node_modules', 'vercel');
  mkdirSync(bin, { recursive: true });
  mkdirSync(pkg);
  writeFileSync(join(bin, 'vercel'), '', { mode: 0o700 });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'vercel', bin: { vercel: 'cli.cjs' } }));
  writeFileSync(join(pkg, 'cli.cjs'), `
    const fs = require('node:fs');
    if (process.argv[2] === 'wait') {
      fs.writeFileSync('started', '');
      setTimeout(() => process.exit(1), 10000);
    } else {
      console.log(JSON.stringify([process.argv.slice(2), fs.readFileSync(0, 'utf8')]));
      console.error('fixture diagnostic');
    }
  `);

  const { execVercelCli, findVercelCli } = await import('@vercel/cli-exec');
  assert.deepEqual(await findVercelCli({ cwd }), {
    source: 'local-bin', command: process.execPath, commandArgs: [join(pkg, 'cli.cjs')],
  });
  const args = ['inspect', 'local project'];
  const result = await execVercelCli(args, { cwd, input: 'fixture input', timeout: 5000 });
  assert.deepEqual(JSON.parse(result.stdout), [args, 'fixture input']);
  assert.equal(result.stderr, 'fixture diagnostic');

  const controller = new AbortController();
  const poll = setInterval(() => {
    if (existsSync(join(cwd, 'started'))) controller.abort();
  }, 10);
  t.after(() => clearInterval(poll));
  await assert.rejects(execVercelCli(['wait'], { cwd, signal: controller.signal, timeout: 5000 }),
    { code: 'VERCEL_CLI_CANCELED' });
});

test('OpenAI chat streams split UTF-8 SSE events through the AI SDK', async t => {
  offline(t);
  const { createOpenAI } = await import('@ai-sdk/openai');
  const { streamText } = await import('ai');
  const requests = [];
  const openai = createOpenAI({
    apiKey: 'fixture', baseURL: 'https://openai.invalid/v1',
    fetch: async (url, init) => {
      const { model, stream } = JSON.parse(init.body);
      requests.push([String(url), model, stream]);
      const event = (content, finish_reason) => 'data: ' + JSON.stringify({
        choices: [{ index: 0, delta: { content }, finish_reason }],
      }) + '\r\n\r\n';
      const bytes = Buffer.from(event('rê', null) + event('ve', 'stop') + 'data: [DONE]\r\n\r\n');
      const split = bytes.indexOf('ê') + 1;
      return new Response(ReadableStream.from([bytes.subarray(0, split), bytes.subarray(split)]),
        { headers: { 'content-type': 'text/event-stream' } });
    },
  });
  const result = streamText({ model: openai.chat('gpt-4o-mini'), prompt: 'fixture', maxRetries: 0 });
  assert.deepEqual(await Array.fromAsync(result.textStream), ['rê', 've']);
  assert.equal(await result.finishReason, 'stop');
  assert.deepEqual(requests, [['https://openai.invalid/v1/chat/completions', 'gpt-4o-mini', true]]);
});

test('the e2e schema validator resolves relative JSON references with fast-uri', t => {
  offline(t);
  const Ajv = createRequire(import.meta.resolve('e2e'))('ajv');
  const ajv = new Ajv();
  ajv.addSchema({ $id: 'https://schemas.invalid/common/id.json', type: 'integer', minimum: 1 });
  const validate = ajv.compile({ $id: 'https://schemas.invalid/tests/id.json', $ref: '../common/id.json' });
  assert.equal(validate(1), true);
  assert.equal(validate(0), false);
  assert.equal(validate.errors[0].keyword, 'minimum');
});
