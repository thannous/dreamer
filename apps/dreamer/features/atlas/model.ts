import { isFullMoonDream } from '@/apps/dreamer/core/dream/fullMoon';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import type { LinkedSymbol, SymbolIndex } from '@/apps/dreamer/features/symbols/links';

/**
 * The constellation atlas: every symbol that came back in the journal is a constellation the
 * dreamer has discovered. Pure, read from the journal's symbol index, so it costs no request.
 */

/** The constellation atlas's route. */
export const ATLAS_ROUTE = '/constellations' as const;
/** One constellation's own page. */
export const CONSTELLATION_ROUTE = '/constellation/[key]' as const;

const LINK_KINDS = new Set(['d', 'p', 'n', 's']);

/**
 * A link key as the constellation page's path segment: `d:water` reads `d.water`. The kind
 * is one letter, so the first dot always ends it, whatever the rest holds; the router
 * percent-encodes the rest (an older reading's name may hold spaces or slashes).
 */
export function constellationParam(linkKey: string): string {
  return linkKey.replace(':', '.');
}

/** The link key a constellation page's segment names, or null when it names none. */
export function linkKeyFromParam(param: string | string[] | undefined): string | null {
  const value = Array.isArray(param) ? param[0] : param;
  if (!value) return null;
  // A link written by hand, `d:water`, still leads to its page.
  const at = value.search(/[.:]/);
  if (at !== 1 || !LINK_KINDS.has(value[0]) || value.length < 3) return null;
  return `${value[0]}:${value.slice(2)}`;
}

/** The constellation page's link for a symbol of the journal. */
export const constellationHref = (linkKey: string, star?: string) =>
  ({ pathname: CONSTELLATION_ROUTE, params: { key: constellationParam(linkKey), ...(star ? { star } : {}) } });
/** A symbol becomes a constellation on its second analyzed dream. */
export const MIN_CONSTELLATION_STARS = 2;
/** The symbols seen once that the atlas shows as faint entries, newest first. */
export const MAX_FORMING_SHOWN = 6;
/** From this many stars a constellation wears the great seal. */
export const GREAT_CONSTELLATION_STARS = 7;

export type AtlasSealKind = 'full_moon' | 'lucid' | 'great';

/** The rarity marks, in the order a card shows them. Add one here and it appears everywhere. */
export const ATLAS_SEALS: readonly { kind: AtlasSealKind; earned: (dreams: readonly DreamAnalysis[]) => boolean }[] = [
  { kind: 'full_moon', earned: (dreams) => dreams.some((dream) => isFullMoonDream(dream.id)) },
  { kind: 'lucid', earned: (dreams) => dreams.some((dream) => dream.dreamType === 'Lucid Dream') },
  { kind: 'great', earned: (dreams) => dreams.length >= GREAT_CONSTELLATION_STARS },
];

export type AtlasConstellation = {
  symbol: LinkedSymbol;
  /** One per dream the symbol appeared in, oldest first. */
  dreams: readonly DreamAnalysis[];
  /** When its second dream was noted: the night it became a constellation. */
  discoveredAt: number;
  seals: readonly AtlasSealKind[];
};

export type AtlasForming = {
  symbol: LinkedSymbol;
  /** When its only dream was noted. */
  seenAt: number;
};

export type ConstellationAtlas = {
  /** Most recently discovered first. */
  constellations: readonly AtlasConstellation[];
  /** Every symbol seen exactly once. */
  formingCount: number;
  /** The most recent of them, at most `MAX_FORMING_SHOWN`. */
  forming: readonly AtlasForming[];
};

const isConstellation = (symbol: LinkedSymbol) => symbol.appearances.length >= MIN_CONSTELLATION_STARS;

/**
 * One symbol as the atlas tells it: a constellation once it has come back, a lone star taking
 * shape before that, nothing when no analyzed dream holds it.
 */
export function describeConstellation(symbol: LinkedSymbol):
  | { kind: 'constellation'; constellation: AtlasConstellation }
  | { kind: 'forming'; forming: AtlasForming }
  | null {
  const dreams = symbol.appearances.map((appearance) => appearance.dream);
  if (dreams.length === 0) return null;
  if (!isConstellation(symbol)) return { kind: 'forming', forming: { symbol, seenAt: dreams[0].id } };
  return {
    kind: 'constellation',
    constellation: {
      symbol,
      dreams,
      discoveredAt: dreams[1].id,
      seals: ATLAS_SEALS.filter((seal) => seal.earned(dreams)).map((seal) => seal.kind),
    },
  };
}

/** How many constellations the journal holds, without building their cards. */
export function countConstellations(index: SymbolIndex): number {
  let count = 0;
  for (const symbol of index.symbols.values()) if (isConstellation(symbol)) count += 1;
  return count;
}

export function buildConstellationAtlas(index: SymbolIndex): ConstellationAtlas {
  const constellations: AtlasConstellation[] = [];
  const forming: AtlasForming[] = [];
  for (const symbol of index.symbols.values()) {
    const described = describeConstellation(symbol);
    if (described?.kind === 'forming') forming.push(described.forming);
    else if (described) constellations.push(described.constellation);
  }
  // The link key settles ties, so two symbols found in the same dream keep their places.
  constellations.sort((a, b) => b.discoveredAt - a.discoveredAt || a.symbol.linkKey.localeCompare(b.symbol.linkKey));
  forming.sort((a, b) => b.seenAt - a.seenAt || a.symbol.linkKey.localeCompare(b.symbol.linkKey));
  return { constellations, formingCount: forming.length, forming: forming.slice(0, MAX_FORMING_SHOWN) };
}
