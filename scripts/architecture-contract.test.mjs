import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { profileEnv } from './mobile-release.js';
import { resolveSpeechCapability } from '../apps/dreamer/core/speech/capability.ts';
import { AI_LANGUAGES } from '../supabase/functions/api/lib/aiLanguage.ts';
import { AI_REQUEST_LIMITS } from '../supabase/functions/api/lib/aiRequestPolicy.ts';
import { buildDreamContextPrompt, resolveStoredTranscriptForAi } from '../supabase/functions/api/lib/prompts.ts';

const json = path => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('only the ai-internal build profile exposes the Android guest QA lab', () => {
  const eas = json('eas.json');
  const enabled = Object.keys(eas.build).filter(name =>
    String(profileEnv(eas, name).EXPO_PUBLIC_GUEST_QA_LAB).toLowerCase() === 'true'
  );
  assert.deepEqual(enabled, ['ai-internal']);
});

test('site generators get the same direct dependencies in standalone and root installs', () => {
  const site = json('apps/site/package.json');
  const standalone = json('apps/site/package-lock.json').packages;
  const root = json('package-lock.json').packages;
  const installed = `node_modules/${site.name}`;
  assert.equal(json('package.json').devDependencies[site.name], 'file:apps/site');
  assert.equal(root[installed].resolved, 'file:apps/site');
  assert.deepEqual(root[installed].dependencies, site.dependencies);
  assert.deepEqual(standalone[''].dependencies, site.dependencies);
  for (const name of Object.keys(site.dependencies)) {
    // The app can use a different hoisted version (notably image-size).
    const path = `node_modules/${name}`;
    const resolved = root[`${installed}/${path}`] ?? root[path];
    assert.ok(standalone[path]?.integrity, name);
    assert.equal(resolved?.version, standalone[path].version, name);
    assert.equal(resolved?.integrity, standalone[path].integrity, name);
  }
});

test('Dreamer supports Android 28 with a system recognizer or text-only capture', () => {
  const { plugins } = json('app.json').expo;
  const minimum = plugins.find(item => item[0] === 'expo-build-properties')[1].android.minSdkVersion;
  assert.equal(minimum, 28);
  assert.ok(plugins.includes('./plugins/withOptionalAndroidHardwareFeatures'));
  const input = {
    androidApiLevel: minimum, platform: 'android', canRecordAudio: true,
    recognitionAvailable: true, onDeviceRecognitionSupported: true,
    appLocales: ['fr-FR'], requestedLocale: 'fr-FR', installedLocales: ['fr-FR'],
  };
  assert.equal(resolveSpeechCapability(input).tier, 'network');
  assert.equal(resolveSpeechCapability({ ...input, canRecordAudio: false }).tier, 'unavailable');
  assert.equal(resolveSpeechCapability({ ...input, recognitionAvailable: false }).tier, 'unavailable');
});

test('analysis and every chat locale bound only the AI copy to 10,000 trimmed UTF-16 units', () => {
  const limit = AI_REQUEST_LIMITS.transcriptRequestChars;
  const head = '🌙'.repeat(5_000);
  const source = head + 'x'.repeat(90_000);
  assert.deepEqual(resolveStoredTranscriptForAi(source, limit), {
    ok: true, storedTranscript: source, promptTranscript: head, truncatedForPrompt: true,
  });
  assert.deepEqual(resolveStoredTranscriptForAi(source + 'x', limit), { ok: false });
  for (const lang of AI_LANGUAGES) {
    for (const tail of ['', 'EXTRA']) {
      const { prompt, debug } = buildDreamContextPrompt({
        transcript: `  ${head}${tail}  `, title: '', interpretation: '', shareable_quote: '', dream_type: '',
      }, lang);
      assert.ok(prompt.includes(JSON.stringify(head)), lang);
      assert.equal(prompt.includes('EXTRA'), false, lang);
      assert.equal(debug.transcriptTruncated, Boolean(tail), lang);
      assert.equal(prompt.includes('[TRUNCATED]'), Boolean(tail), lang);
    }
  }
});

test('the prebuilt React Native runtime keeps commit pausing enabled', () => {
  const { staticFeatureFlags } = json('package.json').reanimated;
  assert.equal(staticFeatureFlags.DISABLE_COMMIT_PAUSING_MECHANISM, false);
});
