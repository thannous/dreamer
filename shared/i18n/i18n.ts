import { Platform } from 'react-native';

import type { AppLanguage } from '@/shared/i18n/types';

import en from './locales/en';

export type Translations = Record<string, string>;

const DEFAULT_LANGUAGE: AppLanguage = 'en';
const SUPPORTED_LANGUAGES: readonly AppLanguage[] = ['en', 'fr', 'es', 'de', 'it', 'pt'] as const;

const escapeRegex = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type PlaceholderPatterns = {
  doubleBracePattern: RegExp;
  singleBracePattern: RegExp;
};

type TranslationModule = { default?: Translations } | Translations;

type LanguageModuleLoader = {
  importModule: () => Promise<TranslationModule>;
  requireModule: () => TranslationModule;
};

const placeholderPatternCache = new Map<string, PlaceholderPatterns>();

function getPlaceholderPatterns(key: string): PlaceholderPatterns {
  const cached = placeholderPatternCache.get(key);
  if (cached) {
    return cached;
  }

  const escapedKey = escapeRegex(key);
  const patterns = {
    doubleBracePattern: new RegExp(`\\{\\{\\s*${escapedKey}\\s*\\}\\}`, 'g'),
    singleBracePattern: new RegExp(`\\{${escapedKey}\\}`, 'g'),
  };
  placeholderPatternCache.set(key, patterns);
  return patterns;
}

const loadedTranslations: Partial<Record<AppLanguage, Translations>> = {
  en,
};

const loadingPromises = new Map<AppLanguage, Promise<Translations>>();

const resolveLanguage = (lang?: string): AppLanguage => {
  if (!lang) {
    return DEFAULT_LANGUAGE;
  }

  const normalized = lang.toLowerCase();
  if (SUPPORTED_LANGUAGES.includes(normalized as AppLanguage)) {
    return normalized as AppLanguage;
  }

  const base = normalized.split(/[-_]/)[0];
  if (SUPPORTED_LANGUAGES.includes(base as AppLanguage)) {
    return base as AppLanguage;
  }

  return DEFAULT_LANGUAGE;
};

async function importLanguagePack(language: AppLanguage): Promise<Translations> {
  const getTranslations = (module: TranslationModule): Translations =>
    (module as { default?: Translations }).default ?? (module as Translations);

  const resolveModule = async (loader: LanguageModuleLoader): Promise<Translations> => {
    try {
      return getTranslations(await loader.importModule());
    } catch (dynamicImportError) {
      try {
        // Jest in CJS mode cannot evaluate dynamic import without vm modules.
        // Fallback to require keeps unit tests deterministic while preserving runtime behavior.
        return getTranslations(loader.requireModule());
      } catch {
        throw dynamicImportError;
      }
    }
  };

  const loaders: Partial<Record<AppLanguage, LanguageModuleLoader>> = {
    fr: {
      importModule: () => import('./locales/fr'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('./locales/fr') as TranslationModule,
    },
    es: {
      importModule: () => import('./locales/es'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('./locales/es') as TranslationModule,
    },
    de: {
      importModule: () => import('./locales/de'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('./locales/de') as TranslationModule,
    },
    it: {
      importModule: () => import('./locales/it'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('./locales/it') as TranslationModule,
    },
    pt: {
      importModule: () => import('./locales/pt'),
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      requireModule: () => require('./locales/pt') as TranslationModule,
    },
  };

  switch (language) {
    case 'en':
      return en;
    case 'fr':
    case 'es':
    case 'de':
    case 'it':
    case 'pt':
      return resolveModule(loaders[language]!);
    default:
      return en;
  }
}

export function areTranslationsLoaded(lang?: string): boolean {
  return loadedTranslations[resolveLanguage(lang)] !== undefined;
}

export async function loadTranslations(lang?: string): Promise<Translations> {
  const language = resolveLanguage(lang);
  const existing = loadedTranslations[language];
  if (existing) {
    return existing;
  }

  const pending = loadingPromises.get(language);
  if (pending) {
    return pending;
  }

  const promise = importLanguagePack(language)
    .then((pack) => {
      loadedTranslations[language] = pack;
      loadingPromises.delete(language);
      return pack;
    })
    .catch((error) => {
      loadingPromises.delete(language);
      if (__DEV__) {
        console.warn('[i18n] failed to load translations, falling back to en', { language, error });
      }
      return loadedTranslations[DEFAULT_LANGUAGE] ?? en;
    });

  loadingPromises.set(language, promise);
  return promise;
}

export const getTranslator = (lang?: string) => {
  const language = resolveLanguage(lang);
  const fallbackTranslations = loadedTranslations[DEFAULT_LANGUAGE] ?? en;

  if (language !== DEFAULT_LANGUAGE && !loadedTranslations[language]) {
    void loadTranslations(language);
  }

  return (key: string, replacements?: Record<string, string | number>): string => {
    const languageTranslations = loadedTranslations[language] ?? fallbackTranslations;
    const platform = Platform.OS;
    const platformKey = platform === 'ios' || platform === 'android' ? `${key}.${platform}` : null;
    let s = (platformKey
      ? languageTranslations[platformKey] ?? fallbackTranslations[platformKey]
      : undefined)
      ?? languageTranslations[key]
      ?? fallbackTranslations[key]
      ?? key;

    if (replacements) {
      for (const [k, value] of Object.entries(replacements)) {
        const replacement = String(value);
        const { doubleBracePattern, singleBracePattern } = getPlaceholderPatterns(k);
        // A function inserts the value as is: a dreamer's "$&" or "$$" stays theirs.
        s = s.replace(doubleBracePattern, () => replacement).replace(singleBracePattern, () => replacement);
      }
    }

    return s;
  };
};
