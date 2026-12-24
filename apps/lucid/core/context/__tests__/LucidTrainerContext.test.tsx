/* @jest-environment jsdom */
import * as dreamSignsModule from '@/apps/lucid/core/lib/dreamSigns';
import { lucidObservationSourceId } from '@/apps/lucid/core/lib/observations';

import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';

import { trackProductEvent } from '@/shared/analytics/analytics';
import { getLucidDateKeyInTimeZone } from '@/apps/lucid/core/lib/morningCapture';
import type { LucidDreamAtlasOverlay } from '@/apps/lucid/features/dream-atlas/model';
import type { LucidExperiment, LucidTrainerState } from '@/apps/lucid/core/lib/model';
import type { LucidReminderReconciliationResult } from '@/apps/lucid/core/services/notifications';

const mockClaimJournalCopies = jest.fn(async (..._args: unknown[]) => undefined);
let mockAuthUserId = 'user-1';
let mockSessionReady = true;
const mockClearClaimedGuest = jest.fn(async (..._args: unknown[]) => undefined);
const mockClearRetainedGuestCopies = jest.fn(async (..._args: unknown[]) => undefined);
const mockClaimGuestScope = jest.fn();
const mockClaimGuestVoiceNotes = jest.fn();
const mockClearVoiceNotes = jest.fn(async (..._args: unknown[]) => undefined);
const mockUnlinkVoiceNotesFromExperiment = jest.fn();
const mockHasGuestData = jest.fn();
const mockLoadState = jest.fn();
const mockGetState = jest.fn();
const mockLoadQueue = jest.fn();
const mockUpdateQueue = jest.fn();
const mockUpdateState = jest.fn();
const mockSaveState = jest.fn();
const mockClearLocalData = jest.fn();
const mockReconcileReminders = jest.fn();
const mockQueueMutation = jest.fn();
const mockCreateMutation = jest.fn((input: unknown) => input);
let mockDreams: { id: number; title: string; transcript: string }[] = [];

jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageTag: 'en-US' }] }));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000001' }));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: { id: mockAuthUserId }, sessionReady: mockSessionReady }),
}));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => { throw new Error('Lucid must not access Journal context'); },
}));

jest.mock('@/shared/platform/appVariant', () => ({ isLucidTrainer: true }));
jest.mock('@/shared/analytics/analytics', () => ({ trackProductEvent: jest.fn() }));
jest.mock('@/shared/analytics/productAnalytics', () => ({ setProductAnalyticsEnabled: jest.fn() }));
const mockCancelCues = jest.fn(async () => [] as string[]);
const mockCancelReminders = jest.fn(async () => [] as string[]);
jest.mock('@/apps/lucid/core/services/notifications', () => ({
  reconcileLucidTrainerReminders: (...args: unknown[]) => mockReconcileReminders(...args),
  cancelLucidNightCues: () => mockCancelCues(),
  cancelLucidTrainerReminders: () => mockCancelReminders(),
}));

jest.mock('@/apps/lucid/features/morning-voice/storage', () => ({
  loadLocalLucidVoiceExperimentIds: jest.fn(async () => new Set()),
  subscribeLucidMorningVoiceNotes: jest.fn(() => jest.fn()),
  claimLucidMorningVoiceNoteScope: (...args: unknown[]) => mockClaimGuestVoiceNotes(...args),
  clearLucidMorningVoiceNotes: (...args: unknown[]) => mockClearVoiceNotes(...args),
  unlinkLucidMorningVoiceNotesFromExperiment: (...args: unknown[]) =>
    mockUnlinkVoiceNotesFromExperiment(...args),
}));

jest.mock('@/apps/lucid/core/services/sync', () => ({
  claimLucidTrainerGuestScope: (...args: unknown[]) => mockClaimGuestScope(...args),
  hasLucidTrainerGuestData: (...args: unknown[]) => mockHasGuestData(...args),
  createLucidTrainerMutation: (input: unknown) => mockCreateMutation(input),
  pullLucidTrainerRemoteState: jest.fn(),
  queueLucidTrainerMutation: (...args: unknown[]) => mockQueueMutation(...args),
  replayLucidTrainerQueue: jest.fn(),
}));

const mockMoveMorningDraft = jest.fn(async (..._args: unknown[]) => undefined);
jest.mock('@/apps/lucid/features/morning-draft/storage', () => ({
  moveLucidMorningDraft: (...args: unknown[]) => mockMoveMorningDraft(...args),
}));

jest.mock('@/apps/lucid/features/journal-import/storage', () => ({
  claimLucidJournalImportGuestCopies: (...args: unknown[]) => mockClaimJournalCopies(...args),
}));

jest.mock('@/apps/lucid/core/services/storage', () => ({
  clearLucidTrainerClaimedGuestData: (...args: unknown[]) => mockClearClaimedGuest(...args),
  clearLucidTrainerRetainedGuestCopies: (...args: unknown[]) => mockClearRetainedGuestCopies(...args),
  clearLucidTrainerLocalData: (...args: unknown[]) => mockClearLocalData(...args),
  getLucidTrainerState: (...args: unknown[]) => mockGetState(...args),
  loadLucidTrainerState: (...args: unknown[]) => mockLoadState(...args),
  loadLucidTrainerSyncQueue: (...args: unknown[]) => mockLoadQueue(...args),
  saveLucidTrainerState: (...args: unknown[]) => mockSaveState(...args),
  updateLucidTrainerState: (...args: unknown[]) => mockUpdateState(...args),
  updateLucidTrainerSyncQueue: (...args: unknown[]) => mockUpdateQueue(...args),
}));

const { createInitialLucidTrainerState, createLucidProgramProgress } = require('@/apps/lucid/core/lib/domain');
const { LucidTrainerProvider, useLucidTrainer } = require('../LucidTrainerContext');

