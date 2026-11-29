import { useCallback, useState, useSyncExternalStore } from 'react';
import { useDreamsActions, useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { hasAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { trackProductAnalyticsCohort } from '@/shared/analytics/analytics';
import { dreamSaveCohort } from '@/apps/dreamer/core/lib/dreamSaveMilestone';
import { captureHasAnswer } from '@/apps/dreamer/features/capture/draft/editableDraft';
import { AiConsentWithdrawnError } from '@/shared/network/errors';
import { getInitialDreamCategorizationKey, trackInitialDreamCategorization } from '@/apps/dreamer/features/capture/initialDreamCategorization';
import { markPerformance, performanceTraceId } from '@/shared/platform/performanceTrace';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { recordBadgeEvent } from '@/apps/dreamer/features/badges/ledgerStore';
import { createCaptureSave, type CaptureToSave } from '@/apps/dreamer/features/capture/save';
import { categorizeDream } from '@/apps/dreamer/features/analysis/ai';

type SaveOptions = {
  prepare: () => Promise<CaptureToSave>;
  buildDream: (transcript: string) => DreamAnalysis;
  clearDraft: () => void;
  language: string;
  onCategorizationError: (error: unknown) => void;
};

/** React binding and post-commit enrichment; the screen owns presentation/navigation. */
export function useCaptureSave() {
  const { dreams } = useDreamsData();
  const { addDream, applyDreamCategorization } = useDreamsActions();
  const [operation] = useState(createCaptureSave);
  const state = useSyncExternalStore(operation.subscribe, operation.getSnapshot, operation.getSnapshot);

  const save = useCallback(async ({ prepare, buildDream, clearDraft, language, onCategorizationError }: SaveOptions) => {
    let isNewDream = false;
    let trace: number | undefined;
    const saved = await operation.save({
      prepare,
      buildDream,
      persist: async dream => {
        isNewDream = !dreams.some(existing => existing.id === dream.id);
        trace = performanceTraceId(`capture:${dream.clientRequestId ?? dream.id}`);
        markPerformance('journal.save_requested', { trace });
        const result = await addDream(dream);
        markPerformance('journal.save_acknowledged', { trace });
        return result;
      },
    });
    if (!saved) return null;

    // Only the durable journal acknowledgement may clear the recoverable draft.
    clearDraft();
    if (isNewDream) {
      void trackProductAnalyticsCohort(dreamSaveCohort, dreams.length === 0);
      recordBadgeEvent({ type: 'dream_saved', dream: saved.dream, voiced: saved.capture.voiced,
        answered: captureHasAnswer(saved.capture.originalTranscript ?? saved.capture.transcript) });
    }
    // Navigation never waits for consent, categorization or its network failures.
    void trackInitialDreamCategorization(getInitialDreamCategorizationKey(saved.dream), async () => {
      if (!(await hasAiConsent())) return;
      const categorization = await categorizeDream(saved.capture.transcript, language);
      await applyDreamCategorization(saved.dream.id, categorization);
    }).catch((error: unknown) => {
      if (!(error instanceof AiConsentWithdrawnError)) onCategorizationError(error);
    });
    return { ...saved, isNewDream, trace };
  }, [addDream, applyDreamCategorization, dreams, operation]);

  return { state, save, reset: operation.reset };
}
