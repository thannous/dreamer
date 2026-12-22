/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { LucidNightProtection } from '@/apps/lucid/core/lib/model';
import { getLucidNightWakeDate } from '@/apps/lucid/core/lib/personalization';
import { evaluateLucidSafetyPolicyFromState } from '@/apps/lucid/core/lib/safety';

const mockPush = jest.fn();
const mockSetThemePreference = jest.fn();
const mockUpdatePreferences = jest.fn();
const mockUpdateAnalyticsConsent = jest.fn();
const mockSyncNow = jest.fn();
const mockReload = jest.fn();
const mockCancelCues = jest.fn(async () => [] as string[]);
jest.mock('@/apps/lucid/core/services/notifications', () => ({
  cancelLucidNightCues: () => mockCancelCues(),
}));
const mockUpdateLucidTrainerState = jest.fn();
const mockQueueMutation = jest.fn();
const mockCreateMutation = jest.fn((input) => input);
let mockUser: { id: string; email: string } | null = null;
let mockSyncStatus = 'local';
let mockLastSyncResult: {
  outcome: string;
  attempted: number;
  acknowledged: number;
  failed: number;
  conflicts: number;
  blocked: number;
  pending: number;
} | null = null;

const mockState = {
  schemaVersion: 1,
  createdAt: 1,
  updatedAt: 1,
  localNightProtection: undefined as LucidNightProtection | undefined,
  onboarding: {
    status: 'completed',
    goal: 'first_lucid_dream',
    experience: 'beginner',
    weeklyTarget: 3,
    wakeSensitivity: 'not_sensitive',
    sleepSchedule: { bedtime: '22:30', wakeTime: '07:00', timeZone: 'Europe/Paris' },
    notificationsPermission: 'granted',
    notificationsExplained: true,
    audioSafetyAccepted: true,
    analyticsConsent: false,
    accessibility: {
      reduceMotion: false,
      largerText: false,
      screenReaderOptimized: false,
    },
    completedAt: 1,
    updatedAt: 1,
  },
  preferences: {
    locale: 'en',
    theme: 'system',
    cloudSyncEnabled: false,
    noctaliaLinkEnabled: false,
    notificationsEnabled: true,
    realityCheckRemindersPerDay: 3,
    mindfulPauseReminderAnchors: ['transition'],
    audioCuesEnabled: false,
    audioVolume: 0.25,
    timeZone: 'Europe/Paris',
    updatedAt: 1,
  },
  progress: [],
  experiments: [],
  realityChecks: [],
  weeklyReviews: [],
};

jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));

jest.mock('expo-router', () => ({
  router: { push: mockPush },
}));

jest.mock('@/apps/lucid/core/theme', () => ({
  // Les échelles sont des constantes pures : aucune raison de les simuler, et
  // les simuler faisait planter les StyleSheet.create qui les lisent au chargement.
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({
    accent: '#7654d4',
    accentSoft: '#eee8ff',
    accentStrong: '#7654d4',
    amber: '#9a6200',
    background: '#fff',
    backgroundDeep: '#fff',
    border: '#ccc',
    cyan: '#087f8c',
    danger: '#b42318',
    surface: '#fff',
    surfaceMuted: '#eee',
    surfaceRaised: '#f4f4f4',
    text: '#111',
    textMuted: '#777',
    textSecondary: '#555',
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {},
    mode: 'light',
    preference: 'auto',
    setPreference: mockSetThemePreference,
  }),
}));

jest.mock('@/shared/auth/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => {
  const { getLucidContent } = jest.requireActual('@/apps/lucid/core/lib/content');
  return {
    useLucidTrainer: () => ({
      state: mockState,
      content: getLucidContent('en'),
      updatePreferences: mockUpdatePreferences,
      updateAnalyticsConsent: mockUpdateAnalyticsConsent,
      userScope: 'guest',
      syncStatus: mockSyncStatus,
      lastSyncResult: mockLastSyncResult,
      syncNow: mockSyncNow,
      reload: mockReload,
    }),
  };
});

jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  // Primitives ajoutées par C4 : le double doit suivre le composant, sinon
  // l'écran rend `undefined` et la suite tombe sur « Element type is invalid ».
  LucidIconTile: () => null,
  LucidOverline: ({ text }: { text: string }) => <span>{text}</span>,
  LucidScreen: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <main data-testid={testID}>{children}</main>
  ),
  LucidCard: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  LucidPill: ({ label }: { label: string }) => <span>{label}</span>,
  LucidSectionHeader: ({ title, caption }: { title: string; caption?: string }) => (
    <header><h2>{title}</h2>{caption ? <p>{caption}</p> : null}</header>
  ),
  LucidButton: ({ label, onPress, disabled, testID }: {
    label: string;
    onPress: () => void;
    disabled?: boolean;
    testID?: string;
  }) => <button data-testid={testID} disabled={disabled} onClick={onPress}>{label}</button>,
  LucidToggleRow: ({ title, value, onValueChange, disabled, description, testID }: {
    title: string;
    value: boolean;
    onValueChange: (value: boolean) => void;
    disabled?: boolean;
    description?: string;
    testID?: string;
  }) => (
    <>
      <button aria-pressed={value} data-testid={testID} disabled={disabled} onClick={() => onValueChange(!value)}>{title}</button>
      {description ? <span>{description}</span> : null}
    </>
  ),
}));

