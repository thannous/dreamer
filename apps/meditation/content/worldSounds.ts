import type { AudioSource } from 'expo-audio';

import type { WorldId } from '@/constants/worlds';

export const SOUND_IDS = [
  'rain', 'ocean', 'brown-noise',
  'aurora', 'embers', 'stream', 'pines', 'meadow', 'canopy',
  'glass', 'mist', 'drift', 'lullaby', 'temple', 'tidepool',
  'lake-shore', 'lake-night',
] as const;
export type WorldSoundAssetId = (typeof SOUND_IDS)[number];
export type SoundMix = {
  primary: WorldSoundAssetId;
  secondary: WorldSoundAssetId | null;
  primaryLevel: number;
  secondaryLevel: number;
};

export type WorldSoundLayer = {
  assetId: WorldSoundAssetId;
  source: AudioSource;
  volume: number;
  rate: number;
};

export type WorldSoundProfile = {
  primary: WorldSoundLayer;
  secondary: WorldSoundLayer | null;
  cue: AudioSource | null;
  cueVolume: number;
};

/** The three original recordings have a longer period than the new soundscapes. */
export const WORLD_SOUND_TRACK_DURATION_SEC = 300;

export function worldSoundDuration(id: WorldSoundAssetId) {
  if (id === 'lake-shore') return 241;
  if (id === 'lake-night') return 173;
  return id === 'rain' || id === 'ocean' || id === 'brown-noise' ? WORLD_SOUND_TRACK_DURATION_SEC : 90;
}

const SOUND_SOURCE_BY_ID: Record<WorldSoundAssetId, AudioSource> = {
  aurora: require('@/assets/audio/ambience/aurora.m4a'),
  embers: require('@/assets/audio/ambience/embers.m4a'),
  stream: require('@/assets/audio/ambience/stream.m4a'),
  pines: require('@/assets/audio/ambience/pines.m4a'),
  meadow: require('@/assets/audio/ambience/meadow.m4a'),
  canopy: require('@/assets/audio/ambience/canopy.m4a'),
  glass: require('@/assets/audio/ambience/glass.m4a'),
  mist: require('@/assets/audio/ambience/mist.m4a'),
  drift: require('@/assets/audio/ambience/drift.m4a'),
  lullaby: require('@/assets/audio/ambience/lullaby.m4a'),
  temple: require('@/assets/audio/ambience/temple.m4a'),
  tidepool: require('@/assets/audio/ambience/tidepool.m4a'),
  rain: require('@/assets/audio/ambience/rain.m4a'),
  ocean: require('@/assets/audio/ambience/ocean.m4a'),
  'brown-noise': require('@/assets/audio/ambience/brown-noise.m4a'),
  'lake-shore': require('@/assets/audio/ambience/lake-shore.m4a'),
  'lake-night': require('@/assets/audio/ambience/lake-night.m4a'),
};

const FIRST_BREATH = require('@/assets/audio/ui/first-breath.m4a');

const layer = (
  assetId: WorldSoundAssetId,
  volume: number,
  rate = 1
): WorldSoundLayer => ({
  assetId,
  source: SOUND_SOURCE_BY_ID[assetId],
  volume,
  rate,
});

/**
 * The six worlds share a tiny local sound library but never the same treatment.
 * Rates and levels are restrained on purpose: sound supports the breath rather
 * than becoming another instruction to follow.
 */
export const WORLD_SOUND_BY_ID: Record<WorldId, WorldSoundProfile> = {
  constellation: {
    // What the painting shows is what one hears: water at the feet, pines, the cabin.
    primary: layer('lake-shore', 0.24),
    secondary: layer('lake-night', 0.15),
    cue: FIRST_BREATH,
    cueVolume: 0.22,
  },
  dawn: {
    primary: layer('canopy', 0.19, 1.06),
    secondary: layer('ocean', 0.1),
    cue: FIRST_BREATH,
    cueVolume: 0.3,
  },
  forest: {
    primary: layer('rain', 0.26),
    secondary: layer('pines', 0.11, 0.92),
    cue: null,
    cueVolume: 0,
  },
  tide: {
    primary: layer('ocean', 0.24, 0.88),
    secondary: layer('tidepool', 0.13),
    cue: null,
    cueVolume: 0,
  },
  sanctuary: {
    primary: layer('temple', 0.21, 0.92),
    secondary: layer('embers', 0.13),
    cue: null,
    cueVolume: 0,
  },
  cloud: {
    primary: layer('mist', 0.2, 1.08),
    secondary: layer('drift', 0.16),
    cue: FIRST_BREATH,
    cueVolume: 0.2,
  },
};

// Keep the world's foundation but let individual practices change its colour.
const OVERLAY: Partial<Record<string, WorldSoundAssetId>> = {
  'sleep-quick-fall': 'lullaby', 'sleep-body-scan': 'drift', 'sleep-night-return': 'mist',
  'stress-unclench': 'stream', 'stress-day-close': 'meadow', 'stress-storm': 'embers',
  'focus-thread': 'glass', 'focus-morning': 'canopy', 'focus-deep': 'pines',
  'anxiety-wave': 'tidepool', 'anxiety-chest': 'aurora', 'anxiety-evening': 'temple',
  'gratitude-people': 'glass', 'gratitude-ordinary': 'stream', 'gratitude-year': 'lullaby',
  'dream-recall': 'meadow', 'dream-question': 'drift', 'dream-lucid': 'aurora',
  'story-forest': 'canopy', 'story-tide': 'ocean',
};

export function resolveSoundProfile(worldId: WorldId, mix?: SoundMix, sessionId?: string): WorldSoundProfile {
  const profile = WORLD_SOUND_BY_ID[worldId];
  if (mix) {
    return {
      ...profile,
      cue: null,
      cueVolume: 0,
      primary: layer(mix.primary, mix.primaryLevel * 0.3),
      secondary: mix.secondary ? layer(mix.secondary, mix.secondaryLevel * 0.3) : null,
    };
  }
  // A place keeps its own sound: nobody changes lakes between two sessions.
  const overlay = sessionId && worldId !== 'constellation' ? OVERLAY[sessionId] : undefined;
  if (!overlay || overlay === profile.primary.assetId) return profile;
  return { ...profile, secondary: layer(overlay, 0.14) };
}
