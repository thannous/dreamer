import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { useDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { getDeviceFingerprint } from '@/shared/auth/deviceFingerprint';
import { generateUUID } from '@/apps/dreamer/core/dream/utils';
import { createDreamChatSend, type DreamChatSendRequest } from '@/apps/dreamer/features/chat/send';
import { startOrContinueChat } from '@/apps/dreamer/features/analysis/ai';
import { createDreamInSupabase } from '@/apps/dreamer/features/journal/remote/supabaseDreamService';

/** React lifetime and production ports; the transaction itself has no UI dependency. */
export function useDreamChatSend() {
  const { updateDream, applyServerDreamState } = useDreamsActions();
  const [operation] = useState(createDreamChatSend);
  // The screen shows only whether a turn is in flight, not each of its phases.
  const isSendingSnapshot = useCallback(() => operation.getSnapshot().status === 'sending', [operation]);
  const isSending = useSyncExternalStore(operation.subscribe, isSendingSnapshot, isSendingSnapshot);
  useEffect(() => () => operation.cancel(), [operation]);
  const send = useCallback((request: DreamChatSendRequest) => operation.send(request, {
    createId: generateUUID,
    now: Date.now,
    getFingerprint: getDeviceFingerprint,
    syncDream: createDreamInSupabase,
    updateDream,
    applyServerDream: applyServerDreamState,
    requestReply: startOrContinueChat,
  }), [applyServerDreamState, operation, updateDream]);
  return { isSending, send };
}
