import type { ChatMessage } from '@/apps/dreamer/core/types';
import type { ChatDraft, ChatSuggestion } from './suggestions';

// Unsent text by account and dream for this app session: leaving a conversation keeps what was typed.
const unsentDrafts = new Map<string, ChatDraft>();

export function getChatDraft(key: string): ChatDraft {
  return unsentDrafts.get(key) ?? { text: '' };
}

export function getUnsentDraft(key: string): ChatDraft | undefined {
  return unsentDrafts.get(key);
}

export function setUnsentDraft(key: string, text: string, suggestion?: ChatSuggestion, clientRequestId?: string): void {
  if (text) {
    unsentDrafts.set(key, { text, suggestion, clientRequestId });
  } else {
    unsentDrafts.delete(key);
  }
}

/** A server-committed turn can reach history after its screen was dismissed.
 * Only the exact request and its reply settle the draft, never matching prose. */
export function confirmedChatDraft(key: string, history: readonly ChatMessage[] | undefined): ChatDraft | undefined {
  const draft = unsentDrafts.get(key);
  if (!draft?.clientRequestId || !history) return;
  const at = history.findIndex(message => message.role === 'user' && message.id === draft.clientRequestId);
  const reply = at >= 0 ? history[at + 1] : undefined;
  if (reply?.role !== 'model' || reply.meta?.isError) return;
  return draft;
}

/** Signing out or switching accounts leaves no typed text behind in memory. */
export function clearUnsentDrafts(): void {
  unsentDrafts.clear();
}
