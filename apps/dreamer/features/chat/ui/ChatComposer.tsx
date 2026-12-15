import { Composer } from '@/apps/dreamer/features/chat/ui/Composer';
import { computeNextInputAfterSend } from '@/apps/dreamer/features/chat/composerUtils';
import { getChatDraft, setUnsentDraft } from '@/apps/dreamer/features/chat/unsentDrafts';
import { appendSuggestion, canReplaceDraft, CHAT_TEXT_LIMIT, editDraft, type ChatDraft, type ChatSuggestion } from '../suggestions';
import { SuggestionNote } from './SuggestionNote';
import { TID } from '@/shared/platform/testIDs';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

const EMPTY_DRAFT: ChatDraft = { text: '' };

export type ChatComposerHandle = {
  markSubmitting: (text: string, clientRequestId: string) => void;
  clearSentText: (sentText: string, clientRequestId?: string) => void;
  restoreUnsentText: (text: string, suggestion?: ChatSuggestion) => void;
  prepare: (suggestion: ChatSuggestion) => void;
};

type ChatComposerProps = {
  /** The account and dream the unsent text belongs to; it comes back when the conversation reopens. */
  draftKey?: string;
  onPersonalDraftChange?: (active: boolean) => void;
  onSendText: (text: string, suggestion?: ChatSuggestion, clientRequestId?: string) => void;
  /** While this card owns the retry, leave the input free for another question. */
  retryRequestId?: string;
  placeholder: string;
  isLoading: boolean;
  /** The request has started. Keep the text in the session until a reply or retry owns it. */
  submitting?: boolean;
  isDisabled: boolean;
  transcriptionLocale: string;
  footer: React.ReactNode;
  header: React.ReactNode;
  /** The offered exchanges are used up: the card in the footer takes the field's place. */
  hideInput?: boolean;
  /** On a wide window, the width of the conversation's reading column. */
  contentMaxWidth?: number;
};

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(function ChatComposer(
  { draftKey, onPersonalDraftChange, onSendText, retryRequestId, placeholder, isLoading, submitting, isDisabled, transcriptionLocale, footer, header, hideInput = false,
    contentMaxWidth },
  ref
) {
  const [stored, setDraft] = useState<ChatDraft>(() => (draftKey ? getChatDraft(draftKey) : EMPTY_DRAFT));
  const draft = retryRequestId && stored.clientRequestId === retryRequestId ? EMPTY_DRAFT : stored;
  const [pending, setPending] = useState<ChatSuggestion>();
  const [recording, setRecording] = useState(false);
  const hasPersonalDraft = !canReplaceDraft(draft);
  useEffect(() => {
    onPersonalDraftChange?.(hasPersonalDraft);
  }, [hasPersonalDraft, onPersonalDraftChange]);
  const storedKeyRef = useRef(draftKey);

  useEffect(() => {
    // A dream that gets its server id while open takes its draft to the new key.
    if (storedKeyRef.current && storedKeyRef.current !== draftKey) {
      setUnsentDraft(storedKeyRef.current, '');
    }
    storedKeyRef.current = draftKey;
    if (draftKey) setUnsentDraft(draftKey, canReplaceDraft(stored) ? '' : stored.text, stored.suggestion, stored.clientRequestId);
  }, [stored, draftKey]);

  useImperativeHandle(ref, () => ({
    restoreUnsentText: (text, suggestion) => setDraft((current) => current.text ? current : { text, suggestion }),
    prepare: (suggestion) => {
      if (isLoading || isDisabled || hideInput || !suggestion.text.trim()) return;
      if (recording || !canReplaceDraft(draft) || suggestion.text.length > CHAT_TEXT_LIMIT) {
        setPending(suggestion);
        return;
      }
      setPending(undefined);
      setDraft({ text: suggestion.text, suggestion });
    },
    markSubmitting: (text, clientRequestId) => {
      if (stored.text.trim() !== text || stored.clientRequestId === clientRequestId) return;
      // Navigation may unmount us before the next effect. Save the id before
      // the network request, alongside the exact draft it belongs to.
      if (draftKey) setUnsentDraft(draftKey, canReplaceDraft(stored) ? '' : stored.text, stored.suggestion, clientRequestId);
      setDraft({ ...stored, clientRequestId });
    },
    clearSentText: (sentText, clientRequestId) => {
      if (clientRequestId && draftKey) {
        if (getChatDraft(draftKey).clientRequestId !== clientRequestId) return;
        setUnsentDraft(draftKey, '');
      }
      setPending(undefined);
      setDraft((current) => (clientRequestId && current.clientRequestId !== clientRequestId)
        || computeNextInputAfterSend(current.text, sentText) ? current : { text: '' });
    },
  }), [draft, draftKey, hideInput, isDisabled, isLoading, recording, stored]);

  const combined = pending && appendSuggestion(draft, pending);
  const suggestion = pending ?? (canReplaceDraft(draft) ? draft.suggestion : undefined);
  const quote = draft.suggestion?.reply ? draft.suggestion.text.trim() : undefined;

  return (
    <Composer.Root
      value={submitting ? '' : draft.text}
      onChangeText={(text) => setDraft(editDraft(draft, text))}
      onRecordingChange={setRecording}
      sendDisabled={quote === draft.text.trim()}
      onSend={(text) => {
        const message = (text ?? draft.text).trim();
        if (isLoading || isDisabled || hideInput || !message || message.length > CHAT_TEXT_LIMIT || message === quote) return;
        if (draft.clientRequestId && message === draft.text.trim()) onSendText(message, draft.suggestion, draft.clientRequestId);
        else if (draft.suggestion) onSendText(message, draft.suggestion);
        else onSendText(message);
      }}
      placeholder={placeholder}
      isLoading={isLoading}
      isDisabled={isDisabled}
      transcriptionLocale={transcriptionLocale}
      testID={TID.Chat.Input}
      micTestID={TID.Chat.Mic}
      sendTestID={TID.Chat.Send}
      contentMaxWidth={contentMaxWidth}
    >
      <Composer.Footer last={hideInput}>{footer}</Composer.Footer>
      {/* With the field gone there is no reply to wait for: the card rests on the screen's foot. */}
      {hideInput ? null : (
        <Composer.Header>
          {header}
          {suggestion && !recording && !isLoading ? (
            <SuggestionNote suggestion={suggestion} conflict={!!pending} canAppend={!!combined}
              onAppend={() => {
                if (combined) setDraft(combined);
                setPending(undefined);
              }}
              onDismiss={() => {
                if (!pending) setDraft({ text: '' });
                setPending(undefined);
              }} />
          ) : null}
        </Composer.Header>
      )}
      {hideInput ? null : (
        <Composer.Body>
          <Composer.Input />
          <Composer.MicButton />
          <Composer.SendButton />
        </Composer.Body>
      )}
    </Composer.Root>
  );
});
