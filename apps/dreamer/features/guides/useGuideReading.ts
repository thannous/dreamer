import { useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '@/shared/auth/AuthContext';
import { toAccountScope } from '@/shared/auth/accountScope';
import type { GuideReadingScope } from '@/apps/dreamer/features/guides/reading';
import { syncGuideReading, useGuideReadingSnapshot } from '@/apps/dreamer/features/guides/readingStore';

/** Screens observe the permanent host's account scope; they do not own authentication. */
export function useGuideReading() {
  const { user, loading } = useAuth();
  const scope: GuideReadingScope = toAccountScope(user?.id);
  const state = useGuideReadingSnapshot();
  const ready = !loading && state.scope === scope && state.ready;
  useFocusEffect(useCallback(() => {
    if (!ready) return;
    void syncGuideReading(scope);
    return () => { void syncGuideReading(scope); };
  }, [ready, scope]));
  return { ...state, scope, ready, entries: ready ? state.entries : {} };
}
