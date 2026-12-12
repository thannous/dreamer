import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { createSerialLock } from '@/shared/platform/serialLock';
import type { RecordingDraftScope } from '@/apps/dreamer/core/types';
import { getRecordingDraft, saveTranscript } from '@/apps/dreamer/features/capture/draftStorage';

export const RECORDING_DRAFT_AUTOSAVE_DELAY_MS = 300;

// Keep replacement hydration behind every pending write, including the real
// storage service's backoff and this hook's retry after the old screen unmounts.
const queueDraftStorage = createSerialLock();

export type UseRecordingDraftPersistenceOptions = {
  transcript: string;
  onRestore: (savedTranscript: string) => void;
  /** Owner of the draft; `null` while the signed-in account is still unknown. */
  scope: RecordingDraftScope | null;
};

export type UseRecordingDraftPersistenceResult = {
  isHydrated: boolean;
  hydrationStatus: 'loading' | 'ready' | 'error';
  retryHydration: () => void;
  noteInput: (value: string) => boolean;
  flushPending: () => void;
  clearAfterSuccessfulSave: () => void;
  persistBeforeExit: (value: string) => Promise<boolean>;
  lastPersistedValue: string | null;
};

/**
 * Durable recording-draft persistence.
 *
 * Hydration must finish before any write so the initial empty editor cannot
 * erase a stored draft. `noteInput` refuses input until the restore callback
 * has run, then accepts edits and schedules autosave. A stored draft is always
 * restored; early calls must not mark the editor as user-edited.
 * Writes are serialized on a generation-tagged queue so a stale autosave
 * cannot finish after a successful journal save and resurrect text.
 * A pending debounce is flushed immediately on AppState background/inactive
 * and on unmount so a kill during the 300ms window cannot drop the draft.
 * Failed writes stay dirty: retry once automatically, then on a lifecycle flush.
 * The draft belongs to one account: hydration waits for a known scope, and every
 * write, including the unmount flush, goes to the scope that was hydrated. A later
 * scope is ignored, so the owner remounts this hook when the account changes.
 */
