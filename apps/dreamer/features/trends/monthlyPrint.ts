import type { EmotionFamilyId } from '@/apps/dreamer/core/dream/emotions';
import type { DreamAnalysis, DreamTheme } from '@/apps/dreamer/core/types';
import { isDreamAnalyzed } from '@/apps/dreamer/features/journal/usage';
import { getSymbolIndex, type LinkedSymbol } from '@/apps/dreamer/features/symbols/links';
import type { SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import { emotionFamilies } from './model';
import { getPeriodSymbols } from './symbols';
import { printMonths } from './skyWorlds';

export type Landscape = 'forest' | 'snow' | 'ridge' | 'city' | 'heights' | 'garden' | 'ocean';
export type Figure = 'door' | 'stag' | 'train' | 'stairs' | 'house' | 'wings';
export type Ink = 'amber' | 'jade' | 'indigo' | 'rose' | 'frost' | 'copper';
export type PrintDesign = ReturnType<typeof designPrint>;

const inks: Record<EmotionFamilyId, Ink> = {
  joy: 'amber', tenderness: 'rose', serenity: 'jade', fear: 'indigo', irritation: 'copper',
  urgency: 'copper', helplessness: 'indigo', disorientation: 'indigo', loneliness: 'frost',
  guilt: 'indigo', grief: 'frost', weariness: 'frost',
};
const settings: Record<DreamTheme, readonly Landscape[]> = {
  mystical: ['forest', 'heights', 'snow'], luminous: ['garden', 'ridge', 'heights'], noir: ['city', 'forest', 'ridge'],
  surreal: ['heights', 'city', 'garden'], calm: ['snow', 'garden', 'forest'], nostalgic: ['ridge', 'city', 'snow'],
};

// Keep a journal with no identified motifs varied, without inferring any new symbols.
function backdrop(dream: DreamAnalysis | undefined): Landscape {
  if (!dream) return 'forest';
  const options = settings[dream.theme ?? 'mystical'] ?? settings.mystical;
  const date = new Date(dream.id);
  return options[(date.getFullYear() + date.getMonth()) % options.length];
}
const preferred: Record<Figure, Landscape> = {
  door: 'forest', stag: 'snow', train: 'ridge', stairs: 'city', house: 'heights', wings: 'garden',
};

// Only the symbol's canonical id or its local name participates. Never scan a transcript or private note.
const motifs: [Landscape | Figure, RegExp][] = [
  ['door', /\b(door|doorway|gate|portal|porte|portail|puerta|tur|porta)\b/],
  ['stag', /\b(deer|stag|cerf|biche|ciervo|hirsch|cervo|chevreuil)\b/],
  ['train', /\b(train|trains|railway|gare|tren|zug|treno|comboio|trem)\b/],
  ['stairs', /\b(stairs|staircase|steps|escalier|marches|escalera|treppe|scale|escada)\b/],
  ['house', /\b(house|home|maison|casa|haus|heimat|villa)\b/],
  ['wings', /\b(butterfly|papillon|mariposa|schmetterling|farfalla|borboleta)\b/],
  ['forest', /\b(forest|wood|woods|tree|trees|foret|arbre|bois|bosque|wald|baum|bosco|foresta|floresta)\b/],
  ['snow', /\b(snow|winter|neige|hiver|nieve|schnee|inverno|neve)\b/],
  ['ridge', /\b(mountain|mountains|cliff|peak|volcano|cime|sommet|montagne|montana|berg|montagna|montanha)\b/],
  ['city', /\b(city|town|street|tower|castle|church|hotel|ville|rue|ciudad|stadt|citta|cidade)\b/],
  ['heights', /\b(flying|flight|plane|bird|sky|eagle|airplane|cloud|voler|ciel|oiseau|volar|himmel|fliegen|volare|voar)\b/],
  ['garden', /\b(garden|flower|flowers|rose|bee|jardin|fleur|garten|giardino|jardim)\b/],
  ['ocean', /\b(ocean|sea|water|beach|boat|wave|waves|river|lake|swimming|flood|island|whale|dolphin|mer|eau|lac|plage|vague|mar|agua|meer|wasser|mare|acqua)\b/],
];

function match(symbol: LinkedSymbol) {
  const name = (symbol.symbolId ?? symbol.name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  return motifs.find(([, pattern]) => pattern.test(name))?.[0];
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i++) result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  return result >>> 0;
}

/** Owned by the mounted sky. Opening the album computes only the visible year's art.
 * Closing the gallery releases its views and signed URLs, keeping just the local recipes. */
export function createPrintAlbum(journal: readonly DreamAnalysis[], language: SymbolLanguage) {
  type Months = ReturnType<typeof printMonths>;
  let months: Months | undefined;
  const designs = new WeakMap<Months[number], PrintDesign>();
  return {
    months: () => (months ??= printMonths(journal)),
    design(page: Months[number]) {
      let design = designs.get(page);
      if (!design) {
        design = designPrint(page.dreams, language);
        designs.set(page, design);
      }
      return design;
    },
  };
}

/** A calendar page, independent of Trends' rolling window. Dreams come from printMonths in time order. */
export function designPrint(dreams: readonly DreamAnalysis[], language: SymbolLanguage) {
  const readings = dreams.filter(isDreamAnalyzed);
  const index = getSymbolIndex(readings, language);
  const returns = getPeriodSymbols(index, readings.map(d => d.id));
  const symbols = returns.map(item => item.symbol);
  // A single appearance can illustrate a sparse month but is never described as a recurrence.
  for (const symbol of index.symbols.values()) {
    if (symbols.length === 3) break;
    if (!symbols.includes(symbol)) symbols.push(symbol);
  }
  const parts = symbols.map(match);
  const figure = parts.find((part): part is Figure => !!part && part in preferred);
  const place = parts.find((part): part is Landscape => !!part && !(part in preferred));
  const setting = place === 'forest' && figure === 'stag' ? 'snow'
    : place ?? (figure ? preferred[figure] : backdrop(readings[0] ?? dreams[0]));
  const frequencies = new Map<EmotionFamilyId, number>();
  const sequence: EmotionFamilyId[] = [];
  for (const dream of readings) {
    const families = emotionFamilies(dream);
    for (const family of families) frequencies.set(family, (frequencies.get(family) ?? 0) + 1);
    const first = families.values().next().value;
    if (first) sequence.push(first);
  }
  const ordered = [...frequencies].sort((a, b) => b[1] - a[1]);
  const mood = ordered[0]?.[1] > (ordered[1]?.[1] ?? 0) ? ordered[0][0] : undefined;
  const seed = hash(dreams.map(d => d.id).join(',') + '|' + symbols.map(s => s.linkKey).join('|'));
  const last = sequence.at(-1);
  const personal = symbols.find(s => s.kind === 'personal');
  const ink: Ink = mood ? inks[mood] : (['amber', 'jade', 'indigo', 'rose', 'frost', 'copper'] as const)[seed % 6];
  const variation = seed % 8;
  return {
    setting, figure, variation, ink, mood,
    horizon: last ? inks[last] : ink,
    first: sequence[0], last,
    headline: figure && preferred[figure] === setting ? figure : setting,
    seal: personal ? personalSeal(personal.linkKey) : undefined,
    motifs: symbols.map(s => ({ name: s.name, count: s.appearances.length, personal: s.kind === 'personal' })),
  };
}

/** The same personal symbol leaves the same little engraved rosette, in any month or language. */
function personalSeal(key: string) {
  const seed = hash(key);
  const petals = 5 + seed % 7;
  const width = 0.25 + (seed >>> 4) % 40 / 100;
  const point = (angle: number, radius: number) =>
    [200 + radius * Math.cos(angle), 322 + radius * Math.sin(angle)].map(x => x.toFixed(2)).join(' ');
  return Array.from({ length: petals }, (_, i) => {
    const angle = 2 * Math.PI * i / petals;
    const radius = 11 + ((seed >>> (i * 2)) & 3);
    return `M200 322Q${point(angle - width, 10)} ${point(angle, radius)}Q${point(angle + width, 10)} 200 322`;
  }).join(' ');
}

/** The six angular sectors keep the centre free and the tappable stars apart on compact phones. */
export function printPoint(id: number, position: number, count: number) {
  const day = new Date(id).getDate();
  const angle = Math.PI * (0.84 + 1.32 * position / Math.max(1, count - 1) + (day - 16) * 0.0026);
  const radius = 110 + hash(String(id)) % 28;
  return { x: 200 + radius * Math.cos(angle), y: 200 + radius * Math.sin(angle) };
}

export function isClosedMonth(month: number, now: number) {
  const date = new Date(now);
  return month < new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

// Never spread the design here. The names of personal symbols, the journal and its dates stay on device.
export function printRequest(month: number, design: PrintDesign) {
  const d = new Date(month);
  const number = d.getMonth() + 1;
  return {
    action: 'create', month: number, offset: new Date(d.getFullYear(), number, 1).getTimezoneOffset(),
    setting: design.setting, figure: design.figure ?? 'none', ink: design.ink, horizon: design.horizon,
    variation: design.variation,
  };
}
