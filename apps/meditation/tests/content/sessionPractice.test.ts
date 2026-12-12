import {
  getSessionPractice,
  SESSION_METHODS,
  SESSION_PRACTICE_BY_ID,
} from '@/content/sessionPractice';
import { SESSIONS, SESSION_BY_ID } from '@/content/sessions';
import { translate, type TranslationKey } from '@/lib/i18n';

const LANGUAGES = ['en', 'fr', 'de', 'es', 'it', 'pt'] as const;
const METHOD_KEYS = SESSION_METHODS.map(
  (method) => `session.method.${method}` as const
);

describe('session method metadata', () => {
  it('covers every catalogue session exactly once', () => {
    const sessionIds = SESSIONS.map((session) => session.id).sort();
    const practiceIds = Object.keys(SESSION_PRACTICE_BY_ID).sort();

    expect(practiceIds).toEqual(sessionIds);
    expect(practiceIds).toHaveLength(24);
  });

  it.each(LANGUAGES)('gives each practice a distinct translated instruction in %s', (lang) => {
    const cues = SESSIONS.map(({ id }) => {
      const key = `session.${id}.cue` as TranslationKey;
      const cue = translate(lang, key);
      expect(cue).not.toBe(key);
      expect(cue).not.toMatch(/\d+\s*min/i);
      return cue;
    });
    expect(new Set(cues).size).toBe(SESSIONS.length);
  });

  it('keeps the method vocabulary small and typed', () => {
    const usedMethods = new Set(SESSIONS.map((session) => getSessionPractice(session.id).method));

    for (const method of usedMethods) {
      expect(SESSION_METHODS).toContain(method);
    }
    // No method the catalogue does not use, and none without its own copy in every language.
    expect([...SESSION_METHODS].sort()).toEqual([...usedMethods].sort());
    for (const language of LANGUAGES) {
      for (const key of METHOD_KEYS) {
        expect(translate(language, key)).not.toBe(key);
      }
    }
  });

  it('keeps method copy distinct in every language', () => {
    for (const language of LANGUAGES) {
      const methods = METHOD_KEYS.map((key) => translate(language, key));

      expect(new Set(methods).size).toBe(SESSION_METHODS.length);
      expect(translate(language, 'session.method.label')).toContain('{method}');
    }
  });

  it('does not invent a practice for an unknown session id', () => {
    expect(() => getSessionPractice('not-a-session')).toThrow(
      'Missing method metadata for session not-a-session'
    );
    expect(SESSION_BY_ID['sleep-descent'].id).toBe('sleep-descent');
  });
});