export function useRecordingDraftPersistence({
  transcript,
  onRestore,
  scope,
}: UseRecordingDraftPersistenceOptions): UseRecordingDraftPersistenceResult {
  const [hydrationStatus, setHydrationStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const hydrated = hydrationStatus === 'ready';
  const hydratedRef = useRef(false);
  const mountedRef = useRef(false);
  const hydrationAttemptRef = useRef<symbol | null>(null);
  const userEditedRef = useRef(false);
  const awaitingRestoredValueRef = useRef<string | null>(null);
  const latestValueRef = useRef(transcript);
  const persistedRef = useRef<{ value: string; generation: number } | null>(null);
  const pendingWriteRef = useRef<{
    value: string;
    generation: number;
    retryRequested: boolean;
  } | null>(null);
  const automaticRetryRef = useRef<{ value: string; generation: number } | null>(null);
  const [lastPersistedValue, setLastPersistedValue] = useState<string | null>(null);
  const generationRef = useRef(0);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onRestoreRef = useRef(onRestore);
  const draftScopeRef = useRef(scope);

  const enqueueWrite = useCallback((value: string, generation: number, reason?: 'flush' | 'clear') => {
    const draftScope = draftScopeRef.current;
    if (!draftScope) return;
    const pending = pendingWriteRef.current;
    if (pending?.value === value && pending.generation === generation) {
      // Remember a flush even when storage has not reported its failure yet.
      pending.retryRequested ||= reason === 'flush';
      return;
    }
    if (!pending && persistedRef.current?.value === value && persistedRef.current.generation === generation) {
      return;
    }
    const write = { value, generation, retryRequested: false };
    pendingWriteRef.current = write;
    const run = async () => {
      let retrying = false;
      try {
        while (
          generation === generationRef.current &&
          // A journal-success clear remains a barrier before the next draft.
          (reason === 'clear' || (value === latestValueRef.current && pendingWriteRef.current === write))
        ) {
          if (retrying) automaticRetryRef.current = { value, generation };
          try {
            await saveTranscript(value, draftScope);
            if (generation === generationRef.current) {
              persistedRef.current = { value, generation };
              if (mountedRef.current) setLastPersistedValue(value);
            }
            return;
          } catch {
            // A failed attempt is never persisted. Only one automatic retry is
            // allowed for this value/generation; later flushes can request one more.
            const retried = automaticRetryRef.current;
            if (retried?.value === value && retried.generation === generation && !write.retryRequested) {
              return;
            }
            retrying = true;
            write.retryRequested = false;
          }
        }
      } finally {
        if (pendingWriteRef.current === write) pendingWriteRef.current = null;
      }
    };
    void queueDraftStorage(run);
  }, []);

  const scheduleAutosave = useCallback(() => {
    if (!hydratedRef.current) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      if (!hydratedRef.current) {
        return;
      }
      enqueueWrite(latestValueRef.current, generationRef.current);
    }, RECORDING_DRAFT_AUTOSAVE_DELAY_MS);
  }, [enqueueWrite]);

  const flushPending = useCallback(() => {
    if (!hydratedRef.current) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    enqueueWrite(latestValueRef.current, generationRef.current, 'flush');
  }, [enqueueWrite]);

  const noteInput = useCallback((value: string) => {
    if (!mountedRef.current || !hydratedRef.current) {
      return false;
    }
    userEditedRef.current = true;
    awaitingRestoredValueRef.current = null;
    latestValueRef.current = value;
    scheduleAutosave();
    return true;
  }, [scheduleAutosave]);

  const persistBeforeExit = useCallback(async (value: string): Promise<boolean> => {
    if (!mountedRef.current || !hydratedRef.current) return false;
    const previous = latestValueRef.current;
    // Invalidate queued older autosaves; an in-flight write finishes before this one.
    const generation = ++generationRef.current;
    if (!noteInput(value)) return false;
    flushPending();
    // The same queue includes storage backoff and the existing automatic retry.
    const saved = await queueDraftStorage(async () =>
      persistedRef.current?.generation === generation && persistedRef.current.value === value
      && generationRef.current === generation && latestValueRef.current === value
    );
    if (!saved && generationRef.current === generation && latestValueRef.current === value) {
      // A failed discard must not make a later lifecycle flush erase the visible draft.
      noteInput(previous);
    }
    return Boolean(saved && mountedRef.current);
  }, [flushPending, noteInput]);

  const clearAfterSuccessfulSave = useCallback(() => {
    if (!mountedRef.current || !hydratedRef.current) {
      return;
    }
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    generationRef.current += 1;
    const generation = generationRef.current;
    latestValueRef.current = '';
    enqueueWrite('', generation, 'clear');
  }, [enqueueWrite]);

  useEffect(() => {
    onRestoreRef.current = onRestore;
  }, [onRestore]);

  const retryHydration = useCallback(() => {
    const draftScope = draftScopeRef.current;
    if (!draftScope || !mountedRef.current || hydratedRef.current || hydrationAttemptRef.current !== null) return;
    const attempt = Symbol('draft hydration');
    hydrationAttemptRef.current = attempt;
    setHydrationStatus('loading');
    void (async () => {
      try {
        const result = await queueDraftStorage(async () => {
          if (!mountedRef.current || hydrationAttemptRef.current !== attempt) return null;
          return getRecordingDraft(draftScope);
        });
        if (!result || !mountedRef.current || hydrationAttemptRef.current !== attempt) return;
        if (result.status === 'error') {
          setHydrationStatus('error');
          return;
        }
        const saved = result.status === 'loaded' ? result.value : '';
        awaitingRestoredValueRef.current = saved;
        latestValueRef.current = saved;
        persistedRef.current = { value: saved, generation: generationRef.current };
        if (saved) onRestoreRef.current(saved);
        setLastPersistedValue(saved);
        hydratedRef.current = true;
        setHydrationStatus('ready');
      } catch {
        if (mountedRef.current && hydrationAttemptRef.current === attempt) {
          setHydrationStatus('error');
        }
      } finally {
        if (hydrationAttemptRef.current === attempt) hydrationAttemptRef.current = null;
      }
    })();
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    retryHydration();
    return () => {
      mountedRef.current = false;
      hydrationAttemptRef.current = null;
    };
  }, [retryHydration]);

  useEffect(() => {
    // Bind the first known account; until then the draft stays unread and locked.
    if (!scope || draftScopeRef.current) return;
    draftScopeRef.current = scope;
    retryHydration();
  }, [retryHydration, scope]);

  useEffect(() => {
    if (!hydrated) {
      return;
    }
    // Props can still contain a voice/input update that arrived while reads
    // were blocked. Wait for onRestore to reach the parent before observing
    // prop-driven changes; a new accepted noteInput explicitly ends this wait.
    if (awaitingRestoredValueRef.current !== null && !userEditedRef.current) {
      if (transcript !== awaitingRestoredValueRef.current) return;
      awaitingRestoredValueRef.current = null;
    }
    if (transcript === latestValueRef.current) {
      return;
    }
    // Parent has not applied onRestore yet: keep the stored draft.
    if (!userEditedRef.current && transcript === '' && persistedRef.current?.value) {
      return;
    }
    latestValueRef.current = transcript;
    scheduleAutosave();
  }, [hydrated, scheduleAutosave, transcript]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'background' || nextAppState === 'inactive') {
        flushPending();
      }
    });

    return () => {
      subscription.remove();
      flushPending();
    };
  }, [flushPending]);

  return {
    isHydrated: hydrated,
    hydrationStatus,
    retryHydration,
    noteInput,
    flushPending,
    clearAfterSuccessfulSave,
    persistBeforeExit,
    lastPersistedValue,
  };
}
