import { NoteDraftsContext, type NoteDraft } from './NoteDraftsContext';
import type { DreamTarget } from '@/apps/dreamer/core/dream/identity';
import type { DreamChange } from '@/apps/dreamer/core/dream/utils';
import { AnalysisActivityProvider } from '@/apps/dreamer/core/AnalysisActivityContext';
import { HostDataReloadContext } from '@/shared/platform/HostDataReloadContext';
import { type AnalysisStep, useDreamJournal } from '@/apps/dreamer/features/journal/useDreamJournal';
import type { DreamPersistenceState, DreamRefreshState, JournalCompletenessState, LocalJournalFirstPage } from '@/apps/dreamer/features/journal/useDreamPersistence';
import type { AnalysisSource } from '@/shared/analytics/analytics';
import type { DreamAnalysis, DreamCategorization } from '@/apps/dreamer/core/types';
import React, { createContext, useContext, useDeferredValue, useMemo, useState } from 'react';

// Data context - changes when dreams array changes
export type DreamsDataContextValue = {
  dreams: DreamAnalysis[];
  loaded: boolean;
};

export type DreamsStatusContextValue = {
  persistenceState: DreamPersistenceState;
  refreshState: DreamRefreshState;
  completeness: JournalCompletenessState;
  localFirstPage?: LocalJournalFirstPage | null;
  remotePreviewAllowed: boolean;
};

// Actions context - changes only when action implementations change
export type DreamsActionsContextValue = {
  addDream: (dream: DreamAnalysis) => Promise<DreamAnalysis>;
  updateDream: (dream: DreamAnalysis, priorTarget?: DreamTarget, change?: DreamChange) => Promise<void>;
  applyServerDreamState: (dream: DreamAnalysis, change?: DreamChange) => Promise<void>;
  loadRemoteDreamForPreview: (remoteId: number) => Promise<DreamAnalysis>;
  applyDreamCategorization: (
    dreamId: DreamTarget,
    categorization: DreamCategorization
  ) => Promise<DreamAnalysis | null>;
  deleteDream: (id: DreamTarget) => Promise<void>;
  toggleFavorite: (id: DreamTarget) => Promise<void>;
  retryDreamSync: (id: DreamTarget) => Promise<void>;
  resolveDreamConflict: (id: DreamTarget, resolution: 'keep_local' | 'use_server') => Promise<void>;
  reloadDreams: (options?: { quiet?: boolean }) => Promise<void>;
  retryPersistence: () => Promise<void>;
  generateDreamImage: (
    dreamId: DreamTarget,
    options?: {
      prompt?: string;
      transcript?: string;
      previousImageUrl?: string;
      clientRequestId?: string;
    }
  ) => Promise<DreamAnalysis>;
  analyzeDream: (
    dreamId: DreamTarget,
    transcript: string,
    options?: {
      replaceExistingImage?: boolean;
      lang?: string;
      onProgress?: (step: AnalysisStep) => void;
      analyticsSource?: AnalysisSource;
    }
  ) => Promise<DreamAnalysis>;
};

// Combined type for backward compatibility
export type DreamsContextValue = DreamsDataContextValue & DreamsStatusContextValue & DreamsActionsContextValue;

// Separate contexts to prevent unnecessary re-renders
const DreamsDataContext = createContext<DreamsDataContextValue | null>(null);
const DreamsStatusContext = createContext<DreamsStatusContextValue | null>(null);
const DreamsActionsContext = createContext<DreamsActionsContextValue | null>(null);


