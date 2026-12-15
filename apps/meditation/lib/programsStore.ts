import { INITIAL_PROGRAMS, readPrograms, type Programs } from '@/lib/programs';
import { readJsonStrict, StorageKey, writeJsonStrict } from '@/services/storageService';

type Snapshot = {
  status: 'idle' | 'loading' | 'ready' | 'saving' | 'error';
  data: Programs;
};

/** Home and the open program share one writer. Publish progress only once saved. */
export function createProgramsStore() {
  const initial: Snapshot = { status: 'idle', data: INITIAL_PROGRAMS };
  let snapshot = initial;
  const listeners = new Set<() => void>();
  const publish = (next: Snapshot) => {
    snapshot = next;
    listeners.forEach(listener => listener());
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: () => snapshot,
    reset: () => publish({ status: 'ready', data: INITIAL_PROGRAMS }),
    async load() {
      if (snapshot.status !== 'idle' && snapshot.status !== 'error') return;
      const loading: Snapshot = { ...snapshot, status: 'loading' };
      publish(loading);
      try {
        const data = readPrograms(await readJsonStrict(StorageKey.programs));
        // A settings reset can finish while an old read is still in flight.
        if (snapshot === loading) publish({ status: 'ready', data });
      } catch {
        if (snapshot === loading) publish({ ...loading, status: 'error' });
      }
    },
    async update(change: (data: Programs) => Programs) {
      if (snapshot.status !== 'ready') return;
      const data = change(snapshot.data);
      if (data === snapshot.data) return;
      const saving: Snapshot = { ...snapshot, status: 'saving' };
      publish(saving);
      try {
        await writeJsonStrict(StorageKey.programs, data);
        if (snapshot === saving) publish({ status: 'ready', data });
      } catch {
        if (snapshot === saving) publish({ ...saving, status: 'error' });
      }
    },
  };
}
