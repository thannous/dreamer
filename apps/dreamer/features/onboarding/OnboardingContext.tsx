import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useAuth } from '@/shared/auth/AuthContext';
import { toAccountScope } from '@/shared/auth/accountScope';
import {
  claimGuestOnboardingState,
  getDefaultOnboardingState,
  getOnboardingState,
  persistOnboardingState,
  reduceOnboardingState,
  type OnboardingEvent,
  type OnboardingPath,
  type OnboardingScope,
  type OnboardingState,
} from '@/apps/dreamer/features/onboarding/state';
import { markPerformance } from '@/shared/platform/performanceTrace';
import { createDoorQuestion } from './doorQuestion';

export type OnboardingContextValue = {
  state: OnboardingState;
  loading: boolean;
  persisting: boolean;
  error: Error | null;
  scope: OnboardingScope;
  doorQuestion: ReturnType<typeof createDoorQuestion>;
  transition: (event: OnboardingEvent) => Promise<OnboardingState>;
  continueForSession: (reason?: OnboardingPath | 'skip') => void;
  reload: () => Promise<OnboardingState>;
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

const toError = (value: unknown): Error =>
  value instanceof Error ? value : new Error('Unable to load onboarding state');

const isRedundantEvent = (state: OnboardingState, event: OnboardingEvent): boolean => {
  switch (event.type) {
    case 'START':
      return state.status === 'in_progress' && state.step !== null;
    case 'GO_TO_STEP':
      return state.status === 'in_progress' && state.step === event.step &&
        (event.step !== 'path' || state.selectedPath !== null);
    case 'SELECT_PATH':
      return state.status === 'in_progress' && state.step === 'path' &&
        state.selectedPath === event.path;
    case 'COMPLETE':
      return state.status === 'completed' &&
        state.selectedPath === (event.path ?? state.selectedPath ?? 'analyze');
    case 'SKIP':
      return state.status === 'skipped';
    case 'SET_PENDING_PHASE':
      return state.pendingRecordingIntent?.phase === event.phase &&
        (event.savedDreamId === undefined ||
          state.pendingRecordingIntent.savedDreamId === event.savedDreamId);
    case 'CLEAR_PENDING_INTENT':
      return state.pendingRecordingIntent === null;
  }
};

export function OnboardingProvider({ children }: React.PropsWithChildren) {
  const { user, loading: authLoading } = useAuth();
  const userId = user?.id;
  const scope = useMemo<OnboardingScope>(() => toAccountScope(userId), [userId]);
  const doorQuestion = useMemo(() => createDoorQuestion(scope), [scope]);
  const [state, setState] = useState<OnboardingState>(() => getDefaultOnboardingState());
  const [loadedScope, setLoadedScope] = useState<OnboardingScope | null>(null);
  const [loading, setLoading] = useState(true);
  const [persisting, setPersisting] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [loadInputs, setLoadInputs] = useState({ scope, authLoading });
  if (loadInputs.scope !== scope || loadInputs.authLoading !== authLoading) {
    setLoadInputs({ scope, authLoading });
    // Even A -> B (still loading) -> A starts a new read. A previous A snapshot
    // must not mark the new traversal ready before that read completes.
    setLoadedScope(null);
    setLoading(true);
  }
  const activeLoadRef = useRef(0);
  const stateRef = useRef(state);
  const persistedStateRef = useRef(state);
  const transitionVersionRef = useRef(0);
  const scopeRef = useRef(scope);
  const sessionOnlyRef = useRef(false);

  useEffect(() => {
    scopeRef.current = scope;
    transitionVersionRef.current += 1;
  }, [scope]);

  const loadScope = useCallback((): Promise<OnboardingState> => {
    const loadId = activeLoadRef.current + 1;
    activeLoadRef.current = loadId;
    const read = async () => {
      if (userId) {
        await claimGuestOnboardingState(userId);
      }
      return getOnboardingState(scope);
    };
    return read().then(next => {
      if (activeLoadRef.current === loadId) {
        stateRef.current = next;
        persistedStateRef.current = next;
        sessionOnlyRef.current = false;
        setState(next);
        setLoadedScope(scope);
        setLoading(false);
        setPersisting(false);
        setError(null);
      }
      return next;
    }).catch(cause => {
      const nextError = toError(cause);
      if (activeLoadRef.current === loadId) {
        const safeState = getDefaultOnboardingState();
        stateRef.current = safeState;
        persistedStateRef.current = safeState;
        sessionOnlyRef.current = false;
        setState(safeState);
        setLoadedScope(scope);
        setError(nextError);
        setLoading(false);
        setPersisting(false);
      }
      throw nextError;
    });
  }, [scope, userId]);

  const reload = useCallback(() => {
    setLoading(true);
    setPersisting(false);
    setError(null);
    return loadScope();
  }, [loadScope]);

  useEffect(() => {
    if (authLoading) return;

    let active = true;
    void loadScope().catch(() => {
      if (!active) return;
      // Error state is exposed to the onboarding screen. Startup remains on the
      // safe, incomplete default state rather than bypassing first run.
    });

    return () => {
      active = false;
      activeLoadRef.current += 1;
    };
  }, [authLoading, loadScope]);

  const transition = useCallback(
    async (event: OnboardingEvent): Promise<OnboardingState> => {
      setError(null);
      if (sessionOnlyRef.current && loadedScope === scope) {
        const next = reduceOnboardingState(stateRef.current, event);
        stateRef.current = next;
        setState(next);
        return next;
      }

      const previous = stateRef.current;
      if (isRedundantEvent(previous, event)) return previous;

      const transitionVersion = transitionVersionRef.current + 1;
      transitionVersionRef.current = transitionVersion;
      const next = reduceOnboardingState(previous, event);
      setPersisting(true);
      stateRef.current = next;
      setState(next);
      setLoadedScope(scope);
      markPerformance('onboarding.optimistic_state', { event: event.type });

      try {
        markPerformance('onboarding.persistence_started', { event: event.type });
        await persistOnboardingState(scope, next);
        markPerformance('onboarding.persistence_finished', { event: event.type });
        if (scopeRef.current === scope) {
          persistedStateRef.current = next;
          if (transitionVersionRef.current === transitionVersion) setError(null);
        }
        return next;
      } catch (cause) {
        markPerformance('onboarding.persistence_failed', { event: event.type });
        const nextError = toError(cause);
        if (
          scopeRef.current === scope &&
          transitionVersionRef.current === transitionVersion
        ) {
          const rollback = persistedStateRef.current;
          stateRef.current = rollback;
          setState(rollback);
          setError(nextError);
        }
        throw nextError;
      } finally {
        if (scopeRef.current === scope && transitionVersionRef.current === transitionVersion) {
          setPersisting(false);
        }
      }
    },
    [loadedScope, scope]
  );

  const continueForSession = useCallback((reason: OnboardingPath | 'skip' = 'skip') => {
    setError(null);
    const base = loadedScope === scope ? stateRef.current : getDefaultOnboardingState();
    const next = reason === 'skip'
      ? reduceOnboardingState(base, { type: 'SKIP' })
      : reduceOnboardingState(base, { type: 'COMPLETE', path: reason });
    sessionOnlyRef.current = true;
    setPersisting(false);
    stateRef.current = next;
    setState(next);
    setLoadedScope(scope);
  }, [loadedScope, scope]);

  const scopeReady = loadedScope === scope;
  const unloadedScopeState = useMemo(() => getDefaultOnboardingState(), []);

  const value = useMemo<OnboardingContextValue>(
    () => ({
      state: scopeReady ? state : unloadedScopeState,
      loading: authLoading || loading || !scopeReady,
      persisting: scopeReady && persisting,
      error: scopeReady ? error : null,
      scope,
      doorQuestion,
      transition,
      continueForSession,
      reload,
    }),
    [
      authLoading,
      continueForSession,
      doorQuestion,
      error,
      reload,
      loading,
      persisting,
      scope,
      scopeReady,
      state,
      transition,
      unloadedScopeState,
    ]
  );

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOptionalOnboarding(): OnboardingContextValue | null {
  return useContext(OnboardingContext);
}

export function useOnboarding(): OnboardingContextValue {
  const context = useOptionalOnboarding();
  if (!context) {
    throw new Error('useOnboarding must be used within OnboardingProvider');
  }
  return context;
}
