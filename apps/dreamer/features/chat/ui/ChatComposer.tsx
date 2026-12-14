import { Composer } from '@/apps/dreamer/features/chat/ui/Composer';
import { useChatCategoryPrompt, type CategoryPrompt, type Topic } from '@/apps/dreamer/features/chat/useChatCategoryPrompt';
import { getUnsentDraft, setUnsentDraft } from '@/apps/dreamer/features/chat/unsentDrafts';
import { TID } from '@/shared/platform/testIDs';
import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

export type ChatComposerHandle = {
  clearSentText: (sentText: string) => void;
  restoreUnsentText: (text: string) => void;
  /** Fill an empty field or replace an untouched suggestion. Never overwrite personal writing. */
  prepareText: (text: string, category?: Topic) => void;
};

type ChatComposerProps = {
  /** The account and dream the unsent text belongs to; it comes back when the conversation reopens. */
  draftKey?: string;
  initialPrompt?: CategoryPrompt;
  onPersonalDraftChange?: (hasPersonalDraft: boolean) => void;
  onSendText: (text: string, category?: Topic) => void;
  placeholder: string;
  isLoading: boolean;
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
  { draftKey, initialPrompt, onPersonalDraftChange, onSendText, placeholder, isLoading, isDisabled, transcriptionLocale, footer, header, hideInput = false,
    contentMaxWidth },
  ref
) {
  const { text, category, hasPersonalDraft, changeText, prepareText, restoreUnsentText, clearSentText } =
    useChatCategoryPrompt(draftKey ? getUnsentDraft(draftKey) : undefined, initialPrompt);
  const storedKeyRef = useRef(draftKey);

  // Only the transition between writing and an available field affects the topic controls.
  useEffect(() => {
    onPersonalDraftChange?.(hasPersonalDraft);
  }, [hasPersonalDraft, onPersonalDraftChange]);

  useEffect(() => {
    // A dream that gets its server id while open takes its draft to the new key.
    if (storedKeyRef.current && storedKeyRef.current !== draftKey) {
      setUnsentDraft(storedKeyRef.current, '');
    }
    storedKeyRef.current = draftKey;
    if (draftKey) setUnsentDraft(draftKey, hasPersonalDraft ? text : '', category);
  }, [text, category, hasPersonalDraft, draftKey]);

  useImperativeHandle(ref, () => ({ restoreUnsentText, prepareText, clearSentText }),
    [restoreUnsentText, prepareText, clearSentText]);

  return (
    <Composer.Root
      value={text}
      onChangeText={changeText}
      onSend={(voiceText) => {
        const message = voiceText?.trim() || text.trim();
        if (category) onSendText(message, category);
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
      {/* With the field gone there is no reply to wait for: the card rests on the screen's foot. */}
      {hideInput ? null : <Composer.Header>{header}</Composer.Header>}
      {hideInput ? null : (
        <Composer.Body>
          <Composer.Input />
          <Composer.MicButton />
          <Composer.SendButton />
        </Composer.Body>
      )}
      <Composer.Footer last>{footer}</Composer.Footer>
    </Composer.Root>
  );
});
