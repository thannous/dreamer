import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { createRequire, registerHooks } from 'node:module';
import { test } from 'node:test';
import { profileEnv } from './mobile-release.js';

const require = createRequire(import.meta.url);
const read = path => readFileSync(new URL('../' + path, import.meta.url));

test('Dreamer and the Edge API agree on guest allowances before server risk adjustments', () => {
  const { QUOTAS } = require('../apps/dreamer/features/quota/limits.ts');
  const { GUEST_LIMITS } = require('../supabase/functions/api/lib/constants.ts');
  assert.deepEqual(QUOTAS.guest, GUEST_LIMITS);
});

test('Dreamer has enough distinct, localized readings to earn the last badge in every language', () => {
  const { SUPPORTED_APP_LANGUAGES } = require('../shared/i18n/language.ts');
  const { getBadgeFamily } = require('../apps/dreamer/features/badges/catalog.ts');
  const { PRACTICAL_DREAM_GUIDES } = require('../data/practicalDreamGuides.ts');
  const { pages } = require('../data/app/dream-guides.json');
  const { symbols } = require('../data/app/dream-symbols.json');

  function check(family, language, entries) {
    const required = getBadgeFamily(family).thresholds.at(-1);
    const count = new Set(entries.map(entry => entry.id.trim()).filter(Boolean)).size;
    assert.ok(count >= required, `${language}: ${family} requires ${required} readings, only ${count} available`);
  }

  for (const language of SUPPORTED_APP_LANGUAGES) {
    const content = JSON.parse(read(`data/app/symbol-content/${language}.txt`));
    check('symbol-explorer', language, symbols.filter(symbol =>
      symbol.names[language]?.trim() && content[symbol.id]?.shortDescription?.trim()));
    check('night-scholar', language, [...PRACTICAL_DREAM_GUIDES, ...pages].filter(guide =>
      guide[language]?.title?.trim() && guide[language]?.intro?.trim() && guide[language]?.outro?.trim()));
  }
});

test('Meditation production starts with real audio, without mock sales, accounts or subscriptions', t => {
  const env = profileEnv(require('../apps/meditation/eas.json'), 'production');
  for (const key of ['EXPO_PUBLIC_MOCK_MODE', 'EXPO_PUBLIC_ACCOUNTS_ENABLED', 'EXPO_PUBLIC_SUBSCRIPTIONS_ENABLED']) {
    assert.equal(env[key], 'false', key);
  }
  // Exercise the runtime predicates without inheriting the developer's local QA flags.
  const original = process.env;
  t.after(() => { process.env = original; });
  process.env = env;
  const flags = require('../apps/meditation/lib/env.ts');
  assert.equal(flags.areAccountsEnabled(), false);
  assert.equal(flags.areSubscriptionsEnabled(), false);
  assert.equal(flags.isMockModeEnabled(), false);
  assert.equal(flags.isAudioMockModeEnabled(), false);
  assert.equal(flags.areMockWorldSalesEnabled(), false);
});

function pcmDurationMs(wav, file) {
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF', file);
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE', file);
  assert.equal(wav.readUInt32LE(4) + 8, wav.length, file);
  let byteRate;
  let bytes;
  // Metadata chunks may precede the samples. RIFF pads odd chunk lengths to even bytes.
  for (let offset = 12; offset < wav.length;) {
    const kind = wav.toString('ascii', offset, offset + 4);
    const size = wav.readUInt32LE(offset + 4);
    offset += 8;
    assert.ok(offset + size <= wav.length, file);
    if (kind === 'fmt ') {
      assert.equal(wav.readUInt16LE(offset), 1, `${file}: expected PCM`);
      byteRate = wav.readUInt32LE(offset + 8);
    }
    if (kind === 'data') bytes = size;
    offset += size + (size % 2);
  }
  assert.ok(bytes > 0 && byteRate > 0, file);
  return 1000 * bytes / byteRate;
}

test('Lucid bundles a distinct cue for each volume band matching the preview and night timers', t => {
  const aliases = registerHooks({
    resolve(id, context, next) {
      if (!id.startsWith('@/apps/lucid/')) return next(id, context);
      const url = new URL(`../${id.slice(2)}.ts`, import.meta.url);
      return { shortCircuit: true, url: url.href, format: 'module-typescript' };
    },
  });
  t.after(() => aliases.deregister());
  const audio = require('../apps/lucid/core/lib/audio.ts');
  const files = audio.LUCID_NIGHT_SOUND_IDS.flatMap(id =>
    audio.LUCID_NIGHT_VOLUME_BANDS.map(band => audio.LUCID_NIGHT_SOUND_FILES[id][band]));
  assert.equal(files.length, 12);
  assert.equal(new Set(files).size, files.length);
  for (const file of files) {
    const duration = pcmDurationMs(read(`assets/lucid/audio/${file}`), file);
    assert.equal(duration, audio.MAX_LUCID_CUE_DURATION_MS, file);
    assert.equal(duration, audio.MAX_LUCID_PREVIEW_DURATION_MS, file);
  }
});

test('Uniwind scans application sources and ignores documentation, generated sites and fixtures', () => {
  const css = read('global.css').toString().replace(/\/\*[\s\S]*?\*\//g, '');
  const excluded = new Set([...css.matchAll(/@source\s+not\s+['"]\.\/([^'"]+)['"]\s*;/g)].map(m => m[1]));
  for (const dir of ['specs', 'docs-src', 'docs', 'doc_web_interne', 'marketing', 'tools',
    'tests', 'apps/dreamer/tests', 'apps/meditation', 'apps/site']) {
    assert.ok(excluded.has(dir), `Add @source not './${dir}' to global.css`);
  }
  for (const dir of ['app', 'apps', 'apps/dreamer', 'apps/lucid', 'shared']) {
    assert.ok(!excluded.has(dir), `global.css cannot exclude ${dir}`);
  }
});

test('Uniwind hairline utilities specify a length, including directional borders', () => {
  // Tailwind also sees candidates inside comments and template strings.
  const paths = globSync('{app,apps/dreamer,apps/lucid,shared,apps/meditation/{app,components}}/**/*.{ts,tsx}', {
    cwd: new URL('../', import.meta.url),
    exclude: ['**/node_modules/**', '**/__tests__/**', '**/tests/**'],
  });
  assert.ok(paths.length > 0);
  for (const file of paths) {
    assert.doesNotMatch(read(file).toString(), /\bborder(?:-[xytrblse])?-\[hairlineWidth\(\)\]/,
      `${file}: use [length:hairlineWidth()] to avoid a border colour instead of a width`);
  }
});
