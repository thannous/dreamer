import { fetchJSON } from '@/shared/network/http';
import { getSymbolById } from './dictionary';
import type { ExtendedSymbolContent, SymbolLanguage } from './types';

export type ExtendedSymbolContentMap = Record<string, ExtendedSymbolContent>;

// The service worker retains visited readings across launches. Keep only the
// last few in JS for synchronous back navigation and deduplicate concurrent opens.
const loaded = new Map<string, ExtendedSymbolContentMap>();
const pending = new Map<string, Promise<ExtendedSymbolContentMap>>();

async function read(language: SymbolLanguage, id: string): Promise<ExtendedSymbolContentMap> {
  if (!process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION) {
    // Expo development and standalone exports have no generated reading files.
    // The production build inlines the version and Metro removes this branch.
    const all = (await import('@/data/app/dream-symbols-extended.json')).default as Record<string, Record<SymbolLanguage, ExtendedSymbolContent>>;
    return { [id]: all[id][language] };
  }
  const url = `/symbol-readings/${process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION}/${language}/${id}.json`;
  const content = await fetchJSON<ExtendedSymbolContent>(url, { timeoutMs: 20_000 });
  if (typeof content?.fullInterpretation !== 'string' || !Array.isArray(content.variations)
    || !content.variations.every(v => typeof v?.context === 'string' && typeof v.meaning === 'string')) {
    throw new Error('Unexpected symbol reading');
  }
  return { [id]: content };
}

export function peekExtendedSymbolContent(language: SymbolLanguage, id: string): ExtendedSymbolContentMap | undefined {
  return loaded.get(`${language}/${id}`);
}

export function loadExtendedSymbolContent(language: SymbolLanguage, id: string): Promise<ExtendedSymbolContentMap> {
  if (!getSymbolById(id)) return Promise.resolve({});
  const key = `${language}/${id}`;
  const cached = loaded.get(key);
  if (cached) return Promise.resolve(cached);

  let request = pending.get(key);
  if (!request) {
    request = read(language, id).then(content => {
      if (loaded.size >= 24) loaded.delete(loaded.keys().next().value!);
      loaded.set(key, content);
      return content;
    }).finally(() => pending.delete(key));
    pending.set(key, request);
  }
  return request;
}
