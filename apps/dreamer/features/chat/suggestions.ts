import type { DreamChatCategory } from '@/apps/dreamer/core/types';

export const CHAT_TEXT_LIMIT = 500;
export type ChatAngle = Exclude<DreamChatCategory, 'general'>;
export type ChatSuggestion = {
  text: string;
  category?: ChatAngle;
  synthesis?: true;
  reply?: true;
};

export type ChatDraft = {
  text: string;
  suggestion?: ChatSuggestion;
  /** One admitted request stays attached until an edit or a confirmed reply. */
  clientRequestId?: string;
};

type Translate = (key: string, values?: Record<string, string>) => string;

/** Resolve a link against this dream. Never put a question or any part of a draft in a URL. */
export function chatSuggestion(
  category: string | undefined, mode: string | undefined, questions: readonly string[] | undefined, t: Translate,
): ChatSuggestion | undefined {
  if (mode === 'synthesis') return { text: t('dream_chat.prompt.synthesis_360'), synthesis: true };
  if (typeof mode === 'string' && mode.startsWith('reflection-')) {
    const index = mode.match(/^reflection-(0|[1-9]\d*)$/)?.[1];
    const question = index && questions?.[Number(index)]?.trim();
    if (!question) return;
    const text = t('common.quoted', { text: question }) + '\n';
    if (text.length >= CHAT_TEXT_LIMIT) return;
    return { text, reply: true };
  }
  if (category === 'symbols' || category === 'emotions' || category === 'growth') {
    return { category, text: t(`dream_chat.prompt.${category}`) };
  }
}

/** Keep the chosen angle through edits, and drop it when the writer clears the field. */
export function editDraft(current: ChatDraft, text: string): ChatDraft {
  if (current.clientRequestId && text.trim() === current.text.trim()) return { ...current, text };
  return text.trim() && current.suggestion ? { text, suggestion: current.suggestion } : { text };
}

/** A second tap can swap an untouched suggestion, never a single word the dreamer wrote. */
export function canReplaceDraft(current: ChatDraft): boolean {
  return !current.text || (!current.clientRequestId && current.text === current.suggestion?.text);
}

export function appendSuggestion(current: ChatDraft, suggestion: ChatSuggestion): ChatDraft | undefined {
  const text = suggestion.reply ? suggestion.text + current.text
    : current.text ? `${current.text}\n${suggestion.text}` : suggestion.text;
  return text.length <= CHAT_TEXT_LIMIT ? { text, suggestion } : undefined;
}
