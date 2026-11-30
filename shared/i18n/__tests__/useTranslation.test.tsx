/**
 * @jest-environment jsdom
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { useLayoutEffect } from 'react';

import { useTranslation } from '../useTranslation';
// Mock LanguageContext
const mockLanguage = ((factory: any) => factory())(() => ({ current: 'en' }));
const mockLoadTranslations = jest.fn((_language: string) => new Promise<void>(() => {}));
const mockLoadedLanguages = new Set(['en']);

jest.mock('../LanguageContext', () => ({
  useLanguage: () => ({
    language: mockLanguage.current,
    setLanguage: jest.fn(),
    locale: { languageTag: `${mockLanguage.current}-US` },
  }),
}));

// Mock i18n getTranslator
jest.mock('../i18n', () => ({
  areTranslationsLoaded: (language: string) => mockLoadedLanguages.has(language),
  getTranslator: (lang: string) => {
    const translations: Record<string, Record<string, string>> = {
      en: {
        'common.hello': 'Hello',
        'common.greeting': 'Hello, {name}!',
        'common.count': 'You have {count} items',
        'common.cancel': 'Cancel',
      },
      fr: {
        'common.hello': 'Bonjour',
        'common.greeting': 'Bonjour, {name}!',
        'common.count': 'Vous avez {count} articles',
        'common.cancel': 'Annuler',
      },
      es: {
        'common.hello': 'Hola',
        'common.greeting': 'Hola, {name}!',
        'common.count': 'Tienes {count} artículos',
        'common.cancel': 'Cancelar',
      },
    };

    return (key: string, replacements?: Record<string, string | number>) => {
      const langTranslations = translations[lang] || translations.en;
      let result = langTranslations[key] || key;

      if (replacements) {
        for (const [k, v] of Object.entries(replacements)) {
          result = result.replace(`{${k}}`, String(v));
        }
      }

      return result;
    };
  },
  loadTranslations: (language: string) => mockLoadTranslations(language),
}));

beforeEach(() => {
  mockLanguage.current = 'en';
  mockLoadedLanguages.clear();
  mockLoadedLanguages.add('en');
  mockLoadTranslations.mockClear();
  mockLoadTranslations.mockImplementation(() => new Promise<void>(() => {}));
});

describe('useTranslation', () => {
  describe('translation function', () => {

    it('given French language when translating key then returns French text', () => {
      mockLanguage.current = 'fr';
      const { result } = renderHook(() => useTranslation());

      expect(result.current.t('common.hello')).toBe('Bonjour');
    });
  });

  describe('currentLang', () => {

    it('given French language when getting currentLang then returns fr', () => {
      mockLanguage.current = 'fr';
      const { result } = renderHook(() => useTranslation());

      expect(result.current.currentLang).toBe('fr');
    });
  });

  describe('memoization', () => {
    it('given same language when re-rendering then returns stable reference', () => {
      mockLanguage.current = 'en';
      const { result, rerender } = renderHook(() => useTranslation());

      const firstT = result.current.t;
      rerender();
      const secondT = result.current.t;

      expect(firstT).toBe(secondT);
    });

    it('given async locale load when translations finish then exposes a new translation revision', async () => {
      mockLanguage.current = 'fr';
      let resolveLoad: (() => void) | undefined;
      mockLoadTranslations.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            resolveLoad = resolve;
          })
      );

      const { result } = renderHook(() => useTranslation());

      expect(result.current.translationRevision).toBe(0);
      expect(mockLoadTranslations).toHaveBeenCalledWith('fr');

      await act(async () => {
        mockLoadedLanguages.add('fr');
        resolveLoad?.();
      });

      await waitFor(() => {
        expect(result.current.translationRevision).toBe(1);
      });
    });

    it('refreshes fallback text when the pack becomes ready between render and effect', async () => {
      mockLanguage.current = 'fr';
      mockLoadTranslations.mockResolvedValue(undefined);

      const { result } = renderHook(() => {
        const translation = useTranslation();
        useLayoutEffect(() => {
          mockLoadedLanguages.add('fr');
        }, []);
        return translation;
      });

      await act(async () => { await Promise.resolve(); });

      expect(mockLoadTranslations).toHaveBeenCalledWith('fr');
      expect(result.current.translationRevision).toBe(1);
    });

    it('ignores an old language load after switching to a cached language', async () => {
      mockLanguage.current = 'fr';
      let resolveLoad: (() => void) | undefined;
      mockLoadTranslations.mockImplementation(() => new Promise<void>((resolve) => {
        resolveLoad = resolve;
      }));
      const { result, rerender } = renderHook(() => useTranslation());

      mockLanguage.current = 'en';
      rerender();
      await act(async () => {
        mockLoadedLanguages.add('fr');
        resolveLoad?.();
      });

      expect(result.current.currentLang).toBe('en');
      expect(result.current.translationRevision).toBe(0);
      expect(result.current.t('common.hello')).toBe('Hello');
    });
  });

});
