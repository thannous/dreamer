import { fetchJSONWithSession } from '@/apps/dreamer/core/lib/apiSession';
import { getApiBaseUrl } from '@/shared/network/config';
import { mockStorage } from '@/shared/storage/mockDeviceStore';
import { isMockModeEnabled } from '@/shared/platform/env';
import { moonCycleAt, MOON_LETTER_MIN_DREAMS } from '@/apps/dreamer/features/recap/moonLetter';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';

export type MoonLetter = {
  fullMoonAt: string;
  lang: string;
  opening: string;
  /** The rest of the letter: null for a free account, which reads the opening only. */
  body: string | null;
  locked: boolean;
  reply?: string | null;
  dreamCount: number;
};

export type MoonLetterResult = {
  fullMoonAt: string;
  letter: MoonLetter | null;
  /** Why there is no letter: too few dreams this cycle, being written, or an earlier cycle without one. */
  reason: 'too_few_dreams' | 'writing' | 'not_written' | null;
  dreamCount: number | null;
  minDreams: number;
  previous: { fullMoonAt: string; opening: string; dreamCount: number; reply?: string | null }[];
};

const isText = (value: unknown, max: number): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isCount = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0;
const isDate = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value));

export const MOON_REPLY_LIMIT = 1200;
const validReply = (value: unknown) => value == null || isText(value, MOON_REPLY_LIMIT);

function parseResult(value: unknown): MoonLetterResult {
  const result = value as MoonLetterResult | null;
  const letter = result?.letter;
  if (!result || !isDate(result.fullMoonAt) || !isCount(result.minDreams) || !Array.isArray(result.previous)
    || !(result.reason === null || ['too_few_dreams', 'writing', 'not_written'].includes(result.reason))
    || !(result.dreamCount === null || isCount(result.dreamCount))
    || result.previous.some((entry) => !isDate(entry?.fullMoonAt) || !isText(entry.opening, 400) || !isCount(entry.dreamCount) || !validReply(entry.reply))
    || (letter !== null && (!letter || !isDate(letter.fullMoonAt) || !isText(letter.opening, 400) || !isCount(letter.dreamCount)
      || typeof letter.locked !== 'boolean' || (letter.locked ? letter.body !== null || letter.reply != null : !isText(letter.body, 9000) || !validReply(letter.reply))))
    || (letter === null && result.reason === null)) {
    throw new Error('Invalid moon letter response');
  }
  return result;
}

// Mock mode reads a fixed letter, so the screen can be seen without the api.
const MOCK_LETTERS: Record<'fr' | 'en', { opening: string; body: string }> = {
  fr: {
    opening: 'Ce cycle, l’eau est revenue dans presque tous tes rêves, d’abord comme une menace, puis comme un passage.',
    body: 'Au début, la mer montait derrière toi et tu cherchais une porte. Quelques nuits plus tard, tu marchais sur une rivière de verre sans avoir peur de tomber.\n\nLa maison de ton enfance est restée en arrière-plan, toujours éclairée, jamais habitée. Tu y entrais sans jamais t’y arrêter.\n\nQue se passerait-il si, au prochain cycle, tu ouvrais une de ses fenêtres ?',
  },
  en: {
    opening: 'This cycle, water came back in almost every dream, first as a threat, then as a way through.',
    body: 'At first the sea rose behind you and you looked for a door. A few nights later you walked on a river of glass without fear of falling.\n\nYour childhood home stayed in the background, always lit, never lived in. You went in without ever staying.\n\nWhat would happen if, next cycle, you opened one of its windows?',
  },
};

// The QA journal may supply a letter written for its own fixture. Never use it outside mock mode.
const replyKey = (owner: string, cycle: string) => 'letter.reply.' + owner + '.' + cycle;
function mockLetter(lang: string, plus: boolean, owner: string, fullMoonAt?: string): MoonLetterResult {
  const cycle = moonCycleAt(Date.now());
  const current = new Date(cycle.fullMoonAt).toISOString();
  const shown = fullMoonAt ?? current;
  const previous = new Date(moonCycleAt(Date.parse(shown)).previousFullMoonAt).toISOString();
  const fixture = mockStorage['letter.fixture.' + shown + '.' + lang];
  const text = fixture ? JSON.parse(fixture) as { opening: string; body: string; dreamCount: number }
    : { ...MOCK_LETTERS[lang === 'fr' ? 'fr' : 'en'], dreamCount: fullMoonAt ? 4 : 5 };
  const reply = (date: string) => plus ? mockStorage[replyKey(owner, date)] ?? null : null;
  const letter = { fullMoonAt: shown, lang, opening: text.opening, body: plus ? text.body : null, locked: !plus, dreamCount: text.dreamCount, reply: reply(shown) };
  return {
    fullMoonAt: shown,
    letter,
    reason: null,
    dreamCount: text.dreamCount,
    minDreams: MOON_LETTER_MIN_DREAMS,
    previous: shown === current || fixture ? [{ fullMoonAt: previous, opening: MOCK_LETTERS[lang === 'fr' ? 'fr' : 'en'].opening, dreamCount: 4, reply: reply(previous) }] : [],
  };
}

/**
 * This cycle's full moon letter, written on its first request, or an earlier cycle's when
 * `fullMoonAt` names it. Signed-in accounts only.
 */
export async function fetchMoonLetter(options: {
  lang: string;
  fullMoonAt?: string;
  /** Mock mode only: whether the letter reads as Plus. */
  mockPlus?: boolean;
  mockOwner?: string;
  signal?: AbortSignal;
}): Promise<MoonLetterResult> {
  if (isMockModeEnabled()) return mockLetter(options.lang, options.mockPlus ?? false, options.mockOwner ?? '', options.fullMoonAt);
  const result = await fetchJSONWithSession<unknown>(`${getApiBaseUrl()}/moon-letter`, {
    method: 'POST',
    body: { edition: 2, lang: options.lang, ...(options.fullMoonAt ? { fullMoonAt: options.fullMoonAt } : {}) },
    ...NETWORK_REQUEST_POLICIES.moonLetter,
    signal: options.signal,
  });
  return parseResult(result);
}

export async function saveMoonReply(owner: string, fullMoonAt: string, lang: string, reply: string) {
  const value = reply.trim();
  if (value.length > MOON_REPLY_LIMIT) throw new Error('Invalid reply');
  if (isMockModeEnabled()) {
    const key = replyKey(owner, fullMoonAt);
    if (value) mockStorage[key] = value;
    else delete mockStorage[key];
    return;
  }
  const result = await fetchJSONWithSession<{ saved?: boolean }>(`${getApiBaseUrl()}/moon-letter`, {
    method: 'POST', body: { edition: 2, lang, fullMoonAt, reply: value },
    ...NETWORK_REQUEST_POLICIES.moonLetter,
  });
  if (result?.saved !== true) throw new Error('Reply not saved');
}
