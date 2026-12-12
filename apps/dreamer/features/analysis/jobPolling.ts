import type { DreamJobUpdate } from './useDreamJobUpdates';

const ANALYSIS_JOB_POLL_DELAYS_MS = [1000, 2000, 4000, 8000, 12000, 15000] as const;

export const MAX_ANALYSIS_JOB_POLL_ATTEMPTS = 12;

export const getAnalysisJobPollDelay = (attempt: number): number => {
  const safeAttempt = Number.isFinite(attempt) ? Math.max(0, Math.floor(attempt)) : 0;
  return ANALYSIS_JOB_POLL_DELAYS_MS[
    Math.min(safeAttempt, ANALYSIS_JOB_POLL_DELAYS_MS.length - 1)
  ];
};

// With an open subscription, the poll is only a fallback for a missed update.
export const liveJobFallbackDelay = (delay: number, connected: boolean) => connected ? Math.max(8000, delay) : delay;

export async function waitForAnalysisResult<T extends { status: string }>({
  remoteId, requestId, subscribe, hasLiveUpdates, isCurrent, read,
}: {
  remoteId: number;
  requestId: string;
  subscribe: (listener: (update: DreamJobUpdate) => void) => () => void;
  hasLiveUpdates: () => boolean;
  isCurrent: () => boolean;
  read: () => Promise<T>;
}): Promise<T | null> {
  // Listen during the status request too. A completion can race an older
  // "running" response. Coalesce hints, and only trust the status API.
  let notified = false;
  let wake: (() => void) | undefined;
  const unsubscribe = subscribe(update => {
    if (update.jobType !== 'analyze_dream' || update.dreamId !== remoteId || update.requestId !== requestId) return;
    notified = true;
    wake?.();
  });
  try {
    for (let attempt = 0; attempt < MAX_ANALYSIS_JOB_POLL_ATTEMPTS; attempt++) {
      if (attempt > 0 && !notified && isCurrent()) {
        await new Promise<void>(resolve => {
          const delay = liveJobFallbackDelay(getAnalysisJobPollDelay(attempt - 1), hasLiveUpdates());
          const timer = setTimeout(resolve, delay);
          wake = () => { clearTimeout(timer); resolve(); };
        });
        wake = undefined;
      }
      if (!isCurrent()) return null;
      notified = false;
      const status = await read();
      if (status.status === 'succeeded' || status.status === 'failed') return status;
    }
    return null;
  } finally {
    unsubscribe();
  }
}
