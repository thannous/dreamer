import { useCallback, useEffect, useEffectEvent, useRef } from 'react';
import { AppState, Platform } from 'react-native';

import { hasRecordedNight, startOfDay } from '@/apps/dreamer/core/dream/streaks';
import { recordStoreReviewAnalysisRead, requestStoreReviewIfDue, STORE_REVIEW_RULES } from '@/apps/dreamer/core/lib/storeReview';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { useOnScreen } from '@/shared/ui/headerStretch';

const REREAD_MS = 8_000;

// Stop at the threshold. Neither dates nor journal content enter review storage.
function journalNights(dreams: readonly DreamAnalysis[]) {
  const nights = new Set<number>();
  for (const dream of dreams) {
    if (!hasRecordedNight(dream) || !Number.isFinite(dream.id)) continue;
    nights.add(startOfDay(dream.id).getTime());
    if (nights.size >= STORE_REVIEW_RULES.minJournalNights) break;
  }
  return nights.size;
}

/** A page turn remounts the page. Only leaving the journal detail ends a reading. */
export function useJournalReview(dreams: readonly DreamAnalysis[], rereading: boolean, leavingWithoutDream: boolean) {
  const focused = useOnScreen();
  const readAnalysis = useRef(false);
  const readJournal = useRef(false);
  useEffect(() => {
    if (Platform.OS !== 'android' || !focused || !rereading || leavingWithoutDream) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeReading = (state: string) => {
      clearTimeout(timer);
      if (state === 'active') timer = setTimeout(() => { readJournal.current = true; }, REREAD_MS);
    };
    timeReading(AppState.currentState ?? 'unknown');
    const subscription = AppState.addEventListener('change', timeReading);
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [focused, rereading, leavingWithoutDream]);

  const finish = useEffectEvent(() => {
    if (leavingWithoutDream) return;
    if (readJournal.current) {
      void requestStoreReviewIfDue({ kind: 'journal_read', nights: journalNights(dreams), readAnalysis: readAnalysis.current });
    } else if (readAnalysis.current) {
      void requestStoreReviewIfDue({ kind: 'analysis_read' });
    }
  });
  useEffect(() => () => finish(), []);

  return useCallback(() => {
    readAnalysis.current = true;
    void recordStoreReviewAnalysisRead();
  }, []);
}
