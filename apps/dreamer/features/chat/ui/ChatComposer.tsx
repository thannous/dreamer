import { Composer } from '@/apps/dreamer/features/chat/ui/Composer';
import { computeNextInputAfterSend } from '@/apps/dreamer/features/chat/composerUtils';
import { getUnsentDraft, setUnsentDraft } from '@/apps/dreamer/features/chat/unsentDrafts';
import { TID } from '@/shared/platform/testIDs';
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';

export type ChatComposerHandle = {
  clearSentText: (sentText: string) => void;
  restoreUnsentText: (text: string) => void;
};

type ChatComposerProps = {
  /** The account and dream the unsent text belongs to; it comes back when the conversation reopens. */
  draftKey?: string;
  onSendText: (text: string) => void;
  placeholder: string;
  isLoading: boolean;
  isDisabled: boolean;
  transcriptionLocale: string;
  footer: React.ReactNode;
  header: React.ReactNode;
};

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(function ChatComposer(
  { draftKey, onSendText, placeholder, isLoading, isDisabled, transcriptionLocale, footer, header },
  ref
) {
  const [draft, setDraft] = useState(() => (draftKey ? getUnsentDraft(draftKey) : ''));
  const storedKeyRef = useRef(draftKey);

  useEffect(() => {
    // A dream that gets its server id while open takes its draft to the new key.
    if (storedKeyRef.current && storedKeyRef.current !== draftKey) {
      setUnsentDraft(storedKeyRef.current, '');
    }
    storedKeyRef.current = draftKey;
    if (draftKey) setUnsentDraft(draftKey, draft);
  }, [draft, draftKey]);

  useImperativeHandle(ref, () => ({
    restoreUnsentText: (text) => setDraft((current) => current || text),
    clearSentText: (sentText) => {
      setDraft((current) => computeNextInputAfterSend(current, sentText));
    },
  }), []);

  return (
    <Composer.Root
      value={draft}
      onChangeText={setDraft}
      onSend={(text) => onSendText(text?.trim() || draft.trim())}
      placeholder={placeholder}
      isLoading={isLoading}
      isDisabled={isDisabled}
      transcriptionLocale={transcriptionLocale}
      testID={TID.Chat.Input}
      micTestID={TID.Chat.Mic}
      sendTestID={TID.Chat.Send}
    >
      <Composer.Footer>{footer}</Composer.Footer>
      <Composer.Header>{header}</Composer.Header>
      <Composer.Body>
        <Composer.Input />
        <Composer.MicButton />
        <Composer.SendButton />
      </Composer.Body>
    </Composer.Root>
  );
});
