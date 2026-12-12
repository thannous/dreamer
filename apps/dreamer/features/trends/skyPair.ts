import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import type { SymbolIndex } from '@/apps/dreamer/features/symbols/links';
import type { SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import type { DreamSky, SkyConstellation } from './sky';

/** A private reading invitation, separate from the statistical constellations and the poster. */
export type SkyPair = { stars: [number, number] } & (
  | { reason: 'symbol'; label?: string }
  | { reason: 'memory' }
  | { reason: 'word'; label: string }
);

/** Stay on the same thread as the story. Read the arrival with its neighbour,
 * or the last two dreams when exploring a different constellation. */
export function pairInConstellation({ stars, symbol }: SkyConstellation, focusIndex: number): SkyPair {
  const position = stars.indexOf(focusIndex);
  const end = position < 0 ? stars.length - 1 : Math.max(1, position);
  return {
    stars: [stars[end - 1], stars[end]],
    reason: 'symbol',
    label: symbol.kind === 'dictionary' ? symbol.name : undefined,
  };
}

const words = (value: string) => value.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}]+/gu) ?? [];

// Only dictionary labels may be shown before opening the two dreams. The dreamer's
// own notes, names and sentences never become a label, a share target or a route.
function dictionaryWords(language: SymbolLanguage) {
  // Keep the dictionary lazy, as in the journal's symbol index.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getSymbolsByCategory } = require('@/apps/dreamer/features/symbols/dictionary') as typeof import('@/apps/dreamer/features/symbols/dictionary');
  const labels = new Map<string, string>();
  for (const entry of [...getSymbolsByCategory('places'), ...getSymbolsByCategory('objects')]) {
    for (const label of entry.names[language].split(' / ')) {
      const tokens = words(label);
      if (tokens.length === 1 && tokens[0].length >= 3) labels.set(tokens[0], label);
    }
  }
  return labels;
}

/**
 * One factual connection between two stories. Prefer a symbol already attached
 * to both, then an identical recurrence note, then the same word for a place or object.
 * A word in common never implies that the dreamer meant the same place.
 */
export function findSkyPair(sky: DreamSky, index: SymbolIndex, language: SymbolLanguage, anchor?: number): SkyPair | null {
  const { stars } = sky;
  if (stars.length < 2) return null;
  const positions = new Map(stars.map(({ dream }, i) => [getDreamIdentityKey(dream), i]));
  let best: SkyPair | null = null;
  for (const symbol of index.symbols.values()) {
    let previous: number | undefined;
    for (const { dream } of symbol.appearances) {
      const at = positions.get(getDreamIdentityKey(dream));
      if (at === undefined || !stars[at].analyzed || previous === at) continue;
      if (previous !== undefined && (anchor === undefined || previous === anchor || at === anchor)
        && (!best || at > best.stars[1])) {
        best = { stars: [previous, at], reason: 'symbol', label: symbol.kind === 'dictionary' ? symbol.name : undefined };
      }
      previous = at;
    }
  }
  if (best) return best;

  // Check only exact matches across distinct stories, newest first. Ignore generic
  // flags like "childhood", broad themes, chat, private notes and AI interpretations.
  const matches = (keys: (i: number) => string[], labels?: Map<string, string>): SkyPair | null => {
    const seen = new Map<string, number>();
    for (let i = stars.length - 1; i >= 0; i--) {
      for (const key of new Set(keys(i))) {
        const other = seen.get(key);
        if (other !== undefined && (anchor === undefined || i === anchor || other === anchor)) {
          const label = labels?.get(key);
          return label ? { stars: [i, other], reason: 'word', label } : { stars: [i, other], reason: 'memory' };
        }
        if (other === undefined || i === anchor) seen.set(key, i);
      }
    }
    return null;
  };
  const memory = matches(i => {
    const note = stars[i].dream.memory?.recurrenceNote?.trim().normalize('NFC').toLowerCase();
    return note && words(note).length >= 2 ? [note] : [];
  });
  if (memory) return memory;
  const labels = dictionaryWords(language);
  return matches(i => words(stars[i].dream.transcript).filter(token => labels.has(token)), labels);
}
