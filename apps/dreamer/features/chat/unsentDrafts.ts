import type { Topic, UnsentDraft } from './useChatCategoryPrompt';

// Keep edited questions and their topics together, scoped to this session, account and dream.
const unsentDrafts = new Map<string, UnsentDraft>();

export function getUnsentDraft(key: string): UnsentDraft | undefined {
  return unsentDrafts.get(key);
}

export function setUnsentDraft(key: string, text: string, category?: Topic): void {
  if (text) {
    unsentDrafts.set(key, { text, category });
  } else {
    unsentDrafts.delete(key);
  }
}

/** Signing out or switching accounts leaves no typed text behind in memory. */
export function clearUnsentDrafts(): void {
  unsentDrafts.clear();
}
