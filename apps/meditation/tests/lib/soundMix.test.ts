import { WORLD_BY_ID } from '@/constants/worlds';
import { isFreeTimer, SESSION_BY_ID, STORIES } from '@/content/sessions';
import { resolveSoundProfile, SOUND_IDS, worldSoundDuration } from '@/content/worldSounds';
import { translate, type TranslationKey } from '@/lib/i18n';
import { decodeMix, encodeMix, initialMix, isSilentMix, isSoundMix } from '@/lib/soundMix';

it('keeps every world distinct and permits every pair of bundled tracks', () => {
  const worlds = Object.values(WORLD_BY_ID);
  expect(new Set(worlds.map(world => initialMix(world.id).primary)).size).toBe(6);
  expect(SOUND_IDS).toHaveLength(17);
  for (const primary of SOUND_IDS) {
    expect(worldSoundDuration(primary)).toBeGreaterThanOrEqual(90);
    for (const secondary of [null, ...SOUND_IDS]) {
      if (secondary === primary) continue;
      const mix = { primary, secondary, primaryLevel: 0.1, secondaryLevel: 0.9 };
      expect(decodeMix(encodeMix(mix))).toEqual(mix);
      const sound = resolveSoundProfile('dawn', mix);
      expect(sound.primary.source).toBeDefined();
      expect(sound.primary.volume).toBeCloseTo(0.03);
      expect(sound.secondary?.volume).toBe(secondary ? 0.27 : undefined);
      expect(sound.cue).toBeNull();
    }
  }
});

it.each(['rain~rain~1~0', 'rain~bad~50~60', 'rain~none~-1~10', 'rain~none~10~101',
  'rain~none~0~', 'rain~none~1~0~0', '__proto__~none~1~0', ['rain~none~55~70'], null])(
  'rejects malformed or duplicate route layers %j', raw => expect(decodeMix(raw)).toBeUndefined()
);

it('recognizes silence and rejects corrupted stored volumes', () => {
  const muted = { ...initialMix('tide'), secondary: null, primaryLevel: 0 };
  expect(isSilentMix(muted)).toBe(true);
  expect(isSoundMix({ ...muted, primaryLevel: NaN })).toBe(false);
  expect(isSoundMix({ ...muted, secondary: 'unknown' })).toBe(false);
  expect(isSilentMix({ ...muted, secondary: 'canopy' })).toBe(false);
});

it('supports the full timer range, history titles and story cues in six languages', () => {
  expect(isFreeTimer('free-61')).toBe(false);
  expect(SESSION_BY_ID['free-0']).toBeUndefined();
  for (let n = 1; n <= 60; n++) expect(SESSION_BY_ID[`free-${n}`].durationSec).toBe(n * 60);
  for (const lang of ['en', 'fr', 'es', 'it', 'de', 'pt'] as const) {
    for (const id of [...STORIES.map(story => story.id), 'free-1', 'free-60']) {
      for (const field of ['title', 'cue']) {
        const key = `session.${id}.${field}` as TranslationKey;
        expect(translate(lang, key)).not.toMatch(/session\.|\{count\}/);
      }
    }
  }
});
