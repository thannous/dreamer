import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { hasAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { captureHasAnswer } from '@/apps/dreamer/features/capture/draft/editableDraft';
import { formatCaptureNarrative } from '@/apps/dreamer/features/capture/conversation/api';
import { createCaptureReviewPreparation } from '@/apps/dreamer/features/capture/reviewPreparation';

/** The screen remounts for another account, so a preparation ends with its screen. */
export function useCaptureReviewPreparation(language: string) {
  const [operation] = useState(createCaptureReviewPreparation);
  const state = useSyncExternalStore(operation.subscribe, operation.getSnapshot, operation.getSnapshot);
  useEffect(() => operation.cancel, [operation]);

  const prepare = useCallback((readSource: () => Promise<string>) => operation.prepare({
    readSource,
    weave: async (source, signal) => {
      if (!captureHasAnswer(source) || !(await hasAiConsent()) || signal.aborted) return null;
      return formatCaptureNarrative(source, language, signal);
    },
  }), [language, operation]);

  return { state, prepare, cancel: operation.cancel, getSnapshot: operation.getSnapshot };
}
