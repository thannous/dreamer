import { describe, expect, it } from '@jest/globals';

import { isCategoryExplored } from '../categories';
import type { ChatMessage } from '@/apps/dreamer/core/types';

describe('chatCategoryUtils', () => {
  it('returns false when history is empty', () => {
    expect(isCategoryExplored([], 'symbols')).toBe(false);
  });

  it('returns false when only user prompt exists', () => {
    const history: ChatMessage[] = [{ id: 'm1', role: 'user', text: 'Q', meta: { category: 'symbols' } }];
    expect(isCategoryExplored(history, 'symbols')).toBe(false);
  });

  it('returns false when only error message follows prompt', () => {
    const errorFr = 'Désolé, une erreur est survenue. Réessaie.';
    const history: ChatMessage[] = [
      { id: 'm1', role: 'user', text: 'Q', meta: { category: 'symbols' } },
      { id: 'm2', role: 'model', text: errorFr },
    ];
    expect(isCategoryExplored(history, 'symbols')).toBe(false);
  });

  it('does not complete a failed category with an unrelated later answer', () => {
    const history: ChatMessage[] = [
      { id: 'u1', role: 'user', text: 'symbols', meta: { category: 'symbols' } },
      { id: 'u2', role: 'user', text: 'emotions', meta: { category: 'emotions' } },
      { id: 'm2', role: 'model', text: 'Emotion answer' },
    ];
    expect(isCategoryExplored(history, 'symbols')).toBe(false);
    expect(isCategoryExplored(history, 'emotions')).toBe(true);
  });

  it('returns true when a non-error model reply follows prompt', () => {
    const history: ChatMessage[] = [
      { id: 'm1', role: 'user', text: 'Q', meta: { category: 'symbols' } },
      { id: 'm2', role: 'model', text: 'Here is an answer.' },
    ];
    expect(isCategoryExplored(history, 'symbols')).toBe(true);
  });

  it('checks all categories together with the same reply and whitespace rules', () => {
    const prompt: ChatMessage = { id: 'u', role: 'user', text: '  What insights  for personal growth can you share based on this dream? ' };
    const tagged: ChatMessage = { id: 'tag', role: 'user', text: 'Q', meta: { category: 'emotions' } };
    const general: ChatMessage = { id: 'g', role: 'user', text: 'Q', meta: { category: 'general' } };
    const reply: ChatMessage = { id: 'm', role: 'model', text: 'An answer' };
    const failed: ChatMessage = { ...reply, text: ' Lo siento,  ocurrió un error. Inténtalo de nuevo.  ' };
    for (const history of [[prompt, reply], [prompt, failed], [tagged, reply], [general, reply], [prompt, general, reply]]) {
      const expected = (['symbols', 'emotions', 'growth'] as const).some(category => isCategoryExplored(history, category));
      expect(isCategoryExplored(history, 'any')).toBe(expected);
    }
    expect(isCategoryExplored([prompt, reply], 'any')).toBe(true);
    expect(isCategoryExplored([prompt, failed], 'any')).toBe(false);
    expect(isCategoryExplored([general, reply], 'any')).toBe(false);
  });

  it('matches legacy prompt text without meta in every supported language', () => {
    const prompts = [
      'Tell me about the symbolic meanings in my dream. What do the key symbols represent?',
      'Parle-moi des significations symboliques de mon rêve. Que représentent les symboles clés ?',
      'Cuéntame sobre los significados simbólicos de mi sueño. ¿Qué representan los símbolos clave?',
      'Erzähle mir von den symbolischen Bedeutungen in meinem Traum. Was repräsentieren die wichtigsten Symbole?',
      'Parlami dei significati simbolici del mio sogno. Cosa rappresentano i simboli chiave?',
    ];

    for (const prompt of prompts) {
      const history: ChatMessage[] = [
        { id: 'm1', role: 'user', text: prompt },
        { id: 'm2', role: 'model', text: 'Answer' },
      ];
      expect(isCategoryExplored(history, 'symbols')).toBe(true);
      expect(isCategoryExplored(history, 'any')).toBe(true);
    }
  });
});
