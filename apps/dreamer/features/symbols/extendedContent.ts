import type { ExtendedSymbolContent, SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import { scheduleIdleTask } from '@/shared/platform/scheduleIdleTask';
import { refreshSymbolFile, symbolCacheFile } from './symbolFileCache';

export type ExtendedSymbolContentMap = Record<string, ExtendedSymbolContent>;

// Published by the marketing site build (scripts/docs-build.js) from the same
// sources as data/app/. Bundling all six languages cost about 1 MB of every
// download; the reader's language is ~160 KB over the wire, fetched once.
export const SYMBOL_CONTENT_BASE_URL = 'https://noctalia.app/content/symbols';

// The refresh hashes, parses and compares a whole language, so it stays clear of the symbol
// page's opening.
const REFRESH_AFTER_MS = 3_000;

const loaded = new Map<SymbolLanguage, ExtendedSymbolContentMap>();
const pending = new Map<SymbolLanguage, Promise<ExtendedSymbolContentMap>>();
const refreshedThisSession = new Set<SymbolLanguage>();

function isContentMap(value: unknown): value is ExtendedSymbolContentMap {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.values(value).every(
    (entry) => !!entry && typeof (entry as ExtendedSymbolContent).fullInterpretation === 'string',
  );
}

function download(language: SymbolLanguage): Promise<ExtendedSymbolContentMap> {
  const name = `${language}.json`;
  return refreshSymbolFile(name, `${SYMBOL_CONTENT_BASE_URL}/${name}`, loaded.get(language),
    isContentMap, data => loaded.set(language, data));
}

async function readCache(language: SymbolLanguage): Promise<ExtendedSymbolContentMap | undefined> {
  try {
    const file = symbolCacheFile(`${language}.json`);
    if (!file.exists) return undefined;
    const data: unknown = JSON.parse(await file.text());
    return isContentMap(data) ? data : undefined;
  } catch {
    return undefined;
  }
}

async function readOrDownload(language: SymbolLanguage): Promise<ExtendedSymbolContentMap> {
  const cached = await readCache(language);
  if (!cached) {
    const data = await download(language);
    refreshedThisSession.add(language);
    return data;
  }

  loaded.set(language, cached);
  // Serve the copy on disk right away, and pick up site edits once per launch.
  if (!refreshedThisSession.has(language)) {
    refreshedThisSession.add(language);
    setTimeout(() => {
      scheduleIdleTask(() => { void download(language).catch(() => undefined); });
    }, REFRESH_AFTER_MS);
  }
  return cached;
}

/** Content already in memory, so a revisited symbol renders without a loading pass. */
export function peekExtendedSymbolContent(language: SymbolLanguage, _id?: string): ExtendedSymbolContentMap | undefined {
  return loaded.get(language);
}

/**
 * Full interpretations and variations for one language. The first call downloads
 * them into the document directory; later launches read that copy, so the
 * dictionary keeps working offline after one connected visit.
 */
export function loadExtendedSymbolContent(language: SymbolLanguage, _id?: string): Promise<ExtendedSymbolContentMap> {
  const inMemory = loaded.get(language);
  if (inMemory) return Promise.resolve(inMemory);

  let request = pending.get(language);
  if (!request) {
    request = readOrDownload(language).finally(() => pending.delete(language));
    pending.set(language, request);
  }
  return request;
}
