import { useState } from 'react';
import type { DreamChatCategory } from '@/apps/dreamer/core/types';
import { computeNextInputAfterSend } from './composerUtils';

export type Topic = Exclude<DreamChatCategory, 'general'>;
export type CategoryPrompt = { text: string; category: Topic };

export type UnsentDraft = { text: string; category?: Topic };
type Draft = UnsentDraft & { suggested?: boolean };

const isPersonalDraft = (draft: Draft) => !!draft.text && !draft.suggested;

/**
 * An angle is an editable local suggestion, never a request. An existing personal
 * draft wins on entry. Only actual writing survives closing the conversation.
 */
export function useChatCategoryPrompt(storedDraft?: UnsentDraft, initialPrompt?: CategoryPrompt) {
  const [draft, setDraft] = useState<Draft>(() =>
    storedDraft ?? (initialPrompt ? { ...initialPrompt, suggested: true } : { text: '' }));

  return {
    ...draft,
    hasPersonalDraft: isPersonalDraft(draft),
    changeText: (text: string) => setDraft(current => text.trim() ? { text, category: current.category } : { text }),
    // At dispatch the buttons may still reflect the previous render, including during dictation.
    prepareText: (text: string, category?: Topic) => setDraft(current =>
      isPersonalDraft(current) ? current : { text, category, suggested: true }),
    restoreUnsentText: (text: string) => setDraft(current => current.text ? current : { text }),
    clearSentText: (sentText: string) => setDraft(current =>
      computeNextInputAfterSend(current.text, sentText) ? current : { text: '' }),
  };
}
