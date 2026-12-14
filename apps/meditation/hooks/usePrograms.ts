import { useEffect, useState, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

import type { ProgramId } from '@/content/programs';
import { useLibraryMetadata } from '@/context/LibraryContext';
import { creditPrograms, selectProgram } from '@/lib/programs';
import { createProgramsStore } from '@/lib/programsStore';
import { toLocalDay } from '@/lib/streak';
import { onLocalDataCleared } from '@/services/storageService';

const store = createProgramsStore();
onLocalDataCleared(store.reset);

export function usePrograms() {
  const { loaded, practiceLog, persistenceError, retryPersistence } = useLibraryMetadata();
  const { data, status } = useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
  useEffect(() => { void store.load(); }, []);
  const ready = loaded && !persistenceError && status === 'ready';
  useEffect(() => {
    // Includes completions saved when neither screen was mounted. A log update
    // during a save is picked up as soon as the writer is available again.
    if (ready) void store.update(current => creditPrograms(current, practiceLog));
  }, [ready, practiceLog]);

  return {
    data,
    ready,
    loading: !loaded || status === 'idle' || status === 'loading',
    error: !!persistenceError || status === 'error',
    retry: () => persistenceError ? retryPersistence() : store.load(),
    select: (next: ProgramId | null) => {
      if (ready) void store.update(current =>
        selectProgram(current, next, practiceLog, toLocalDay(new Date())));
    },
  };
}

/** Refresh at the next local midnight, including DST and backgrounding. */
export function useProgramsToday() {
  const [day, setDay] = useState(() => toLocalDay(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const refresh = () => {
      clearTimeout(timer);
      const now = new Date();
      setDay(toLocalDay(now));
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
      timer = setTimeout(refresh, midnight.getTime() - now.getTime() + 50);
    };
    refresh();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') refresh();
    });
    return () => {
      clearTimeout(timer);
      listener.remove();
    };
  }, []);
  return day;
}
