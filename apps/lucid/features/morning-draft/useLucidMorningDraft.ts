import { useCallback, useEffect, useRef, useState } from 'react';

import {
  clearLucidMorningDraft,
  isEmptyLucidMorningDraft,
  loadLucidMorningDraft,
  saveLucidMorningDraft,
  type LucidMorningWords,
} from '@/apps/lucid/features/morning-draft/storage';
import { useAppState } from '@/shared/platform/useAppState';

const WRITE_DELAY_MS = 500;

/**
 * Keeps the morning words on the phone while they are typed. They survive a
 * mistaken close, the back button and an app killed in the background, and come
 * back the next time the screen opens. `discard` once they are saved elsewhere.
 * `restoredAt` dates the words brought back, which may be from an earlier
 * morning; it is null again once both fields are emptied.
 */
export function useLucidMorningDraft(params: {
  userScope: string;
  /** False when the screen opens on something else, so a waiting draft stays untouched. */
  enabled: boolean;
  draft: LucidMorningWords;
  onRestore: (draft: LucidMorningWords) => void;
}): { restoredAt: number | null; discard: () => Promise<void> } {
  const { userScope, enabled, draft, onRestore } = params;
  const { recallText, notes } = draft;
  const latestRef = useRef(draft);
  const onRestoreRef = useRef(onRestore);
  const writtenRef = useRef<LucidMorningWords>({ recallText: '', notes: '' });
  const startedAtRef = useRef<number | null>(null);
  const phaseRef = useRef<'loading' | 'ready' | 'closed'>('closed');
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  if (restoredAt !== null && isEmptyLucidMorningDraft(draft)) setRestoredAt(null);

  useEffect(() => {
    latestRef.current = { recallText, notes };
    if (isEmptyLucidMorningDraft(latestRef.current)) startedAtRef.current = null;
    else if (startedAtRef.current === null) startedAtRef.current = Date.now();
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
    void saveLucidMorningDraft(userScope, { ...next, writtenAt: startedAtRef.current ?? Date.now() }).catch(() => {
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
        const words = { recallText: stored.recallText, notes: stored.notes };
        writtenRef.current = words;
        startedAtRef.current = stored.writtenAt;
        setRestoredAt(stored.writtenAt);
        onRestoreRef.current(words);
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

  return { restoredAt, discard };
}
