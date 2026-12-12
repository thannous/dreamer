import type { WorldId } from '@/constants/worlds';
import { resolveSoundProfile, SOUND_IDS, type SoundMix, type WorldSoundAssetId } from '@/content/worldSounds';

function isSound(value: unknown): value is WorldSoundAssetId {
  return SOUND_IDS.some(id => id === value);
}

function level(value: unknown) {
  return typeof value === 'number' && value >= 0 && value <= 1;
}

// Check both saved progress and externally supplied links before indexing bundled assets.
export function isSoundMix(value: unknown): value is SoundMix {
  if (typeof value !== 'object' || value === null) return false;
  const mix = value as Partial<SoundMix>;
  return isSound(mix.primary) && (mix.secondary === null || isSound(mix.secondary)) &&
    mix.primary !== mix.secondary && level(mix.primaryLevel) && level(mix.secondaryLevel);
}

export function initialMix(world: WorldId, sessionId?: string): SoundMix {
  const { primary, secondary } = resolveSoundProfile(world, undefined, sessionId);
  return {
    primary: primary.assetId,
    secondary: secondary?.assetId ?? null,
    primaryLevel: Math.round(primary.volume / 0.003) / 100,
    secondaryLevel: Math.round((secondary?.volume ?? 0.12) / 0.003) / 100,
  };
}

export function encodeMix(mix: SoundMix): string {
  return [mix.primary, mix.secondary ?? 'none', Math.round(mix.primaryLevel * 100),
    Math.round(mix.secondaryLevel * 100)].join('~');
}

export function decodeMix(value: unknown): SoundMix | undefined {
  if (typeof value !== 'string' || value.length > 50) return;
  const fields = value.split('~');
  if (fields.length !== 4 || !fields.slice(2).every(field => /^(?:100|[1-9]?\d)$/.test(field))) return;
  const [primary, other, main, layer] = fields;
  const mix = { primary, secondary: other === 'none' ? null : other,
    primaryLevel: Number(main) / 100, secondaryLevel: Number(layer) / 100 };
  if (isSoundMix(mix)) return mix;
}

export const isSilentMix = (mix: SoundMix) =>
  mix.primaryLevel === 0 && (!mix.secondary || mix.secondaryLevel === 0);