jest.mock('@/apps/lucid/core/services/storage', () => ({
  updateLucidTrainerState: (...args: unknown[]) => mockUpdateLucidTrainerState(...args),
}));

jest.mock('@/apps/lucid/core/services/sync', () => ({
  createLucidTrainerMutation: (input: unknown) => mockCreateMutation(input),
  queueLucidTrainerMutation: (mutation: unknown) => mockQueueMutation(mutation),
}));

const { default: LucidSettingsScreen } = require('@/apps/lucid/app/lucid/(tabs)/settings');

describe('Lucid Trainer settings', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSetThemePreference.mockResolvedValue(undefined);
    mockUpdatePreferences.mockResolvedValue(undefined);
    mockUpdateAnalyticsConsent.mockResolvedValue(undefined);
    mockSyncNow.mockResolvedValue(null);
    mockReload.mockResolvedValue(undefined);
    mockQueueMutation.mockResolvedValue([]);
    mockUpdateLucidTrainerState.mockImplementation(async (_scope, updater) => updater(mockState));
    mockUser = null;
    mockSyncStatus = 'local';
    mockLastSyncResult = null;
    mockState.onboarding.weeklyTarget = 3;
    mockState.onboarding.wakeSensitivity = 'not_sensitive';
    mockState.localNightProtection = undefined;
    mockState.onboarding.goal = 'first_lucid_dream';
    mockState.onboarding.experience = 'beginner';
    mockState.preferences.notificationsEnabled = true;
    mockState.preferences.realityCheckRemindersPerDay = 3;
    mockState.preferences.mindfulPauseReminderAnchors = ['transition'];
  });

  afterEach(cleanup);

  it('keeps account management inside the Lucid shell', () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByTestId('lucid-settings-account'));
    fireEvent.click(screen.getByRole('button', { name: 'Open account controls' }));

    expect(mockPush).toHaveBeenCalledWith('/lucid/account');
  });

  it('keeps the unsold Plus plan and the Apple Health prototype out of resources', () => {
    render(<LucidSettingsScreen />);
    fireEvent.click(screen.getByTestId('lucid-settings-resources'));
    for (const label of ['Permissions', 'Science and limits', 'Privacy', 'Data management', 'About']) {
      expect(screen.getByRole('button', { name: label })).not.toBeNull();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Help' }));
    expect(mockPush).toHaveBeenCalledWith('/lucid/help');
    expect(screen.queryByRole('button', { name: 'Apple Health sleep import' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Subscription' })).toBeNull();
  });

  it('applies and persists an explicit appearance choice', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByTestId('lucid-theme-dark'));

    await waitFor(() => {
      expect(mockSetThemePreference).toHaveBeenCalledWith('dark');
      expect(mockUpdatePreferences).toHaveBeenCalledWith({ theme: 'dark' });
    });
  });

  it('updates reminder frequency through an accessible button', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByTestId('lucid-reminders-increase'));

    await waitFor(() => {
      expect(mockUpdatePreferences).toHaveBeenCalledWith({
        realityCheckRemindersPerDay: 4,
      });
    });
  });

  it('persists configurable pause anchors without changing reminder windows', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByTestId('lucid-reminder-anchor-emotion'));

    await waitFor(() => {
      expect(mockUpdatePreferences).toHaveBeenCalledWith({
        mindfulPauseReminderAnchors: ['transition', 'emotion'],
      });
    });
    expect(mockUpdatePreferences).not.toHaveBeenCalledWith(
      expect.objectContaining({ realityCheckRemindersPerDay: expect.anything() })
    );
  });

  it('disables notifications immediately without changing reminder count', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Training notifications' }));

    await waitFor(() => {
      expect(mockUpdatePreferences).toHaveBeenCalledWith({ notificationsEnabled: false });
    });
    expect(mockUpdatePreferences).not.toHaveBeenCalledWith(
      expect.objectContaining({ realityCheckRemindersPerDay: expect.anything() })
    );
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('opens permissions when enabling notifications', () => {
    mockState.preferences.notificationsEnabled = false;
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByRole('button', { name: 'Training notifications' }));

    expect(mockPush).toHaveBeenCalledWith('/lucid/permissions');
    expect(mockUpdatePreferences).not.toHaveBeenCalled();
  });

  it('moves the weekly target only through the persisted 2/3/5/7 choices', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByTestId('lucid-weekly-increase'));

    await waitFor(() => expect(mockUpdateLucidTrainerState).toHaveBeenCalled());
    const updater = mockUpdateLucidTrainerState.mock.calls[0][1];
    expect(updater(mockState).onboarding.weeklyTarget).toBe(5);
  });

  it('keeps the onboarding horizon and starting point visible and editable', async () => {
    render(<LucidSettingsScreen />);

    expect(screen.queryByTestId('lucid-settings-goal-improve_recall')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-settings-journey'));

    fireEvent.click(screen.getByTestId('lucid-settings-goal-improve_recall'));
    await waitFor(() => expect(mockUpdateLucidTrainerState).toHaveBeenCalledTimes(1));
    const goalUpdater = mockUpdateLucidTrainerState.mock.calls[0][1];
    expect(goalUpdater(mockState).onboarding.goal).toBe('improve_recall');

    // The choices stay disabled until the first save settles; a tap before that is ignored.
    await waitFor(() => expect((screen.getByTestId('lucid-settings-experience-experienced') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByTestId('lucid-settings-experience-experienced'));
    await waitFor(() => expect(mockUpdateLucidTrainerState).toHaveBeenCalledTimes(2));
    const experienceUpdater = mockUpdateLucidTrainerState.mock.calls[1][1];
    expect(experienceUpdater(mockState).onboarding.experience).toBe('experienced');
  });

  it('allows sleep sensitivity to be set after onboarding without changing sleep hours', async () => {
    render(<LucidSettingsScreen />);
    const toggle = screen.getByRole('button', { name: 'My sleep is usually sensitive' });
    expect(toggle.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(toggle);
    await waitFor(() => expect(mockReload).toHaveBeenCalled());
    const next = mockUpdateLucidTrainerState.mock.calls[0][1](mockState);
    expect(mockCancelCues).toHaveBeenCalledTimes(1);
    expect(next.onboarding.wakeSensitivity).toBe('sensitive');
    expect(next.onboarding.sleepSchedule).toEqual(mockState.onboarding.sleepSchedule);
    expect(evaluateLucidSafetyPolicyFromState(next)).toMatchObject({ allowWbtb: false, allowNightSignals: false });
  });

  it('warns when an existing system cue cannot be stopped and lets the user retry from Settings', async () => {
    mockCancelCues.mockRejectedValueOnce(new Error('unavailable'));
    render(<LucidSettingsScreen />);
    const toggle = screen.getByTestId('lucid-settings-wake-sensitivity');
    fireEvent.click(toggle);
    expect(await screen.findByText(/The cues may still be active/)).toBeTruthy();
    expect(mockUpdateLucidTrainerState).not.toHaveBeenCalled();
    fireEvent.click(toggle);
    await waitFor(() => expect(mockReload).toHaveBeenCalled());
    expect(mockCancelCues).toHaveBeenCalledTimes(2);
  });

  it('removes only habitual sensitivity, leaving tonight’s protection active until wake-up', async () => {
    mockState.onboarding.wakeSensitivity = 'sensitive';
    mockState.localNightProtection = {
      sleepIsFragile: true,
      hearingConcern: false,
      wakeDate: getLucidNightWakeDate(Date.now(), mockState.onboarding.sleepSchedule),
    };
    render(<LucidSettingsScreen />);
    const toggle = screen.getByTestId('lucid-settings-wake-sensitivity');
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText(/Night cues will stay off tonight/)).toBeTruthy();
    fireEvent.click(toggle);
    await waitFor(() => expect(mockReload).toHaveBeenCalled());
    const next = mockUpdateLucidTrainerState.mock.calls[0][1](mockState);
    expect(next.onboarding.wakeSensitivity).toBe('not_sensitive');
    expect(next.localNightProtection).toEqual(mockState.localNightProtection);
    expect(evaluateLucidSafetyPolicyFromState(next)).toMatchObject({ allowWbtb: false, allowNightSignals: false });
    expect(evaluateLucidSafetyPolicyFromState({ ...next, localNightProtection: undefined })).toMatchObject({
      allowWbtb: true, allowNightSignals: true,
    });
  });

  it('rejects equal sleep times before changing the schedule', () => {
    render(<LucidSettingsScreen />);
    fireEvent.change(screen.getByTestId('lucid-bedtime-input'), { target: { value: '07:00' } });
    const save = screen.getByTestId('lucid-save-schedule') as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(save);
    expect(mockUpdateLucidTrainerState).not.toHaveBeenCalled();
  });

  it('validates and persists the sleep window without changing the journal', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.change(screen.getByTestId('lucid-bedtime-input'), {
      target: { value: '23:15' },
    });
    fireEvent.change(screen.getByTestId('lucid-wake-input'), {
      target: { value: '07:30' },
    });
    fireEvent.click(screen.getByTestId('lucid-save-schedule'));

    await waitFor(() => expect(mockUpdateLucidTrainerState).toHaveBeenCalled());
    const updater = mockUpdateLucidTrainerState.mock.calls[0][1];
    const next = updater(mockState);
    expect(next.onboarding.sleepSchedule).toEqual({
      bedtime: '23:15',
      wakeTime: '07:30',
      timeZone: 'Europe/Paris',
    });
    expect(next.preferences.timeZone).toBe('Europe/Paris');
  });

  it('stops the cues timed on the previous wake time before saving a new one', async () => {
    mockCancelCues.mockResolvedValueOnce(['cue-1']);
    render(<LucidSettingsScreen />);
    fireEvent.click(screen.getByTestId('lucid-save-schedule'));
    await waitFor(() => expect(mockUpdateLucidTrainerState).toHaveBeenCalledTimes(1));
    expect(mockCancelCues).not.toHaveBeenCalled();
    await waitFor(() => expect((screen.getByTestId('lucid-save-schedule') as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByTestId('lucid-wake-input'), { target: { value: '05:30' } });
    fireEvent.click(screen.getByTestId('lucid-save-schedule'));
    expect(await screen.findByText(/the scheduled cues were stopped/)).toBeTruthy();
    expect(mockCancelCues).toHaveBeenCalledTimes(1);
    expect(mockUpdateLucidTrainerState).toHaveBeenCalledTimes(2);
  });

  it('keeps the previous hours when the scheduled cues cannot be stopped', async () => {
    mockCancelCues.mockRejectedValueOnce(new Error('unavailable'));
    render(<LucidSettingsScreen />);
    fireEvent.change(screen.getByTestId('lucid-wake-input'), { target: { value: '05:30' } });
    fireEvent.click(screen.getByTestId('lucid-save-schedule'));
    expect(await screen.findByText(/The cues may still be active/)).toBeTruthy();
    expect(mockUpdateLucidTrainerState).not.toHaveBeenCalled();
  });

  it('persists the reduce-motion choice in onboarding accessibility state', async () => {
    render(<LucidSettingsScreen />);

    fireEvent.click(screen.getByTestId('lucid-settings-accessibility'));
    fireEvent.click(screen.getByRole('button', { name: 'Reduce motion' }));

    await waitFor(() => expect(mockUpdateLucidTrainerState).toHaveBeenCalled());
    const updater = mockUpdateLucidTrainerState.mock.calls[0][1];
    const next = updater(mockState);
    expect(next.onboarding.accessibility).toEqual({
      reduceMotion: true,
      largerText: false,
      screenReaderOptimized: false,
    });
  });

  it('shows recoverable sync details and retries without hiding local state', async () => {
    mockUser = { id: 'user-1', email: 'user@example.com' };
    mockSyncStatus = 'error';
    mockLastSyncResult = {
      outcome: 'completed',
      attempted: 4,
      acknowledged: 1,
      failed: 1,
      conflicts: 1,
      blocked: 0,
      pending: 2,
    };
    render(<LucidSettingsScreen />);

    expect(screen.getByText('Sync needs attention')).toBeTruthy();
    fireEvent.click(screen.getByTestId('lucid-settings-sync'));
    expect(screen.getByText(/1 conflicts · 1 failed · 0 blocked · 2 pending/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('lucid-sync-retry'));

    await waitFor(() => expect(mockSyncNow).toHaveBeenCalled());
  });

  it('keeps the daily controls immediate and reveals secondary controls on demand', () => {
    render(<LucidSettingsScreen />);

    expect(screen.getByTestId('lucid-theme-dynamic')).toBeTruthy();
    expect(screen.getByTestId('lucid-weekly-increase')).toBeTruthy();
    expect(screen.getByTestId('lucid-reminders-increase')).toBeTruthy();
    expect(screen.getByTestId('lucid-bedtime-input')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Reduce motion' })).toBeNull();

    fireEvent.click(screen.getByTestId('lucid-settings-accessibility'));

    expect(screen.getByRole('button', { name: 'Reduce motion' })).toBeTruthy();
  });

  it('marks reality-check reminders as paused while training notifications are off', () => {
    mockState.preferences.notificationsEnabled = false;
    render(<LucidSettingsScreen />);

    expect(screen.getByTestId('lucid-reminders-summary').textContent).toContain('3 per day · paused');
    mockState.preferences.notificationsEnabled = true;
  });
});
