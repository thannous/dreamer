import { getTranslator, loadTranslations } from '@/shared/i18n/i18n';
import { appendSuggestion, chatSuggestion, CHAT_TEXT_LIMIT, editDraft } from '../suggestions';

describe('reflection suggestions', () => {
  it.each(['en', 'fr', 'es', 'de', 'it', 'pt'] as const)('has editable, localized prompts in %s', async language => {
    await loadTranslations(language);
    const t = getTranslator(language);
    for (const suffix of ['edit', 'answer', 'append', 'keep', 'clear', 'full', 'respond', 'hint']) {
      const key = 'dream_chat.draft.' + suffix;
      expect(t(key)).not.toBe(key);
    }
    for (const category of ['symbols', 'emotions', 'growth']) {
      const suggestion = chatSuggestion(category, undefined, [], t);
      expect(suggestion).toEqual({ category, text: t('dream_chat.prompt.' + category) });
      expect(suggestion!.text.length).toBeLessThan(CHAT_TEXT_LIMIT);
      expect(suggestion!.text.endsWith('?')).toBe(true);
    }
    const synthesis = chatSuggestion(undefined, 'synthesis', [], t);
    expect(synthesis?.synthesis).toBe(true);
    expect(synthesis!.text.length).toBeLessThan(CHAT_TEXT_LIMIT);
    expect(chatSuggestion(undefined, 'reflection-0', ['Moon?'], t)).toEqual({
      reply: true, text: t('common.quoted', { text: 'Moon?' }) + '\n',
    });
  });

  it('accepts only known angles and indices from this reading', () => {
    const t = (key: string) => key;
    for (const id of ['reflection-1', 'reflection--1', 'reflection-00', 'reflection-0.1', 'reflection-anything']) {
      expect(chatSuggestion(undefined, id, ['Moon?'], t)).toBeUndefined();
    }
    expect(chatSuggestion('constructor', undefined, [], t)).toBeUndefined();
    expect(chatSuggestion('general', undefined, [], t)).toBeUndefined();
  });

  it('keeps the original question above an answer and refuses to truncate the user’s draft', () => {
    expect(appendSuggestion({ text: 'The sea.' }, { text: '“Which image?”\n', reply: true })?.text)
      .toBe('“Which image?”\nThe sea.');
    const text = 'a'.repeat(CHAT_TEXT_LIMIT - 2);
    expect(appendSuggestion({ text }, { text: 'b' })?.text.length).toBe(CHAT_TEXT_LIMIT);
    expect(appendSuggestion({ text }, { text: 'bc' })).toBeUndefined();
  });

  it('forgets the chosen angle when the writer clears the field', () => {
    const original = { text: 'Moon?', suggestion: { text: 'Moon?', category: 'symbols' as const } };
    expect(editDraft(original, 'The garden?').suggestion).toBe(original.suggestion);
    expect(editDraft(editDraft(original, ''), 'The garden?').suggestion).toBeUndefined();
  });
});