describe('LucidTrainerContext account boundary', () => {
  beforeEach(() => {
    mockAuthUserId = 'user-1';
    mockSessionReady = true;
    jest.clearAllMocks();
    mockDreams = [];
    const state = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' });
    mockLoadState.mockResolvedValue({ state, recovered: false });
    mockGetState.mockResolvedValue(state);
    mockHasGuestData.mockResolvedValue(true);
    mockClaimGuestScope.mockResolvedValue({ claimed: true, queued: 0 });
    mockClaimGuestVoiceNotes.mockResolvedValue({
      claimed: true,
      transferred: 1,
      skipped: 0,
      retainedGuest: 0,
    });
    mockUnlinkVoiceNotesFromExperiment.mockResolvedValue([]);
    mockLoadQueue.mockResolvedValue([]);
    mockUpdateQueue.mockImplementation(async (_scope, updater) => updater([]));
    mockUpdateState.mockImplementation(async (_scope, updater) => updater(state));
    mockClearLocalData.mockResolvedValue(undefined);
    mockClearRetainedGuestCopies.mockResolvedValue(undefined);
    mockReconcileReminders.mockResolvedValue({
      permission: 'undetermined',
      canAskAgain: true,
      scheduledIds: [],
      cancelledIds: [],
      unchangedOccurrenceIds: [],
      timeContextChanged: false,
    });
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <LucidTrainerProvider>{children}</LucidTrainerProvider>
  );

  it('detects but never auto-claims device guest data when an account session appears', async () => {
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.guestImportAvailable).toBe(true);
    expect(mockClaimGuestScope).not.toHaveBeenCalled();
    expect(mockClaimGuestVoiceNotes).not.toHaveBeenCalled();
  });

  it('refreshes in place, so changing a setting never brings back the loader', async () => {
    const seen: boolean[] = [];
    const { result } = renderHook(() => {
      const trainer = useLucidTrainer();
      seen.push(trainer.loading);
      return trainer;
    }, { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    seen.length = 0;
    await act(async () => { await result.current.reload(); });
    expect(mockLoadState).toHaveBeenCalledTimes(2);
    expect(seen).not.toContain(true);
  });

  it('cancels the previous scope reminders when the loaded scope has not completed onboarding', async () => {
    mockCancelReminders.mockClear();
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });

    await waitFor(() => expect(result.current.loading).toBe(false));
    // Reminders sit in the system schedule: without this, another account's
    // reminders, the night-time one included, keep firing on this device.
    await waitFor(() => expect(mockCancelReminders).toHaveBeenCalled());
    expect(mockReconcileReminders).not.toHaveBeenCalled();
  });

  it('stops scheduled night cues on loading a sensitive profile, even outside the Night tab', async () => {
    const current = createInitialLucidTrainerState({ now: Date.now(), timeZone: 'UTC' }) as LucidTrainerState;
    current.onboarding.status = 'completed';
    current.onboarding.audioSafetyAccepted = true;
    current.onboarding.wakeSensitivity = 'sensitive';
    mockLoadState.mockResolvedValue({ state: current, source: 'stored' });
    renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(mockCancelCues).toHaveBeenCalled());
  });

  it('stops the scheduled night cues when the usual hours change, and only then', async () => {
    const current = createInitialLucidTrainerState({ now: Date.now(), timeZone: 'UTC' }) as LucidTrainerState;
    current.onboarding.status = 'completed';
    current.onboarding.audioSafetyAccepted = true;
    current.onboarding.wakeSensitivity = 'not_sensitive';
    mockLoadState.mockResolvedValue({ state: current, source: 'stored' });
    mockUpdateState.mockImplementation(async (_scope, updater) => updater(current));
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => { await result.current.reload(); });
    expect(mockCancelCues).not.toHaveBeenCalled();
    mockLoadState.mockResolvedValue({
      state: {
        ...current,
        onboarding: { ...current.onboarding, sleepSchedule: { ...current.onboarding.sleepSchedule, wakeTime: '05:30' } },
      },
      source: 'stored',
    });
    await act(async () => { await result.current.reload(); });
    expect(mockCancelCues).toHaveBeenCalledTimes(1);
  });

  it('records the optional two-minute daytime lesson as daytime practice with consent', async () => {
    const now = Date.now();
    const current = createInitialLucidTrainerState({ now, timeZone: 'UTC' }) as LucidTrainerState;
    current.onboarding.analyticsConsent = true;
    current.progress = [{
      ...createLucidProgramProgress('mild', now), status: 'active', currentDay: 6, startedAt: now,
      completedExerciseIds: ['mild-01', 'mild-02', 'mild-03', 'mild-04', 'mild-05'],
    }];
    mockLoadState.mockResolvedValue({ state: current, source: 'stored' });
    mockUpdateState.mockImplementation(async (_scope, updater) => updater(current));
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.completeProgramSession('mild', 'mild-06', 6, 7, 'day');
    });
    expect(trackProductEvent).toHaveBeenCalledWith('lucid_training_completed', {
      technique: 'mild', phase: 'day', duration: 'under_5m', outcome: 'completed',
    });
    expect(result.current.state?.experiments).toHaveLength(0);
  });

  it('upserts the same local records when enqueue fails after an offline write', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' });
    let persisted: LucidTrainerState = { ...initial, preferences: { ...initial.preferences, cloudSyncEnabled: true } };
    mockLoadState.mockResolvedValue({ state: persisted, source: 'stored' });
    mockGetState.mockImplementation(async () => persisted);
    mockUpdateState.mockImplementation(async (_scope, updater) => {
      persisted = await updater(persisted);
      return persisted;
    });
    const sync = jest.requireMock('@/apps/lucid/core/services/sync') as {
      pullLucidTrainerRemoteState: jest.Mock; replayLucidTrainerQueue: jest.Mock;
    };
    sync.pullLucidTrainerRemoteState.mockResolvedValue({ outcome: 'completed', received: 0, merged: 0, deleted: 0, reset: false });
    sync.replayLucidTrainerQueue.mockResolvedValue({
      outcome: 'completed', attempted: 0, acknowledged: 0, failed: 0, conflicts: 0, blocked: 0, pending: 0,
    });
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.syncStatus).toBe('synced'));
    const record = (submissionId: string) => result.current.addExperiment({
      submissionId, technique: null, preparationMinutes: null, result: null, lucidityLevel: null,
      recallLevel: null, sleepQuality: null, factors: [], captureMode: 'write',
      recallText: 'In the garden', cueOutcome: 'indeterminate',
    });
    const writes = [
      () => record('morning-1'),
      () => result.current.addRealityCheck({
        submissionId: 'pause-1', method: 'nose_breathing', context: 'spontaneous', outcome: 'awake', mindful: true,
      }),
      () => result.current.saveWeeklyReview({
        submissionId: 'review-1', weekStart: '2026-12-07', practiceDays: 0, recallDays: 1,
        lucidDreams: 0, recommendedTechnique: null,
      }),
    ];
    for (const write of writes) {
      mockQueueMutation.mockRejectedValueOnce(new Error('queue full'));
      await act(async () => { await expect(write()).rejects.toThrow('queue full'); });
      await act(async () => { await write(); });
    }
    for (const entries of [persisted.experiments, persisted.realityChecks, persisted.weeklyReviews]) {
      expect(entries).toHaveLength(1);
      expect(entries[0]).not.toHaveProperty('submissionId');
    }
    await act(async () => { await record('morning-2'); });
    expect(persisted.experiments).toHaveLength(2);
  });

  it('reports an error, not a completed sync, when the push failed or changes are blocked', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' }) as LucidTrainerState;
    const persistedState: LucidTrainerState = { ...initial, preferences: { ...initial.preferences, cloudSyncEnabled: true } };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    const sync = jest.requireMock('@/apps/lucid/core/services/sync') as {
      pullLucidTrainerRemoteState: jest.Mock; replayLucidTrainerQueue: jest.Mock;
    };
    sync.pullLucidTrainerRemoteState.mockResolvedValue({ outcome: 'completed', received: 0, merged: 0, deleted: 0, reset: false });
    sync.replayLucidTrainerQueue.mockResolvedValue({
      outcome: 'completed', attempted: 3, acknowledged: 0, failed: 3, conflicts: 0, blocked: 0, pending: 3,
    });

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });

    await waitFor(() => expect(result.current.syncStatus).toBe('error'));
    // A failed batch is not retried in a loop within the same run.
    expect(sync.replayLucidTrainerQueue).toHaveBeenCalledTimes(1);
  });

  it('synchronizes again when the token arrives after a sync that failed without it, and only then', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' }) as LucidTrainerState;
    mockLoadState.mockResolvedValue({
      state: { ...initial, preferences: { ...initial.preferences, cloudSyncEnabled: true } }, source: 'stored',
    });
    const sync = jest.requireMock('@/apps/lucid/core/services/sync') as {
      pullLucidTrainerRemoteState: jest.Mock; replayLucidTrainerQueue: jest.Mock;
    };
    sync.replayLucidTrainerQueue.mockResolvedValue({
      outcome: 'idle', attempted: 0, acknowledged: 0, failed: 0, conflicts: 0, blocked: 0, pending: 0,
    });
    const pulled = { outcome: 'completed', received: 0, merged: 0, deleted: 0, reset: false };
    sync.pullLucidTrainerRemoteState.mockRejectedValueOnce(new Error('Network request failed')).mockResolvedValue(pulled);
    mockSessionReady = false;
    const failed = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(failed.result.current.syncStatus).toBe('error'));

    mockSessionReady = true;
    failed.rerender();
    await waitFor(() => expect(failed.result.current.syncStatus).toBe('synced'));
    expect(sync.pullLucidTrainerRemoteState).toHaveBeenCalledTimes(2);
    failed.unmount();

    // A first sync that waited for the token itself is enough.
    sync.pullLucidTrainerRemoteState.mockClear();
    let answer: (value: unknown) => void = () => undefined;
    sync.pullLucidTrainerRemoteState.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    mockSessionReady = false;
    const waiting = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(waiting.result.current.syncStatus).toBe('syncing'));
    mockSessionReady = true;
    waiting.rerender();
    await act(async () => { answer(pulled); });
    await waitFor(() => expect(waiting.result.current.syncStatus).toBe('synced'));
    expect(sync.pullLucidTrainerRemoteState).toHaveBeenCalledTimes(1);
  });

  it('sends a long queue batch after batch within one run', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' }) as LucidTrainerState;
    const persistedState: LucidTrainerState = { ...initial, preferences: { ...initial.preferences, cloudSyncEnabled: true } };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    const sync = jest.requireMock('@/apps/lucid/core/services/sync') as {
      pullLucidTrainerRemoteState: jest.Mock; replayLucidTrainerQueue: jest.Mock;
    };
    sync.pullLucidTrainerRemoteState.mockResolvedValue({ outcome: 'completed', received: 0, merged: 0, deleted: 0, reset: false });
    sync.replayLucidTrainerQueue.mockReset();
    sync.replayLucidTrainerQueue
      .mockResolvedValueOnce({ outcome: 'completed', attempted: 25, acknowledged: 25, failed: 0, conflicts: 0, blocked: 0, pending: 10 })
      .mockResolvedValueOnce({ outcome: 'completed', attempted: 10, acknowledged: 10, failed: 0, conflicts: 0, blocked: 0, pending: 0 })
      .mockResolvedValue({ outcome: 'idle', attempted: 0, acknowledged: 0, failed: 0, conflicts: 0, blocked: 0, pending: 0 });

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });

    await waitFor(() => expect(result.current.syncStatus).toBe('synced'));
    expect(result.current.lastSyncResult).toMatchObject({ acknowledged: 35, pending: 0 });
  });

  it('claims guest data only after the explicit context action', async () => {
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.guestImportAvailable).toBe(true));
    expect(mockClaimGuestVoiceNotes).not.toHaveBeenCalled();

    await act(async () => result.current.importGuestData());

    expect(mockClaimGuestVoiceNotes).toHaveBeenCalledTimes(1);
    expect(mockClaimGuestVoiceNotes).toHaveBeenCalledWith('guest', 'user:user-1');
    expect(mockClaimGuestVoiceNotes.mock.invocationCallOrder[0]).toBeLessThan(
      mockClaimGuestScope.mock.invocationCallOrder[0]
    );
    expect(mockClaimGuestScope).toHaveBeenCalledWith(
      'user:user-1',
      expect.objectContaining({ storage: expect.any(Object) })
    );
    const claimOptions = mockClaimGuestScope.mock.calls[0][1];
    await claimOptions.storage.clearScope('guest');
    expect(mockClearClaimedGuest).toHaveBeenCalledWith('guest');
    expect(mockClearLocalData).not.toHaveBeenCalled();
    expect(mockClaimJournalCopies).toHaveBeenCalledWith('user:user-1', expect.any(Function));
    expect(mockMoveMorningDraft).toHaveBeenCalledWith('guest', 'user:user-1');
    expect(mockClaimJournalCopies.mock.invocationCallOrder[0]).toBeLessThan(mockClaimGuestScope.mock.invocationCallOrder[0]);
    expect(result.current.guestImportAvailable).toBe(false);
  });

  it('stops before voice and trainer claim when local Journal copies conflict', async () => {
    mockClaimJournalCopies.mockRejectedValueOnce(new Error('copy conflict'));
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.guestImportAvailable).toBe(true));
    await act(async () => {
      await expect(result.current.importGuestData()).rejects.toThrow('copy conflict');
    });
    expect(mockClaimGuestVoiceNotes).not.toHaveBeenCalled();
    expect(mockClaimGuestScope).not.toHaveBeenCalled();
    expect(mockClearLocalData).not.toHaveBeenCalled();
  });

  it.each(['copies', 'voice'])('joins in-flight %s work before explicit reset and blocks new claims', async phase => {
    const voiceCopies = new Set<string>();
    mockClearVoiceNotes.mockImplementationOnce(async (scope) => { voiceCopies.delete(String(scope)); });
    let release!: () => void;
    let reached!: () => void;
    const waiting = new Promise<void>(resolve => { reached = resolve; });
    const blocked = new Promise<void>(resolve => { release = resolve; });
    if (phase === 'copies') {
      mockClaimJournalCopies.mockImplementationOnce(async () => { reached(); await blocked; });
    } else {
      mockClaimGuestVoiceNotes.mockImplementationOnce(async () => { reached(); await blocked; voiceCopies.add('user:user-1'); return { retainedGuest: 0 }; });
    }
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.guestImportAvailable).toBe(true));
    let claim!: Promise<void>;
    let reset!: Promise<void>;
    await act(async () => {
      claim = result.current.importGuestData();
      void claim.catch(() => undefined);
      await waiting;
      reset = result.current.resetLocalData();
      expect(mockClearLocalData).not.toHaveBeenCalled();
      expect(mockClearVoiceNotes).not.toHaveBeenCalled();
      await expect(result.current.importGuestData()).rejects.toThrow('reset in progress');
      release();
      await expect(claim).rejects.toThrow('cancelled');
      await reset;
    });
    expect(mockClaimGuestScope).not.toHaveBeenCalled();
    expect(mockClearVoiceNotes).toHaveBeenCalledWith('user:user-1');
    expect(voiceCopies.size).toBe(0);
    expect(mockClearLocalData).toHaveBeenCalledTimes(1);
    expect(mockClearLocalData).toHaveBeenCalledWith('user:user-1');
  });

  it('does not erase either account when the owner changes while reset joins a claim', async () => {
    let release!: () => void;
    let reached!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    const waiting = new Promise<void>(resolve => { reached = resolve; });
    mockClaimJournalCopies.mockImplementationOnce(async () => { reached(); await blocked; });
    const { result, rerender } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.guestImportAvailable).toBe(true));
    const claim = result.current.importGuestData();
    void claim.catch(() => undefined);
    await waiting;
    const reset = result.current.resetLocalData();
    void reset.catch(() => undefined);
    await act(async () => { mockAuthUserId = 'user-2'; rerender(); });
    await act(async () => {
      release();
      await expect(claim).rejects.toThrow('cancelled');
      await expect(reset).rejects.toThrow('account changed');
    });
    expect(mockClearVoiceNotes).not.toHaveBeenCalled();
    expect(mockClearLocalData).not.toHaveBeenCalled();
  });

  it('reports an explicit reset storage failure and allows retry', async () => {
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    mockClearLocalData.mockRejectedValueOnce(new Error('erase failed'));
    await act(async () => { await expect(result.current.resetLocalData()).rejects.toThrow('erase failed'); });
    await act(async () => { await result.current.resetLocalData(); });
    expect(mockClearLocalData).toHaveBeenCalledTimes(2);
  });

  it('erases retained guest copies when signed-in local trainer data is reset', async () => {
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    mockClearLocalData.mockClear();
    mockClearRetainedGuestCopies.mockClear();

    await act(async () => result.current.resetLocalData());

    expect(mockClearLocalData).toHaveBeenCalledWith('user:user-1');
    expect(mockClearRetainedGuestCopies).toHaveBeenCalledTimes(1);
    expect(mockClearLocalData.mock.invocationCallOrder[0]).toBeLessThan(
      mockClearRetainedGuestCopies.mock.invocationCallOrder[0]
    );
    expect(mockClearClaimedGuest).not.toHaveBeenCalled();
  });

  it('does not claim trainer guest data if local voice transfer fails', async () => {
    mockClaimGuestVoiceNotes.mockRejectedValueOnce(new Error('voice transfer failed'));
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.guestImportAvailable).toBe(true));

    await act(async () => {
      await expect(result.current.importGuestData()).rejects.toThrow('voice transfer failed');
    });
    expect(mockClaimGuestVoiceNotes).toHaveBeenCalledTimes(1);
    expect(mockClaimGuestScope).not.toHaveBeenCalled();
    expect(result.current.guestImportAvailable).toBe(true);
  });

  it('does not claim trainer guest data while leftover guest voice notes remain', async () => {
    mockClaimGuestVoiceNotes.mockResolvedValueOnce({
      claimed: true,
      transferred: 1,
      skipped: 0,
      retainedGuest: 1,
    });
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.guestImportAvailable).toBe(true));

    await act(async () => {
      await expect(result.current.importGuestData()).rejects.toThrow('Guest voice notes remain after account copy');
    });
    expect(mockClaimGuestVoiceNotes).toHaveBeenCalledWith('guest', 'user:user-1');
    expect(mockClaimGuestScope).not.toHaveBeenCalled();
    expect(result.current.guestImportAvailable).toBe(true);
  });

  it('renders locally loaded completed state without waiting for reminder reconciliation', async () => {
    const neverSettles = new Promise<LucidReminderReconciliationResult>(() => {});
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    const persistedState: LucidTrainerState = {
      ...initial,
      onboarding: {
        ...initial.onboarding,
        status: 'completed',
        goal: 'improve_recall',
        experience: 'beginner',
        wakeSensitivity: 'not_sensitive',
        sleepScheduleConfirmed: true,
        completedAt: initial.createdAt,
      },
    };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockReconcileReminders.mockReturnValue(neverSettles);

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });

    await waitFor(() => {
      expect(result.current.loading).toBe(false);
      expect(result.current.state).toEqual(persistedState);
    });
    expect(result.current.error).toBeNull();
    expect(mockReconcileReminders).toHaveBeenCalled();
  });

  it('completes onboarding without waiting for native reminder reconciliation', async () => {
    const neverSettles = new Promise<LucidReminderReconciliationResult>(() => {});
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    mockReconcileReminders.mockReturnValueOnce(neverSettles);

    const completion = result.current.completeOnboarding({
      goal: 'improve_recall',
      experience: 'beginner',
      wakeSensitivity: 'not_sensitive',
      weeklyTarget: 3,
      sleepSchedule: { bedtime: '22:30', wakeTime: '07:00', timeZone: 'UTC' },
      sleepScheduleConfirmed: true,
      notificationsPermission: 'unknown',
      notificationsExplained: false,
      audioSafetyAccepted: false,
      analyticsConsent: false,
      accessibility: {
        reduceMotion: false,
        largerText: false,
        screenReaderOptimized: false,
      },
      cloudSyncEnabled: false,
      noctaliaLinkEnabled: false,
    });

    await expect(Promise.race([
      completion.then(() => 'completed'),
      new Promise<string>((resolve) => setTimeout(() => resolve('timed-out'), 100)),
    ])).resolves.toBe('completed');
    await waitFor(() => expect(result.current.state?.onboarding.status).toBe('completed'));
    expect(result.current.state?.preferences.cloudSyncEnabled).toBe(false);
    expect(result.current.state?.preferences.noctaliaLinkEnabled).toBe(false);
  });

  it('merges durable onboarding draft answers without triggering optional services', async () => {
    let persistedState = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.saveOnboardingDraft({
        draftStep: 0,
        goal: 'first_lucid_dream',
        sleepScheduleDraft: { bedtime: '23:15', wakeTime: null },
      });
      await result.current.saveOnboardingDraft({
        draftStep: 2,
        experience: 'beginner',
        sleepSchedule: { bedtime: '23:15', wakeTime: '07:45', timeZone: 'UTC' },
        sleepScheduleDraft: { bedtime: '23:15', wakeTime: '07:45' },
        sleepScheduleConfirmed: true,
        wakeSensitivity: 'sensitive',
      });
    });

    expect(persistedState.onboarding).toMatchObject({
      status: 'in_progress',
      draftStep: 2,
      goal: 'first_lucid_dream',
      experience: 'beginner',
      wakeSensitivity: 'sensitive',
      sleepSchedule: { bedtime: '23:15', wakeTime: '07:45', timeZone: 'UTC' },
      sleepScheduleDraft: { bedtime: '23:15', wakeTime: '07:45' },
      sleepScheduleConfirmed: true,
    });
    expect(result.current.state?.onboarding).toMatchObject(persistedState.onboarding);
    expect(mockReconcileReminders).not.toHaveBeenCalled();
    expect(mockQueueMutation).not.toHaveBeenCalled();
    expect(trackProductEvent).not.toHaveBeenCalled();
  });

  it('never downgrades a completed onboarding when a late draft save arrives', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      onboarding: {
        ...initial.onboarding,
        status: 'completed',
        goal: 'improve_recall',
        experience: 'beginner',
        wakeSensitivity: 'not_sensitive',
        sleepScheduleConfirmed: true,
        completedAt: initial.createdAt,
      },
    };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const before = persistedState;

    await act(async () => {
      await result.current.saveOnboardingDraft({
        draftStep: 1,
        goal: 'stabilize_lucidity',
      });
    });

    expect(persistedState).toBe(before);
    expect(result.current.state?.onboarding).toMatchObject({
      status: 'completed',
      goal: 'improve_recall',
      draftStep: 0,
    });
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('rejects an incomplete completion payload without persisting completion', async () => {
    let persistedState = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const incomplete = {
      goal: 'improve_recall',
      experience: 'beginner',
      wakeSensitivity: null,
      weeklyTarget: 3,
      sleepSchedule: { bedtime: '22:30', wakeTime: '07:00', timeZone: 'UTC' },
      sleepScheduleConfirmed: false,
      notificationsPermission: 'unknown',
      notificationsExplained: false,
      audioSafetyAccepted: false,
      analyticsConsent: false,
      accessibility: {
        reduceMotion: false,
        largerText: false,
        screenReaderOptimized: false,
      },
      cloudSyncEnabled: false,
      noctaliaLinkEnabled: false,
    } as unknown as Parameters<typeof result.current.completeOnboarding>[0];

    await act(async () => {
      await expect(result.current.completeOnboarding(incomplete)).rejects.toThrow(
        'Lucid onboarding is incomplete: wakeSensitivity, sleepScheduleConfirmed'
      );
    });

    expect(persistedState.onboarding.status).toBe('not_started');
    expect(persistedState.onboarding.completedAt).toBeNull();
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('pauses the previous program when another program starts', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      progress: [
        {
          ...createLucidProgramProgress('mild', initial.createdAt),
          status: 'active',
          currentDay: 3,
          completedExerciseIds: ['mild-01', 'mild-02'],
          startedAt: initial.createdAt,
        },
        {
          ...createLucidProgramProgress('ssild', initial.createdAt),
          status: 'paused',
          currentDay: 2,
          completedExerciseIds: ['ssild-01'],
          startedAt: initial.createdAt,
        },
      ],
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.startProgram('ssild');
    });

    expect(result.current.state?.progress.filter(
      (item: LucidTrainerState['progress'][number]) => item.status === 'active'
    )).toEqual([
      expect.objectContaining({ technique: 'ssild' }),
    ]);
    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'mild'
    )).toEqual(
      expect.objectContaining({
        status: 'paused',
        currentDay: 3,
        completedExerciseIds: ['mild-01', 'mild-02'],
      })
    );
    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'ssild'
    )).toEqual(
      expect.objectContaining({
        status: 'active',
        currentDay: 2,
        completedExerciseIds: ['ssild-01'],
      })
    );
  });

  it('reviews a completed program without pausing the active program', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      progress: [
        {
          ...createLucidProgramProgress('mild', initial.createdAt),
          status: 'active',
          currentDay: 3,
          completedExerciseIds: ['mild-01', 'mild-02'],
          startedAt: initial.createdAt,
        },
        {
          ...createLucidProgramProgress('ssild', initial.createdAt),
          status: 'completed',
          currentDay: 7,
          completedExerciseIds: ['ssild-01', 'ssild-02', 'ssild-03', 'ssild-04', 'ssild-05', 'ssild-06', 'ssild-07'],
          startedAt: initial.createdAt,
          completedAt: initial.createdAt,
        },
      ],
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.startProgram('ssild');
    });

    expect(result.current.state?.progress.filter(
      (item: LucidTrainerState['progress'][number]) => item.status === 'active'
    )).toEqual([
      expect.objectContaining({ technique: 'mild', currentDay: 3 }),
    ]);
    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'ssild'
    )).toEqual(
      expect.objectContaining({
        status: 'completed',
        currentDay: 7,
        completedAt: initial.createdAt,
      })
    );
  });

  it('rejects completing the current session of a paused program until it is resumed', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      progress: [
        {
          ...createLucidProgramProgress('mild', initial.createdAt),
          status: 'active',
          currentDay: 3,
          completedExerciseIds: ['mild-01', 'mild-02'],
          startedAt: initial.createdAt,
        },
        {
          ...createLucidProgramProgress('ssild', initial.createdAt),
          status: 'paused',
          currentDay: 2,
          completedExerciseIds: ['ssild-01'],
          startedAt: initial.createdAt,
        },
      ],
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(
        result.current.completeProgramSession('ssild', 'ssild-02', 2, 7)
      ).rejects.toThrow('Lucid session is locked');
    });

    expect(result.current.error).toBe('Lucid session is locked');
    expect(result.current.state?.progress.filter(
      (item: LucidTrainerState['progress'][number]) => item.status === 'active'
    )).toEqual([
      expect.objectContaining({ technique: 'mild' }),
    ]);
    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'ssild'
    )).toEqual(
      expect.objectContaining({
        status: 'paused',
        currentDay: 2,
        completedExerciseIds: ['ssild-01'],
      })
    );
  });

  it('persists and replays a ritual without granting credit for an unpracticed lesson', async () => {
    let persistedState = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const mutation = {
      technique: 'mild' as const,
      exerciseId: 'mild-01',
      sessionNumber: 1,
      sessionCount: 7,
    };

    await act(async () => {
      await result.current.updateGuidedRitual({ ...mutation, action: 'start' });
    });
    expect(result.current.state?.progress[0]?.guidedRitual).toMatchObject({
      sessionId: 'mild:mild-01',
      status: 'in_progress',
      stepIndex: 0,
      stepCount: 5,
      mode: 'full',
    });

    await act(async () => {
      await result.current.updateGuidedRitual({ ...mutation, action: 'advance' });
      await result.current.updateGuidedRitual({ ...mutation, action: 'abandon' });
    });
    expect(result.current.state?.progress[0]?.guidedRitual).toMatchObject({
      status: 'abandoned',
      stepIndex: 1,
    });

    await act(async () => {
      await result.current.updateGuidedRitual({ ...mutation, action: 'resume' });
    });
    expect(result.current.state?.progress[0]?.guidedRitual).toMatchObject({
      status: 'in_progress',
      stepIndex: 1,
    });

    await act(async () => {
      await result.current.updateGuidedRitual({ ...mutation, action: 'advance' });
      await result.current.updateGuidedRitual({ ...mutation, action: 'advance' });
      await result.current.updateGuidedRitual({ ...mutation, action: 'advance' });
      await result.current.completeGuidedRitualSession('mild', 'mild-01', 1, 7);
    });

    expect(result.current.state?.progress[0]).toMatchObject({
      technique: 'mild',
      status: 'active',
      currentDay: 1,
      completedExerciseIds: [],
      practiceDates: [],
      guidedRitual: {
        status: 'completed',
        stepIndex: 4,
        stepCount: 5,
      },
    });
    expect(persistedState.progress[0]?.guidedRitual?.completedAt).not.toBeNull();
    await act(async () => {
      await result.current.updateGuidedRitual({ ...mutation, action: 'start' });
    });
    expect(persistedState.progress[0]?.guidedRitual).toMatchObject({ status: 'in_progress', stepIndex: 0 });
    await act(async () => {
      await result.current.updateGuidedRitual({ ...mutation, action: 'abandon' });
      await result.current.completeProgramSession('mild', 'mild-01', 1, 7);
    });
    expect(persistedState.progress[0]).toMatchObject({ currentDay: 2, completedExerciseIds: ['mild-01'] });
  });

  it.each([true, false])('keeps recovery separate from lesson credit with audio consent %s', async (consent) => {
    const now = Date.now();
    let persistedState = createInitialLucidTrainerState({ now, timeZone: 'UTC' }) as LucidTrainerState;
    persistedState.onboarding.audioSafetyAccepted = consent;
    persistedState.onboarding.analyticsConsent = true;
    persistedState.experiments = [{
      id: 'sleep-debt', occurredAt: now, updatedAt: now, factors: ['sleep_debt'],
      technique: null, preparationMinutes: null, result: null, lucidityLevel: null, recallLevel: null, sleepQuality: null,
    }];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(async (_scope: string, updater: (state: LucidTrainerState) => Promise<LucidTrainerState>) => {
      persistedState = await updater(persistedState);
      return persistedState;
    });

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const input = { technique: 'mild', exerciseId: 'mild-01', sessionNumber: 1, sessionCount: 7 };
    await act(async () => {
      await result.current.updateGuidedRitual({ ...input, action: 'start' });
      await result.current.updateGuidedRitual({ ...input, action: 'advance' });
      await result.current.completeGuidedRitualSession('mild', 'mild-01', 1, 7);
      await expect(result.current.completeProgramSession('mild', 'mild-01', 1, 7)).rejects.toThrow('recovery');
    });
    expect(persistedState.progress[0]).toMatchObject({
      status: 'active', currentDay: 1, completedExerciseIds: [], practiceDates: [],
      guidedRitual: { mode: 'replacement', status: 'completed', stepCount: 2 },
    });
    expect(trackProductEvent).not.toHaveBeenCalledWith('lucid_training_completed', expect.anything());
  });

  it('never partially completes a guided ritual and enforces sequential access', async () => {
    let persistedState = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.updateGuidedRitual({
        technique: 'ssild',
        exerciseId: 'ssild-01',
        sessionNumber: 1,
        sessionCount: 7,
        action: 'start',
      });
      await expect(
        result.current.completeGuidedRitualSession('ssild', 'ssild-01', 1, 7)
      ).rejects.toThrow('final phase');
    });

    expect(persistedState.progress[0]?.completedExerciseIds).toEqual([]);
    expect(persistedState.progress[0]?.guidedRitual?.status).toBe('in_progress');

    await act(async () => {
      await expect(result.current.updateGuidedRitual({
        technique: 'ssild',
        exerciseId: 'ssild-03',
        sessionNumber: 3,
        sessionCount: 7,
        action: 'start',
      })).rejects.toThrow('Lucid session is locked');
    });
    expect(persistedState.progress[0]?.guidedRitual?.sessionId).toBe('ssild:ssild-01');
  });

  it('reconciles notification permission without replacing progress completed in parallel', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      onboarding: {
        ...initial.onboarding,
        status: 'completed',
        completedAt: initial.createdAt,
      },
    };
    let resolveReconciliation!: (value: LucidReminderReconciliationResult) => void;
    const pendingReconciliation = new Promise<LucidReminderReconciliationResult>((resolve) => {
      resolveReconciliation = resolve;
    });

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );
    mockSaveState.mockImplementation(async (_scope: string, next: LucidTrainerState) => {
      persistedState = next;
    });
    mockReconcileReminders.mockReturnValueOnce(pendingReconciliation);

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.state).not.toBeNull());

    await act(async () => {
      await result.current.completeProgramSession('mild', 'mild-session-1', 1, 7);
    });

    await act(async () => {
      resolveReconciliation({
        permission: 'granted',
        canAskAgain: false,
        scheduledIds: [],
        cancelledIds: [],
        unchangedOccurrenceIds: [],
        timeContextChanged: false,
      });
      await pendingReconciliation;
    });
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.state?.onboarding.notificationsPermission).toBe('granted');
    expect(result.current.state?.progress[0]?.completedExerciseIds).toContain('mild-session-1');
    expect(persistedState.onboarding.notificationsPermission).toBe('granted');
    expect(persistedState.progress[0]?.completedExerciseIds).toContain('mild-session-1');
    expect(mockSaveState).not.toHaveBeenCalled();
  });

  it('honors local nightly protections after reload and keeps them out of the sync queue', async () => {
    let persistedState = createInitialLucidTrainerState({ now: Date.now(), timeZone: 'UTC' }) as LucidTrainerState;
    persistedState.onboarding.audioSafetyAccepted = true;
    persistedState.preferences.cloudSyncEnabled = true;
    mockLoadState.mockImplementation(async () => ({ state: persistedState, source: 'stored' }));
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(async (_scope, updater) => {
      persistedState = await updater(persistedState);
      return persistedState;
    });
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.state).not.toBeNull());
    mockQueueMutation.mockClear();
    await act(async () => {
      await result.current.updateNightProtection('sleepIsFragile', true);
      await result.current.reload();
    });
    expect(result.current.state?.localNightProtection).toMatchObject({ sleepIsFragile: true });
    await act(async () => {
      await expect(result.current.startProgram('wbtb')).rejects.toThrow('fragile_sleep');
      await result.current.updateNightProtection('hearingConcern', true);
      await result.current.updateNightProtection('sleepIsFragile', false);
    });
    expect(persistedState.localNightProtection).toMatchObject({ sleepIsFragile: false, hearingConcern: true });
    await act(async () => {
      await expect(result.current.startProgram('wbtb')).rejects.toThrow('hearing_concern');
      await result.current.updateNightProtection('hearingConcern', false);
    });
    expect(persistedState.localNightProtection).toBeUndefined();
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('clears only nightly answers at the next local wake while the app stays mounted', async () => {
    jest.useFakeTimers({ now: Date.parse('2026-03-29T04:59:00Z') });
    try {
      let persisted = createInitialLucidTrainerState({ now: Date.now(), timeZone: 'Europe/Paris' }) as LucidTrainerState;
      persisted.onboarding.sleepSchedule = { bedtime: '22:30', wakeTime: '07:00', timeZone: 'Europe/Paris' };
      persisted.onboarding.wakeSensitivity = 'sensitive';
      persisted.localNightProtection = { wakeDate: '2026-03-29', sleepIsFragile: true, hearingConcern: true };
      mockLoadState.mockImplementation(async () => ({ state: persisted, source: 'stored' }));
      mockGetState.mockImplementation(async () => persisted);
      mockUpdateState.mockImplementation(async (_scope, updater) => {
        persisted = await updater(persisted);
        return persisted;
      });
      const { result, unmount } = renderHook(() => useLucidTrainer(), { wrapper });
      await waitFor(() => expect(result.current.state?.localNightProtection?.hearingConcern).toBe(true));
      await act(async () => { jest.advanceTimersByTime(60_000); });
      expect(result.current.state?.localNightProtection).toBeUndefined();
      expect(persisted.localNightProtection).toBeUndefined();
      expect(persisted.onboarding.wakeSensitivity).toBe('sensitive');
      unmount();
    } finally {
      jest.useRealTimers();
    }
  });

  it('persists audio safety consent independently of onboarding', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      onboarding: {
        ...initial.onboarding,
        status: 'completed',
        completedAt: initial.createdAt,
        audioSafetyAccepted: false,
      },
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.state).not.toBeNull());
    expect(result.current.state?.onboarding.audioSafetyAccepted).toBe(false);

    await act(async () => {
      await result.current.updateAudioSafetyConsent(true);
    });

    expect(result.current.state?.onboarding.audioSafetyAccepted).toBe(true);
    expect(persistedState.onboarding.audioSafetyAccepted).toBe(true);
    expect(persistedState.onboarding.status).toBe('completed');
  });

  it('rejects a future session at the context boundary', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      progress: [{
        ...createLucidProgramProgress('mild', initial.createdAt),
        status: 'active',
        currentDay: 1,
        updatedAt: initial.createdAt,
      }],
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(
        result.current.completeProgramSession('mild', 'mild-03', 3, 7)
      ).rejects.toThrow('Lucid session is locked');
    });
    expect(result.current.error).toBe('Lucid session is locked');
  });

  it('pauses a program with a monotonic updatedAt that outranks the current state', async () => {
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    const now = 1_700_000_000_000;
    const seeded: LucidTrainerState = {
      ...(result.current.state as LucidTrainerState),
      updatedAt: now + 50,
      progress: [{
        ...createLucidProgramProgress('mild', now),
        status: 'active',
        currentDay: 2,
        completedExerciseIds: ['mild-01'],
        startedAt: now,
        updatedAt: now + 40,
      }],
    };
    mockUpdateState.mockImplementation(async (_scope: string, updater: (current: LucidTrainerState) => LucidTrainerState) =>
      updater(seeded)
    );

    await act(async () => {
      await result.current.pauseProgram('mild');
    });

    const updater = mockUpdateState.mock.calls.at(-1)?.[1] as (current: LucidTrainerState) => LucidTrainerState;
    const next = updater(seeded);
    const paused = next.progress.find((item) => item.technique === 'mild');
    expect(paused).toMatchObject({
      status: 'paused',
      currentDay: 2,
      completedExerciseIds: ['mild-01'],
    });
    expect(paused?.updatedAt).toBeGreaterThan(Math.max(now, seeded.updatedAt, seeded.progress[0].updatedAt));
  });

  it('rejects starting or completing WBTB when the safety policy forbids it', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      progress: [{
        ...createLucidProgramProgress('wbtb', initial.createdAt),
        status: 'active',
        currentDay: 1,
        startedAt: initial.createdAt,
      }],
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await expect(result.current.startProgram('wbtb')).rejects.toThrow('audio_not_consented');
    });
    await act(async () => {
      await expect(
        result.current.completeProgramSession('wbtb', 'wbtb-01', 1, 7)
      ).rejects.toThrow('audio_not_consented');
    });

    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'wbtb'
    )).toEqual(expect.objectContaining({
      status: 'active',
      currentDay: 1,
      completedExerciseIds: [],
    }));
  });

  it('starts WBTB and still advances MILD when audio safety is the only missing night fact', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      onboarding: {
        ...initial.onboarding,
        audioSafetyAccepted: true,
      },
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.startProgram('wbtb');
    });
    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'wbtb'
    )).toEqual(expect.objectContaining({ status: 'active', technique: 'wbtb' }));

    await act(async () => {
      await result.current.startProgram('mild');
    });
    await act(async () => {
      await result.current.completeProgramSession('mild', 'mild-01', 1, 7);
    });

    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'mild'
    )).toEqual(expect.objectContaining({
      status: 'active',
      completedExerciseIds: ['mild-01'],
    }));
    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'wbtb'
    )).toEqual(expect.objectContaining({ status: 'paused', technique: 'wbtb' }));
  });

  it('does not create WBTB progress when reviewing a completed program under a blocking policy', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      progress: [{
        ...createLucidProgramProgress('wbtb', initial.createdAt),
        status: 'completed',
        currentDay: 7,
        completedExerciseIds: ['wbtb-01', 'wbtb-02', 'wbtb-03', 'wbtb-04', 'wbtb-05', 'wbtb-06', 'wbtb-07'],
        startedAt: initial.createdAt,
        completedAt: initial.createdAt,
      }],
    };

    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.startProgram('wbtb');
    });
    await act(async () => {
      await result.current.completeProgramSession('wbtb', 'wbtb-01', 1, 7);
    });

    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'wbtb'
    )).toEqual(expect.objectContaining({
      status: 'completed',
      currentDay: 7,
      completedAt: initial.createdAt,
    }));
  });

  it('still starts SSILD while WBTB is blocked by missing audio consent', async () => {
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(async () => {
      await result.current.startProgram('ssild');
    });

    expect(result.current.state?.progress.find(
      (item: LucidTrainerState['progress'][number]) => item.technique === 'ssild'
    )).toEqual(expect.objectContaining({ status: 'active', technique: 'ssild' }));
  });

  it('persists completed practice dates in the stored timezone, not the host calendar', async () => {
    const NOW = Date.UTC(2026, 7, 26, 12, 0, 0);
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW);
    try {
      const host = new Date(NOW);
      const hostLocalDate = `${host.getFullYear()}-${String(host.getMonth() + 1).padStart(2, '0')}-${String(host.getDate()).padStart(2, '0')}`;
      const utcDate = getLucidDateKeyInTimeZone(NOW, 'UTC');
      const preferenceDate = getLucidDateKeyInTimeZone(NOW, 'Pacific/Auckland');
      expect(utcDate).toBe('2026-08-26');
      expect(preferenceDate).toBe('2026-08-27');

      const initial = createInitialLucidTrainerState({
        now: NOW,
        timeZone: 'Pacific/Auckland',
      }) as LucidTrainerState;
      let persistedState: LucidTrainerState = {
        ...initial,
        progress: [
          {
            ...createLucidProgramProgress('mild', NOW),
            status: 'active',
            startedAt: NOW,
            updatedAt: NOW,
          },
        ],
      };
      mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
      mockGetState.mockImplementation(async () => persistedState);
      mockUpdateState.mockImplementation(
        async (
          _scope: string,
          updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
        ) => {
          persistedState = await updater(persistedState);
          return persistedState;
        }
      );

      const { result } = renderHook(() => useLucidTrainer(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      await act(async () => {
        await result.current.completeProgramSession('mild', 'mild-01', 1, 7);
      });

      const practiceDates = result.current.state?.progress.find(
        (item: LucidTrainerState['progress'][number]) => item.technique === 'mild'
      )?.practiceDates;
      expect(practiceDates).toEqual(['2026-08-27']);
      expect(practiceDates).not.toEqual([utcDate]);
      if (hostLocalDate !== preferenceDate) {
        expect(practiceDates).not.toEqual([hostLocalDate]);
      }
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('creates a morning capture with a deterministic auto-link and no invented technique', async () => {
    const NOW = Date.UTC(2026, 7, 27, 8, 0, 0);
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(NOW);
    try {
      const initial = createInitialLucidTrainerState({
        now: NOW,
        timeZone: 'UTC',
      }) as LucidTrainerState;
      let persistedState: LucidTrainerState = {
        ...initial,
        onboarding: { ...initial.onboarding, analyticsConsent: true, status: 'completed' },
        progress: [
          {
            ...createLucidProgramProgress('wbtb', NOW),
            status: 'active',
            practiceDates: ['2026-08-27'],
            startedAt: NOW,
            updatedAt: NOW,
          },
        ],
      };
      mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
      mockGetState.mockImplementation(async () => persistedState);
      mockUpdateState.mockImplementation(
        async (
          _scope: string,
          updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
        ) => {
          persistedState = await updater(persistedState);
          return persistedState;
        }
      );

      const { result } = renderHook(() => useLucidTrainer(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));

      let created: LucidTrainerState['experiments'][number] | undefined;
      await act(async () => {
        created = await result.current.addExperiment({
          technique: null,
          preparationMinutes: null,
          result: null,
          lucidityLevel: null,
          recallLevel: null,
          sleepQuality: null,
          factors: [],
          captureMode: 'write',
          recallText: '  fragments of a garden  ',
          cueOutcome: 'indeterminate',
        });
      });

      expect(created).toMatchObject({
        technique: null,
        captureMode: 'write',
        recallText: 'fragments of a garden',
        cueOutcome: 'indeterminate',
        techniqueAutoLink: {
          technique: 'wbtb',
          source: 'program_practice',
          practiceDate: '2026-08-27',
        },
      });
      expect(result.current.state?.experiments[0]).toEqual(created);
      expect(trackProductEvent).not.toHaveBeenCalled();

      const earlier = Date.UTC(2026, 7, 20, 7);
      await act(async () => {
        created = await result.current.addExperiment({
          technique: null, preparationMinutes: null, result: null, lucidityLevel: null, recallLevel: null, sleepQuality: null,
          factors: [], captureMode: 'write', recallText: 'kept from an earlier morning', cueOutcome: 'indeterminate', occurredAt: earlier,
        });
      });
      expect(created?.occurredAt).toBe(earlier);
      expect(created?.updatedAt).toBeGreaterThan(earlier);
      expect(created?.techniqueAutoLink).toBeUndefined();

      await act(async () => {
        await result.current.addExperiment({
          technique: 'mild',
          preparationMinutes: 10,
          result: 'pre_lucid',
          lucidityLevel: 2,
          recallLevel: 3,
          sleepQuality: 4,
          factors: [],
          captureMode: 'speak',
          recallText: 'typed after the voice stub',
          cueOutcome: 'heard_in_dream',
          voiceCapture: 'stub',
        });
      });
      expect(trackProductEvent).toHaveBeenCalledWith('lucid_training_completed', {
        technique: 'mild',
        phase: 'morning',
        outcome: 'completed',
        duration: 'under_5m',
      });

      let localNote: LucidExperiment | undefined;
      await act(async () => {
        localNote = await result.current.addExperiment({
          technique: null,
          preparationMinutes: null,
          result: null,
          lucidityLevel: null,
          recallLevel: null,
          sleepQuality: null,
          factors: [],
          captureMode: 'speak',
          cueOutcome: 'indeterminate',
          voiceCapture: 'local_note',
        });
      });
      expect(localNote).toMatchObject({
        captureMode: 'speak',
        voiceCapture: 'local_note',
      });
      expect(localNote?.recallText).toBeUndefined();
      expect(JSON.stringify(localNote)).not.toMatch(/mvn_|file:|audio\//);

      await act(async () => {
        await expect(
          result.current.addExperiment({
            technique: null,
            preparationMinutes: null,
            result: null,
            lucidityLevel: null,
            recallLevel: null,
            sleepQuality: null,
            factors: [],
            captureMode: 'write',
            recallText: '   ',
            cueOutcome: 'not_heard',
          })
        ).rejects.toThrow('Invalid Lucid experiment');
      });
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('persists only explicit dream-sign decisions and deletes them when source evidence disappears', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      preferences: { ...initial.preferences, cloudSyncEnabled: true },
    };
    mockDreams = [
      { id: 101, title: 'Mirror hallway', transcript: 'A mirror stood in the hallway.' },
      { id: 102, title: 'Mirror room', transcript: 'The same mirror appeared again.' },
    ];
    persistedState.experiments = mockDreams.map(dream => ({ id: String(dream.id), occurredAt: dream.id, updatedAt: dream.id, technique: null, preparationMinutes: null, result: null, lucidityLevel: null, recallLevel: null, sleepQuality: null, factors: [], recallText: dream.transcript, captureMode: 'write', cueOutcome: 'indeterminate' }));
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.activeDreamSigns).toEqual([]);
    const mirror = result.current.dreamSignCandidates.find(
      (item: { id: string; sourceDreamIds: string[] }) => item.id === 'sign:lucid:mirror'
    );
    expect(mirror?.sourceDreamIds).toEqual([lucidObservationSourceId('101', 101), lucidObservationSourceId('102', 102)]);

    await act(async () => {
      await result.current.saveDreamSignDecision({
        id: mirror!.id,
        decision: 'confirmed',
        customLabel: 'My mirror',
        sourceDreamIds: mirror!.sourceDreamIds,
      });
    });

    expect(persistedState.dreamSignDecisions).toEqual([
      expect.objectContaining({
        id: 'sign:lucid:mirror',
        decision: 'confirmed',
        customLabel: 'My mirror',
        sourceDreamIds: [lucidObservationSourceId('101', 101), lucidObservationSourceId('102', 102)],
      }),
    ]);
    expect(result.current.activeDreamSigns).toEqual([
      expect.objectContaining({ id: 'sign:lucid:mirror', label: 'My mirror' }),
    ]);
    expect(mockCreateMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'upsert',
        entity: expect.objectContaining({ entityType: 'dream_sign', entityKey: 'sign:lucid:mirror' }),
      })
    );

    mockCreateMutation.mockClear();
    mockQueueMutation.mockClear();
    await act(async () => { await result.current.deleteExperiment('102'); });

    await waitFor(() => expect(persistedState.dreamSignDecisions).toEqual([]));
    expect(result.current.activeDreamSigns).toEqual([]);
    expect(mockCreateMutation).toHaveBeenCalledWith(
      expect.objectContaining({
        operation: 'delete',
        entityType: 'dream_sign',
        entityKey: 'sign:lucid:mirror',
      })
    );
  });

  it('keeps unprefixed legacy rejected signs when reconsideration requests pending', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      preferences: { ...initial.preferences, cloudSyncEnabled: true },
      dreamSignDecisions: [
        {
          id: 'sign:mirror',
          decision: 'rejected',
          customLabel: 'Hallway mirror',
          sourceDreamIds: ['101', '102'],
          updatedAt: 1_705_000_000_000,
        },
      ],
    };
    mockDreams = [];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.dreamSignCandidates).toEqual([
      expect.objectContaining({
        id: 'sign:mirror',
        sourceDreamIds: ['101', '102'],
      }),
    ]);

    mockCreateMutation.mockClear();
    mockQueueMutation.mockClear();
    await act(async () => {
      await result.current.saveDreamSignDecision({
        id: 'sign:mirror',
        decision: 'pending',
        customLabel: 'Hallway mirror',
        sourceDreamIds: ['101', '102'],
      });
    });

    expect(persistedState.dreamSignDecisions).toEqual([
      expect.objectContaining({
        id: 'sign:mirror',
        decision: 'rejected',
        sourceDreamIds: ['101', '102'],
      }),
    ]);
    expect(result.current.dreamSignCandidates).toEqual([
      expect.objectContaining({ id: 'sign:mirror' }),
    ]);
    expect(mockCreateMutation).not.toHaveBeenCalled();
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('updates dream atlas preferences and queues a cloud upsert', async () => {
    const now = 1_720_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      preferences: { ...initial.preferences, cloudSyncEnabled: true },
      dreamSignDecisions: [
        {
          id: 'sign:mirror',
          decision: 'confirmed',
          sourceDreamIds: ['101', '102'],
          updatedAt: 1_705_000_000_000,
        },
      ],
    };
    mockDreams = [
      { id: 101, title: 'Mirror hallway', transcript: 'A mirror stood in the hallway.' },
      { id: 102, title: 'Mirror room', transcript: 'The same mirror appeared again.' },
    ];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    try {
      const { result } = renderHook(() => useLucidTrainer(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));
      await act(async () => {
        await Promise.resolve();
      });
      mockCreateMutation.mockClear();
      mockQueueMutation.mockClear();

      let saved: unknown;
      await act(async () => {
        saved = await result.current.updateDreamAtlasPreferences((current: {
          hidden: string[];
        }) => ({
          ...current,
          hidden: ['sign:mirror'],
        }));
      });

      expect(saved).toEqual({
        version: 1,
        renamed: {},
        hidden: ['sign:mirror'],
        merges: {},
        deleted: [],
      });
      expect(persistedState.dreamAtlas).toEqual({
        version: 1,
        renamed: {},
        hidden: ['sign:mirror'],
        merges: {},
        deleted: [],
        updatedAt: now,
      });
      expect(result.current.state?.dreamAtlas).toEqual(persistedState.dreamAtlas);
      expect(mockCreateMutation).toHaveBeenCalledWith(
        expect.objectContaining({
          operation: 'upsert',
          entity: expect.objectContaining({
            entityType: 'dream_atlas',
            entityKey: 'dream_atlas',
            value: persistedState.dreamAtlas,
          }),
        })
      );
      expect(mockQueueMutation).toHaveBeenCalled();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('does not queue a dream atlas mutation when the updater is a no-op', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      preferences: { ...initial.preferences, cloudSyncEnabled: true },
      dreamSignDecisions: [
        {
          id: 'sign:mirror',
          decision: 'confirmed',
          sourceDreamIds: ['101', '102'],
          updatedAt: 1_705_000_000_000,
        },
      ],
      dreamAtlas: {
        version: 1,
        renamed: {},
        hidden: ['sign:mirror'],
        merges: {},
        deleted: [],
        updatedAt: 1_710_000_000_000,
      },
    };
    mockDreams = [
      { id: 101, title: 'Mirror hallway', transcript: 'A mirror stood in the hallway.' },
      { id: 102, title: 'Mirror room', transcript: 'The same mirror appeared again.' },
    ];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    const before = persistedState;
    mockCreateMutation.mockClear();
    mockQueueMutation.mockClear();

    let saved: unknown;
    await act(async () => {
      saved = await result.current.updateDreamAtlasPreferences((current: unknown) => current);
    });

    expect(saved).toEqual({
      version: 1,
      renamed: {},
      hidden: ['sign:mirror'],
      merges: {},
      deleted: [],
    });
    expect(persistedState).toBe(before);
    expect(persistedState.dreamAtlas?.updatedAt).toBe(1_710_000_000_000);
    expect(mockCreateMutation).not.toHaveBeenCalled();
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('clears dream atlas preferences with an empty overlay upsert and leaves onboarding and preferences intact', async () => {
    const now = 1_730_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      onboarding: {
        ...initial.onboarding,
        status: 'completed',
        goal: 'improve_recall',
        experience: 'beginner',
        wakeSensitivity: 'not_sensitive',
        sleepScheduleConfirmed: true,
        completedAt: initial.createdAt,
      },
      preferences: { ...initial.preferences, cloudSyncEnabled: true, noctaliaLinkEnabled: true },
      dreamAtlas: {
        version: 1,
        renamed: { 'sign:marie': 'Marie' },
        hidden: ['sign:marie'],
        merges: {},
        deleted: ['sign:old'],
        updatedAt: 1_710_000_000_000,
      },
    };
    const onboardingBefore = persistedState.onboarding;
    const preferencesBefore = persistedState.preferences;
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    try {
      const { result } = renderHook(() => useLucidTrainer(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));
      mockCreateMutation.mockClear();
      mockQueueMutation.mockClear();

      await act(async () => {
        await result.current.clearDreamAtlasPreferences();
        await result.current.clearDreamAtlasPreferences();
      });

      const emptyOverlay = {
        version: 1,
        renamed: {},
        hidden: [],
        merges: {},
        deleted: [],
        updatedAt: now,
      };
      expect(persistedState.dreamAtlas).toEqual(emptyOverlay);
      expect(result.current.state?.dreamAtlas).toEqual(emptyOverlay);
      expect(persistedState.onboarding).toBe(onboardingBefore);
      expect(persistedState.preferences).toBe(preferencesBefore);
      expect(mockCreateMutation).toHaveBeenCalledTimes(2);
      expect(mockCreateMutation).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          operation: 'upsert',
          entity: expect.objectContaining({
            entityType: 'dream_atlas',
            entityKey: 'dream_atlas',
            value: emptyOverlay,
          }),
        })
      );
      expect(mockCreateMutation).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          operation: 'upsert',
          entity: expect.objectContaining({
            entityType: 'dream_atlas',
            entityKey: 'dream_atlas',
            value: emptyOverlay,
          }),
        })
      );
      expect(mockQueueMutation).toHaveBeenCalledTimes(2);
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('does not purge unavailable legacy atlas sources at startup', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    const overlay: LucidDreamAtlasOverlay = {
      version: 1,
      renamed: { 'sign:ghost': 'Ghost' },
      hidden: ['sign:ghost'],
      merges: { 'sign:ghost': 'sign:mirror' },
      deleted: ['sign:old'],
      updatedAt: 1_710_000_000_000,
    };
    let persistedState: LucidTrainerState = {
      ...initial,
      dreamAtlas: overlay,
    };
    mockDreams = [];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await Promise.resolve();
    });

    expect(persistedState.dreamAtlas).toEqual(overlay);
    expect(result.current.state?.dreamAtlas).toEqual(overlay);
    expect(mockCreateMutation).not.toHaveBeenCalled();
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('preserves legacy atlas overlays when Journal sources are unavailable', async () => {
    const now = 1_740_000_000_000;
    const nowSpy = jest.spyOn(Date, 'now').mockReturnValue(now);
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial,
      preferences: { ...initial.preferences, cloudSyncEnabled: true },
      dreamSignDecisions: [
        {
          id: 'sign:mirror',
          decision: 'confirmed',
          sourceDreamIds: ['101', '102'],
          updatedAt: 1_705_000_000_000,
        },
      ],
      dreamAtlas: {
        version: 1,
        renamed: { 'sign:mirror': 'My mirror', 'sign:ghost': 'Ghost' },
        hidden: ['sign:ghost', 'sign:mirror'],
        merges: { 'sign:ghost': 'sign:mirror' },
        deleted: ['sign:old'],
        updatedAt: 1_710_000_000_000,
      },
    };
    mockDreams = [
      { id: 101, title: 'Mirror hallway', transcript: 'A mirror stood in the hallway.' },
      { id: 102, title: 'Mirror room', transcript: 'The same mirror appeared again.' },
    ];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    try {
      const { result } = renderHook(() => useLucidTrainer(), { wrapper });
      await waitFor(() => expect(result.current.loading).toBe(false));
      expect(persistedState.dreamAtlas?.renamed).toEqual({ 'sign:mirror': 'My mirror', 'sign:ghost': 'Ghost' });
      expect(persistedState.dreamSignDecisions?.[0].sourceDreamIds).toEqual(['101', '102']);
      expect(mockCreateMutation).not.toHaveBeenCalled();
      expect(mockQueueMutation).not.toHaveBeenCalled();
    } finally {
      nowSpy.mockRestore();
    }
  });

  it('atomically removes orphaned local atlas preferences when deleting evidence without an atlas edit', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' }) as LucidTrainerState;
    const experiment: LucidExperiment = {
      id: 'atlas-first', occurredAt: initial.createdAt, updatedAt: initial.createdAt,
      technique: null, preparationMinutes: null, result: null, lucidityLevel: null,
      recallLevel: null, sleepQuality: null, factors: [], captureMode: 'write',
      recallText: 'A mirror appeared.', cueOutcome: 'indeterminate',
    };
    let persistedState: LucidTrainerState = {
      ...initial,
      preferences: { ...initial.preferences, cloudSyncEnabled: true },
      experiments: [experiment, { ...experiment, id: 'atlas-second', occurredAt: initial.createdAt + 1 }],
      dreamAtlas: {
        version: 1, updatedAt: initial.createdAt,
        renamed: { 'sign:lucid:mirror': 'Local mirror', 'sign:history': 'Historical mirror' },
        hidden: ['sign:lucid:mirror', 'sign:history'],
        merges: { 'sign:lucid:mirror': 'sign:old', 'sign:older': 'sign:lucid:mirror', 'sign:old': 'sign:oldest' },
        deleted: ['sign:lucid:deliberate_tombstone'],
      },
    };
    const writes: LucidTrainerState[] = [];
    mockLoadState.mockImplementation(async () => ({ state: persistedState, source: 'stored' }));
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(async (_scope: string, updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>) => {
      persistedState = await updater(persistedState);
      writes.push(persistedState);
      return persistedState;
    });
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(persistedState.dreamAtlas?.renamed['sign:lucid:mirror']).toBe('Local mirror');
    writes.length = 0;
    await act(async () => { await result.current.deleteExperiment('atlas-second'); });
    // The first durable deletion is already safe to export; no later effect or Atlas edit is needed.
    const deletedWrite = writes.find(state => state.experiments.length === 1)!;
    expect(deletedWrite.dreamAtlas).toMatchObject({
      renamed: { 'sign:history': 'Historical mirror' }, hidden: ['sign:history'],
      merges: { 'sign:old': 'sign:oldest' }, deleted: ['sign:lucid:deliberate_tombstone'],
    });
    expect(JSON.stringify(deletedWrite.dreamAtlas)).not.toContain('sign:lucid:mirror');
    expect(mockCreateMutation).toHaveBeenCalledWith(expect.objectContaining({
      operation: 'upsert', entity: expect.objectContaining({ entityType: 'dream_atlas', value: deletedWrite.dreamAtlas }),
    }));
    await act(async () => { await result.current.addExperiment({
      technique: null, preparationMinutes: null, result: null, lucidityLevel: null,
      recallLevel: null, sleepQuality: null, factors: [], captureMode: 'write',
      recallText: 'A mirror appeared again.', cueOutcome: 'indeterminate',
    }); });
    expect(result.current.dreamSignCandidates.some((candidate: { id: string }) => candidate.id === 'sign:lucid:mirror')).toBe(true);
    expect(persistedState.dreamAtlas?.renamed).toEqual({ 'sign:history': 'Historical mirror' });
    expect(persistedState.dreamAtlas?.hidden).toEqual(['sign:history']);
  });

  it('preserves supported atlas preferences and decisions beyond the display candidate limit', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' }) as LucidTrainerState;
    const recallText = Array.from({ length: 201 }, (_, index) => `token${String(index).padStart(3, '0')}`).join(' ');
    const experiments: LucidExperiment[] = [0, 1].map(index => ({
      id: `large-${index}`, occurredAt: initial.createdAt + index, updatedAt: initial.createdAt,
      technique: null, preparationMinutes: null, result: null, lucidityLevel: null,
      recallLevel: null, sleepQuality: null, factors: [], captureMode: 'write',
      recallText, cueOutcome: 'indeterminate',
    }));
    let persistedState: LucidTrainerState = {
      ...initial, experiments,
      dreamSignDecisions: [{ id: 'sign:lucid:token200', decision: 'confirmed', updatedAt: initial.createdAt,
        sourceDreamIds: experiments.map(item => lucidObservationSourceId(item.id, item.occurredAt)) }],
      dreamAtlas: { version: 1, updatedAt: initial.createdAt, renamed: { 'sign:lucid:token200': 'My sign' },
        hidden: ['sign:lucid:token200'], merges: {}, deleted: [] },
    };
    mockLoadState.mockImplementation(async () => ({ state: persistedState, source: 'stored' }));
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(async (_scope: string, updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>) => {
      persistedState = await updater(persistedState);
      return persistedState;
    });
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.dreamSignCandidates).toHaveLength(200);
    const extraction = jest.spyOn(dreamSignsModule, 'extractLucidDreamSignCandidates');
    try {
      await act(async () => { await result.current.updatePreferences({ theme: 'dark' }); });
      expect(extraction).not.toHaveBeenCalled();
    } finally {
      extraction.mockRestore();
    }
    await act(async () => { await result.current.deleteExperiment('missing-experiment'); });
    expect(persistedState.dreamSignDecisions).toHaveLength(1);
    expect(persistedState.dreamSignDecisions?.[0].id).toBe('sign:lucid:token200');
    expect(persistedState.dreamAtlas?.renamed).toEqual({ 'sign:lucid:token200': 'My sign' });
    expect(persistedState.dreamAtlas?.hidden).toEqual(['sign:lucid:token200']);
  });

  it('persists orphan cleanup before exposing loaded atlas data', async () => {
    const initial = createInitialLucidTrainerState({ now: 1_700_000_000_000, timeZone: 'UTC' }) as LucidTrainerState;
    let persistedState: LucidTrainerState = {
      ...initial, dreamAtlas: {
        version: 1, updatedAt: initial.createdAt, renamed: { 'sign:lucid:gone': 'Gone', 'sign:old': 'Old' },
        hidden: ['sign:lucid:gone'], merges: {}, deleted: [],
      },
    };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(async (_scope: string, updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>) => {
      persistedState = await updater(persistedState);
      return persistedState;
    });
    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.state?.dreamAtlas?.renamed).toEqual({ 'sign:old': 'Old' });
    expect(persistedState.dreamAtlas?.hidden).toEqual([]);
  });

  it('tolerates a missing dream atlas overlay without writing an empty equivalent', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    let persistedState = { ...initial } as LucidTrainerState;
    delete persistedState.dreamAtlas;
    mockDreams = [
      { id: 101, title: 'Mirror hallway', transcript: 'A mirror stood in the hallway.' },
      { id: 102, title: 'Mirror room', transcript: 'The same mirror appeared again.' },
    ];
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(persistedState.dreamAtlas).toBeUndefined();
    expect(result.current.state?.dreamAtlas).toBeUndefined();
    expect(mockCreateMutation).not.toHaveBeenCalled();
    expect(mockQueueMutation).not.toHaveBeenCalled();
  });

  it('unlinks local voice notes before deleting their experiment and aborts if unlinking fails', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    const experiment: LucidExperiment = {
      id: 'exp_morning_delete01',
      occurredAt: initial.createdAt,
      updatedAt: initial.createdAt,
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      captureMode: 'speak',
      cueOutcome: 'indeterminate',
      voiceCapture: 'local_note',
    };
    let persistedState: LucidTrainerState = {
      ...initial,
      experiments: [experiment],
    };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );
    mockUnlinkVoiceNotesFromExperiment.mockRejectedValueOnce(new Error('voice metadata unavailable'));

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    let deleteError: unknown;
    await act(async () => {
      try {
        await result.current.deleteExperiment(experiment.id);
      } catch (error) {
        deleteError = error;
      }
    });
    expect(deleteError).toEqual(new Error('voice metadata unavailable'));
    expect(persistedState.experiments).toEqual([experiment]);

    await act(async () => {
      await result.current.deleteExperiment(experiment.id);
    });
    expect(mockUnlinkVoiceNotesFromExperiment).toHaveBeenLastCalledWith(
      'user:user-1',
      experiment.id
    );
    expect(persistedState.experiments).toEqual([]);
  });

  it('turns a deleted local voice capture into an honest empty morning entry', async () => {
    const initial = createInitialLucidTrainerState({
      now: 1_700_000_000_000,
      timeZone: 'UTC',
    }) as LucidTrainerState;
    const experiment: LucidExperiment = {
      id: 'exp_morning_unlink01',
      occurredAt: initial.createdAt,
      updatedAt: initial.createdAt,
      technique: null,
      preparationMinutes: null,
      result: null,
      lucidityLevel: null,
      recallLevel: null,
      sleepQuality: null,
      factors: [],
      captureMode: 'speak',
      cueOutcome: 'indeterminate',
      voiceCapture: 'local_note',
    };
    let persistedState: LucidTrainerState = {
      ...initial,
      experiments: [experiment],
    };
    mockLoadState.mockResolvedValue({ state: persistedState, source: 'stored' });
    mockGetState.mockImplementation(async () => persistedState);
    mockUpdateState.mockImplementation(
      async (
        _scope: string,
        updater: (current: LucidTrainerState) => LucidTrainerState | Promise<LucidTrainerState>
      ) => {
        persistedState = await updater(persistedState);
        return persistedState;
      }
    );

    const { result } = renderHook(() => useLucidTrainer(), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));
    await act(async () => {
      await result.current.clearExperimentVoiceCapture(experiment.id);
    });

    expect(persistedState.experiments[0]).toMatchObject({
      id: experiment.id,
      captureMode: 'nothing_for_now',
    });
    expect(persistedState.experiments[0]).not.toHaveProperty('voiceCapture');
    expect(persistedState.experiments[0]).not.toHaveProperty('recallText');
  });

});
