import { SESSION_METHODS, getSessionPractice } from '@/content/sessionPractice';
import { SESSIONS } from '@/content/sessions';
import { translate, type TranslationKey } from '@/lib/i18n';
import { searchSessions } from '@/lib/library';

const fr = (key: string) => translate('fr', key as TranslationKey);

describe('Catalogue search', () => {
  it.each(['10 min', '10', '10min', '10 minutes', '10 Min.', '10 Minuten', '10 minuti', '10 minutos'])(
    'matches only ten-minute sessions for “%s”', query => {
      const results = searchSessions(query, fr);
      expect(results).toHaveLength(7);
      expect(results.every(session => session.durationSec === 600)).toBe(true);
    }
  );

  it('preserves the category while matching the exact time', () => {
    const results = searchSessions('Sommeil, 10 min', fr);
    expect(results.map(session => session.id)).toContain('sleep-descent');
    expect(results.every(session => session.durationSec === 600)).toBe(true);
    expect(searchSessions('10 min SOMMEIL', fr)).toEqual(results);
    expect(searchSessions('Sommeil, 10 min…', fr)).toEqual(results);
    expect(searchSessions('10 min,Sommeil', fr)).toEqual(results);
    expect(searchSessions('Sommeil', fr, SESSIONS, 10)).toEqual(results);
    expect(searchSessions('', fr, SESSIONS, 5)).toHaveLength(6);
    expect(searchSessions('7 min', fr)).toEqual([]);
  });

  it('matches accents and keyboard apostrophes', () => {
    expect(searchSessions('anxiete', fr)).toHaveLength(4);
    expect(searchSessions('Anxiété', fr)).toEqual(searchSessions('anxiete', fr));
    expect(searchSessions("L'anxiete du soir", fr).map(item => item.id)).toEqual(['anxiety-evening']);
  });

  it.each(SESSION_METHODS)('finds every session with the displayed method %s', method => {
    for (const language of ['fr', 'en', 'de', 'es', 'it', 'pt'] as const) {
      const t = (key: string) => translate(language, key as TranslationKey);
      const results = searchSessions(t(`session.method.${method}`), t);
      const practices = SESSIONS.filter(session => getSessionPractice(session.id).method === method);
      expect(results).toEqual(expect.arrayContaining(practices));
    }
  });
});
