import { useCallback, useEffect, useRef } from 'react';
import { isSupabaseConfigured, supabase } from '@/shared/network/supabase';

export type DreamJobUpdate = {
  dreamId: number;
  requestId: string;
  jobType: 'analyze_dream' | 'generate_image';
};

type Listener = (update: DreamJobUpdate) => void;

export function useDreamJobUpdates(userId: string | undefined, watching: boolean) {
  const listeners = useRef(new Set<Listener>());
  const connected = useRef(false);
  const closed = useRef(Promise.resolve());
  const subscribe = useCallback((listener: Listener) => {
    listeners.current.add(listener);
    return () => { listeners.current.delete(listener); };
  }, []);
  const hasLiveUpdates = useCallback(() => connected.current, []);

  useEffect(() => {
    if (!userId || !watching || !isSupabaseConfigured) return;
    let active = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    void closed.current.then(() => {
      if (!active) return;
      channel = supabase.channel('dream-jobs:' + userId, { config: { private: true } });
      channel.on('broadcast', { event: 'job_finished' }, ({ payload }) => {
        if (!active || !Number.isSafeInteger(payload?.dreamId) || typeof payload?.requestId !== 'string'
          || (payload?.jobType !== 'analyze_dream' && payload?.jobType !== 'generate_image')) return;
        listeners.current.forEach((listener) => listener(payload as DreamJobUpdate));
      }).subscribe((status) => {
        if (active) connected.current = status === 'SUBSCRIBED';
      });
    }).catch(() => { if (active) connected.current = false; });
    return () => {
      active = false;
      connected.current = false;
      if (channel) {
        closed.current = supabase.removeChannel(channel).then(() => undefined, () => undefined);
      }
    };
  }, [userId, watching]);

  return { subscribe, hasLiveUpdates };
}