export const DreamsProvider: React.FC<React.PropsWithChildren> = ({ children }) => {
  const journal = useDreamJournal();
  const { accountId } = journal;
  // Drafts outlive route unmounts, but never outlive their account or guest session.
  const [draftSession, setDraftSession] = useState(() => ({ owner: accountId, drafts: new Map<string, NoteDraft>() }));
  if (draftSession.owner !== accountId) {
    setDraftSession({ owner: accountId, drafts: new Map() });
  }

  // Data context - only changes when dreams/loaded changes
  const dataValue = useMemo(
    () => ({
      dreams: journal.dreams,
      loaded: journal.loaded,
    }),
    [journal.dreams, journal.loaded]
  );

  const statusValue = useMemo(
    () => ({
      persistenceState: journal.persistenceState,
      refreshState: journal.refreshState,
      completeness: journal.completeness,
      localFirstPage: journal.localFirstPage,
      remotePreviewAllowed: journal.remotePreviewAllowed,
    }),
    [journal.persistenceState, journal.refreshState, journal.completeness, journal.localFirstPage, journal.remotePreviewAllowed]
  );

  const analysisActivityValue = useMemo(
    () => ({
      activeAnalysis: journal.activeAnalysis,
      lastAnalysisOutcome: journal.lastAnalysisOutcome,
    }),
    [journal.activeAnalysis, journal.lastAnalysisOutcome]
  );

  // Actions context - stable references but will refresh if implementations change (e.g., login/network)
  const actionsValue = useMemo(
    () => ({
      addDream: journal.addDream,
      updateDream: journal.updateDream,
      applyServerDreamState: journal.applyServerDreamState,
      loadRemoteDreamForPreview: journal.loadRemoteDreamForPreview,
      applyDreamCategorization: journal.applyDreamCategorization,
      deleteDream: journal.deleteDream,
      toggleFavorite: journal.toggleFavorite,
      retryDreamSync: journal.retryDreamSync,
      resolveDreamConflict: journal.resolveDreamConflict,
      reloadDreams: journal.reloadDreams,
      retryPersistence: journal.retryPersistence,
      generateDreamImage: journal.generateDreamImage,
      analyzeDream: journal.analyzeDream,
    }),
    [
      journal.addDream,
      journal.updateDream,
      journal.applyServerDreamState,
      journal.loadRemoteDreamForPreview,
      journal.applyDreamCategorization,
      journal.deleteDream,
      journal.toggleFavorite,
      journal.retryDreamSync,
      journal.resolveDreamConflict,
      journal.reloadDreams,
      journal.retryPersistence,
      journal.generateDreamImage,
      journal.analyzeDream,
    ]
  );

  return (
    <DreamsDataContext.Provider value={dataValue}>
      <DreamsStatusContext.Provider value={statusValue}>
        <DreamsActionsContext.Provider value={actionsValue}>
          <HostDataReloadContext.Provider value={journal.reloadDreams}>
            <AnalysisActivityProvider value={analysisActivityValue}>
              <NoteDraftsContext.Provider value={draftSession.drafts}>{children}</NoteDraftsContext.Provider>
            </AnalysisActivityProvider>
          </HostDataReloadContext.Provider>
        </DreamsActionsContext.Provider>
      </DreamsStatusContext.Provider>
    </DreamsDataContext.Provider>
  );
};

/**
 * While `hidden`, everything below takes the journal and its status in a later render that
 * the visible screen can interrupt; actions stay live. A journal that is not loaded passes at
 * once: a hidden screen lets go of an account's dreams with the rest of the app.
 */
export function BackgroundDreams({ hidden, children }: React.PropsWithChildren<{ hidden: boolean }>) {
  const data = useDreamsData();
  const status = useDreamsStatus();
  const laterData = useDeferredValue(data);
  const laterStatus = useDeferredValue(status);
  const later = hidden && data.loaded;
  return (
    <DreamsDataContext.Provider value={later ? laterData : data}>
      <DreamsStatusContext.Provider value={later ? laterStatus : status}>{children}</DreamsStatusContext.Provider>
    </DreamsDataContext.Provider>
  );
}

/**
 * Hook to access dreams data (dreams array, loaded state)
 * Components using this will re-render when dreams change
 */
export const useDreamsData = (): DreamsDataContextValue => {
  const ctx = useContext(DreamsDataContext);
  if (!ctx) {
    throw new Error('useDreamsData must be used within DreamsProvider');
  }
  return ctx;
};

/** Subscribe to persistence and refresh status only where it is displayed. */
export const useDreamsStatus = (): DreamsStatusContextValue => {
  const ctx = useContext(DreamsStatusContext);
  if (!ctx) throw new Error('useDreamsStatus must be used within DreamsProvider');
  return ctx;
};

/**
 * Hook to access dream mutation actions
 * Components using ONLY this hook will NOT re-render when dreams data changes
 * Prefer this hook for components that only need to perform actions (e.g., buttons)
 */
export const useDreamsActions = (): DreamsActionsContextValue => {
  const ctx = useOptionalDreamsActions();
  if (!ctx) {
    throw new Error('useDreamsActions must be used within DreamsProvider');
  }
  return ctx;
};

/** Returns null outside DreamsProvider so Lucid surfaces can reuse Journal auth UI. */
export const useOptionalDreamsActions = (): DreamsActionsContextValue | null =>
  useContext(DreamsActionsContext);

/**
 * Combined hook for backward compatibility
 * Returns both data and actions - use useDreamsData or useDreamsActions for better performance
 */
export const useDreams = (): DreamsContextValue => {
  const data = useDreamsData();
  const status = useDreamsStatus();
  const actions = useDreamsActions();
  return { ...data, ...status, ...actions };
};
