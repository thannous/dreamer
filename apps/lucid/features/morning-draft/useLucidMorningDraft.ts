import { useCallback, useEffect, useRef } from 'react';

import {
  clearLucidMorningDraft,
  isEmptyLucidMorningDraft,
  loadLucidMorningDraft,
  saveLucidMorningDraft,
  type LucidMorningDraft,
} from '@/apps/lucid/features/morning-draft/storage';
import { useAppState } from '@/shared/platform/useAppState';

const WRITE_DELAY_MS = 500;

/**
 * Keeps the morning words on the phone while they are typed. They survive a
 * mistaken close, the back button and an app killed in the background, and come
 * back the next time the screen opens. `discard` once they are saved elsewhere.
 */
export function useLucidMorningDraft(params: {
  userScope: string;
  /** False when the screen opens on something else, so a waiting draft stays untouched. */
  enabled: boolean;
  draft: LucidMorningDraft;
  onRestore: (draft: LucidMorningDraft) => void;
}): { discard: () => Promise<void> } {
  const { userScope, enabled, draft, onRestore } = params;
  const { recallText, notes } = draft;
  const latestRef = useRef(draft);
  const onRestoreRef = useRef(onRestore);
  const writtenRef = useRef<LucidMorningDraft>({ recallText: '', notes: '' });
  const phaseRef = useRef<'loading' | 'ready' | 'closed'>('closed');

  useEffect(() => {
    latestRef.current = { recallText, notes };
    onRestoreRef.current = onRestore;
  }, [notes, onRestore, recallText]);

  const flush = useCallback(() => {
    const next = latestRef.current;
    const written = writtenRef.current;
    if (phaseRef.current === 'closed') return;
    // An empty field says nothing until the stored draft has been read.
    if (phaseRef.current === 'loading' && isEmptyLucidMorningDraft(next)) return;
    if (next.recallText === written.recallText && next.notes === written.notes) return;
    writtenRef.current = next;
    void saveLucidMorningDraft(userScope, next).catch(() => {
      // Try again on the next change or when the app leaves the foreground.
      if (writtenRef.current === next) writtenRef.current = written;
    });
  }, [userScope]);

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    phaseRef.current = 'loading';
    void loadLucidMorningDraft(userScope)
      .catch(() => null)
      .then((stored) => {
        if (!active || phaseRef.current !== 'loading') return;
        phaseRef.current = 'ready';
        if (!stored || !isEmptyLucidMorningDraft(latestRef.current)) return;
        writtenRef.current = stored;
        onRestoreRef.current(stored);
      });
    return () => {
      active = false;
      // Covers the close button, the swipe down and the Android back button.
      flush();
      phaseRef.current = 'closed';
    };
  }, [enabled, flush, userScope]);

  useEffect(() => {
    const timer = setTimeout(flush, WRITE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [flush, notes, recallText]);

  useAppState(undefined, flush);

  const discard = useCallback(async () => {
    phaseRef.current = 'closed';
    await clearLucidMorningDraft(userScope).catch(() => undefined);
  }, [userScope]);

  return { discard };
}
