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

type DatedWords = LucidMorningWords & { writtenAt: number | null };
type WordsChange = Partial<LucidMorningWords>;

const NOTHING: DatedWords = { recallText: '', notes: '', writtenAt: null };

/** The same words typed again on another morning are another dream. */
const sameDraft = (left: DatedWords, right: DatedWords) =>
  left.recallText === right.recallText && left.notes === right.notes && left.writtenAt === right.writtenAt;

/** The date follows the dream: one typed under an older note, or in a field emptied first, is a new one. */
function applyChange(current: DatedWords, change: WordsChange, now: number): DatedWords {
  const next = { ...current, ...change };
  if (isEmptyLucidMorningDraft(next)) return { ...next, writtenAt: null };
  const newDream = Boolean(next.recallText.trim()) && !current.recallText.trim();
  return { ...next, writtenAt: newDream ? now : (current.writtenAt ?? now) };
}

/**
 * Holds the morning words and keeps them on the phone while they are typed. They
 * survive a mistaken close, the back button and an app killed in the background,
 * and come back the next time the screen opens. `discard` once they are saved
 * elsewhere: it leaves a draft this screen never opened.
 *
 * `writtenAt` is when the dream was started, maybe on an earlier morning.
 * `restored` is true while the words are exactly the ones brought back.
 */
export function useLucidMorningDraft(params: {
  userScope: string;
  /** False when the screen opens on something else, so a waiting draft stays untouched. */
  enabled: boolean;
}) {
  const { userScope, enabled } = params;
  const [words, setWords] = useState<DatedWords>(NOTHING);
  const [broughtBack, setBroughtBack] = useState<DatedWords | null>(null);
  const latestRef = useRef(words);
  const writtenRef = useRef<DatedWords>(NOTHING);
  const phaseRef = useRef<'loading' | 'ready' | 'closed'>('closed');
  const openedScopeRef = useRef<string | null>(null);

  useEffect(() => {
    latestRef.current = words;
  }, [words]);

  const edit = useCallback((change: WordsChange | ((current: LucidMorningWords) => WordsChange)) => {
    const now = Date.now();
    setWords((current) => applyChange(current, typeof change === 'function' ? change(current) : change, now));
  }, []);

  const flush = useCallback(() => {
    const next = latestRef.current;
    const written = writtenRef.current;
    if (phaseRef.current === 'closed') return;
    // An empty field says nothing until the stored draft has been read.
    if (phaseRef.current === 'loading' && isEmptyLucidMorningDraft(next)) return;
    if (sameDraft(next, written)) return;
    writtenRef.current = next;
    void saveLucidMorningDraft(userScope, { ...next, writtenAt: next.writtenAt ?? Date.now() }).catch(() => {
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
        openedScopeRef.current = userScope;
        if (!stored || !isEmptyLucidMorningDraft(latestRef.current)) return;
        writtenRef.current = stored;
        setWords(stored);
        setBroughtBack(stored);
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
  }, [flush, words]);

  useAppState(undefined, flush);

  const discard = useCallback(async () => {
    phaseRef.current = 'closed';
    if (openedScopeRef.current !== userScope) return;
    await clearLucidMorningDraft(userScope).catch(() => undefined);
  }, [userScope]);

  return { ...words, restored: broughtBack !== null && sameDraft(broughtBack, words), edit, discard };
}
