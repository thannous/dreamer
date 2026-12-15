import type { ChatSuggestion } from './suggestions';

/** Only explicit composer input belongs in a draft, including when a send is retried. */
export function restoreUnsentChatText(
  composer: { restoreUnsentText: (text: string, suggestion?: ChatSuggestion) => void } | null,
  userText?: string,
  suggestion?: ChatSuggestion,
): void {
  if (userText === undefined) return;
  if (suggestion) composer?.restoreUnsentText(userText, suggestion);
  else composer?.restoreUnsentText(userText);
}
