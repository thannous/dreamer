/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockUpdateAudioSafetyConsent = jest.fn().mockResolvedValue(undefined);
const mockUpdateNightProtection = jest.fn();
const mockUpdatePreferences = jest.fn().mockResolvedValue(undefined);
const mockStartNight = jest.fn().mockResolvedValue(true);
const mockStopNight = jest.fn().mockResolvedValue(undefined);
const mockPreview = jest.fn().mockResolvedValue(undefined);

let mockAudioSafetyAccepted = false;
let mockWakeSensitive = false;
let mockWakeTime = '07:15';
let mockAmbiencePlaying = false;
let mockProtection = { sleepIsFragile: false, hearingConcern: false };
let mockNightPlan: { sessionId: string; soundId: string; cues: { startsAt: number }[] } | null = null;
function experiment(cueOutcome: string, index = 1) {
  return { id: `exp-${index}`, occurredAt: 1_700_000_000_000 + index, cueOutcome };
}
let mockExperiments: ReturnType<typeof experiment>[] = [];
let lastNightAudioParams: {
  policy?: { mode: string; allowNightSignals: boolean; reasons: string[] };
  experiments?: unknown;
  soundId?: unknown;
  timerMinutes?: number;
} | null = null;
const mockAmbiencePlay = jest.fn();
const mockAmbiencePause = jest.fn();
const mockAmbienceStop = jest.fn();

jest.mock('react-native', () => {
  const native = jest.requireActual('@/tests/react-native-stub');
  return {
    ...native,
    AccessibilityInfo: { announceForAccessibility: jest.fn() },
    Alert: { alert: jest.fn() },
    Pressable: ({
      accessibilityLabel,
      accessibilityRole,
      accessibilityState,
      children,
      disabled,
      onPress,
      testID,
    }: any) => (
      <button
        aria-checked={accessibilityState?.checked}
        aria-expanded={accessibilityState?.expanded}
        aria-label={accessibilityLabel}
        aria-selected={accessibilityState?.selected}
        data-testid={testID}
        disabled={disabled}
        onClick={onPress}
        role={accessibilityRole}
      >
        {typeof children === 'function' ? children({ pressed: false }) : children}
      </button>
    ),
    Text: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
    View: ({ accessibilityLabel, accessibilityRole, children, testID }: {
      accessibilityLabel?: string;
      accessibilityRole?: string;
      children?: React.ReactNode;
      testID?: string;
    }) => <div aria-label={accessibilityLabel} data-testid={testID} role={accessibilityRole}>{children}</div>,
  };
});

jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: () => null }));

jest.mock('expo-image', () => ({
  Image: () => <img alt="" />,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('expo-router', () => ({
  router: { push: jest.fn() },
}));

jest.mock('@/apps/lucid/core/theme', () => ({
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({
    accent: '#0e7a63',
    accentOn: '#0a6151',
    accentSoft: '#d8f2ea',
    amber: '#9a6200',
    amberSoft: '#FBEEDA',
    background: '#f2f6f6',
    backgroundDeep: '#e6eded',
    border: '#d4e0e0',
    borderInteractive: '#748889',
    danger: '#b42318',
    surface: '#ffffff',
    surfaceRaised: '#eaf1f1',
    text: '#132226',
    textSecondary: '#4f6467',
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'light' }),
}));

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => {
  const { getLucidContent } = jest.requireActual('@/apps/lucid/core/lib/content');
  const { getLucidNightWakeDate } = jest.requireActual('@/apps/lucid/core/lib/personalization');
  const schedule = () => ({ bedtime: '22:45', wakeTime: mockWakeTime, timeZone: 'Europe/Paris' });
  return {
    useLucidTrainer: () => ({
      state: {
        onboarding: {
          audioSafetyAccepted: mockAudioSafetyAccepted,
          sleepSchedule: schedule(),
          wakeSensitivity: mockWakeSensitive ? 'sensitive' : 'not_sensitive',
        },
        localNightProtection: { ...mockProtection, wakeDate: getLucidNightWakeDate(Date.now(), schedule()) },
        preferences: { audioVolume: 0.25, audioCuesEnabled: false },
        experiments: mockExperiments,
      },
      content: getLucidContent('en'),
      updateAudioSafetyConsent: mockUpdateAudioSafetyConsent,
      updateNightProtection: mockUpdateNightProtection,
      updatePreferences: mockUpdatePreferences,
    }),
  };
});

let mockAmbienceError: string | null = null;

jest.mock('@/shared/sleep-sounds/useSleepSoundPlayer', () => ({
  useSleepSoundPlayer: () => ({
    error: mockAmbienceError,
    hasStarted: mockAmbiencePlaying,
    isLoaded: mockAmbienceError === null,
    isPlaying: mockAmbiencePlaying,
    isBuffering: false,
    pause: mockAmbiencePause,
    play: mockAmbiencePlay,
    remainingSeconds: 1800,
    stop: mockAmbienceStop,
  }),
}));

let mockNow = Date.parse('2026-01-14T22:45:00+01:00');
jest.mock('@/apps/lucid/core/hooks/useLucidNow', () => ({ useLucidNow: () => mockNow }));

jest.mock('@/apps/lucid/core/hooks/useLucidNightAudio', () => ({
  useLucidNightAudio: (params: {
    policy?: { mode: string; allowNightSignals: boolean; reasons: string[] };
    experiments?: unknown;
    soundId?: unknown;
  }) => {
    lastNightAudioParams = params;
    return {
      error: null,
      isLoaded: true,
      isPlaying: false,
      isScheduling: false,
      plan: mockNightPlan,
      preview: mockPreview,
      remaining: { getSnapshot: () => 0, subscribe: () => () => {} },
      startNight: mockStartNight,
      stopNight: mockStopNight,
    };
  },
}));

jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  LUCID_TAB_BAR_INSET: 92,
  LucidScreen: ({ children, footer, testID }: { children: React.ReactNode; footer?: React.ReactNode; testID?: string }) => (
    <main data-testid={testID}>{children}{footer}</main>
  ),
  LucidCard: ({ children }: { children: React.ReactNode }) => <section>{children}</section>,
  LucidSectionHeader: ({ title }: { title: string }) => <h2>{title}</h2>,
  LucidIconTile: () => null,
  LucidButton: ({ disabled, disabledReason, label, onPress, testID }: {
    disabled?: boolean;
    disabledReason?: string;
    label: string;
    onPress: () => void;
    testID?: string;
  }) => (
    <div>
      <button data-testid={testID} disabled={disabled} onClick={onPress}>{label}</button>
      {disabled && disabledReason ? <span>{disabledReason}</span> : null}
    </div>
  ),
  LucidToggleRow: ({ description, disabled, onValueChange, testID, title, value }: {
    description?: string;
    disabled?: boolean;
    onValueChange: (value: boolean) => void;
    testID?: string;
    title: string;
    value: boolean;
  }) => (
    <button
      aria-label={title}
      aria-pressed={value}
      data-testid={testID}
      disabled={disabled}
      onClick={() => onValueChange(!value)}
    >
      {title}
      {description ? <span>{description}</span> : null}
    </button>
  ),
}));

const { default: LucidNightScreen } = require('@/apps/lucid/app/lucid/(tabs)/night');

describe('Lucid Trainer night audio safety', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAudioSafetyAccepted = false;
    mockWakeSensitive = false;
    mockWakeTime = '07:15';
    mockAmbiencePlaying = false;
    mockProtection = { sleepIsFragile: false, hearingConcern: false };
    mockUpdateNightProtection.mockImplementation(async (field: keyof typeof mockProtection, enabled: boolean) => {
      mockProtection[field] = enabled;
    });
    mockNightPlan = null;
    mockNow = Date.parse('2026-01-14T22:45:00+01:00');
    mockExperiments = [];
    lastNightAudioParams = null;
    mockUpdateAudioSafetyConsent.mockResolvedValue(undefined);
    mockUpdatePreferences.mockResolvedValue(undefined);
    mockStartNight.mockResolvedValue(true);
    mockAmbiencePlay.mockReset();
    mockAmbiencePause.mockReset();
    mockAmbienceStop.mockReset();
  });

  afterEach(cleanup);

  it('keeps night signals locked until audio safety is accepted on this screen', () => {
    render(<LucidNightScreen />);

    expect(screen.getByTestId('lucid-night-audio-safety').getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByText(/Still required:.*accept audio safety/)).not.toBeNull();
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('lucid-night-start'));
    expect(mockStartNight).not.toHaveBeenCalled();
  });

  it('shows the persisted sleep window before the audio preparation card', () => {
    render(<LucidNightScreen />);

    const sleepWindow = screen.getByTestId('lucid-night-sleep-window');
    const preparation = screen.getByText('Tonight’s preparation');

    expect(sleepWindow.getAttribute('aria-label')).toBe(
      'Sleep window. Bedtime: 22:45. Wake time: 07:15.',
    );
    expect(screen.getByText('22:45')).not.toBeNull();
    expect(screen.getByText('07:15')).not.toBeNull();
    expect(sleepWindow.compareDocumentPosition(preparation) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('persists audio safety consent from the night safety card', async () => {
    render(<LucidNightScreen />);

    fireEvent.click(screen.getByTestId('lucid-night-audio-safety'));

    await waitFor(() => expect(mockUpdateAudioSafetyConsent).toHaveBeenCalledWith(true));
  });

  it('keeps optional ambience and experimental cue behind a disclosure until asked', () => {
    render(<LucidNightScreen />);

    expect(screen.getByText('Set a quiet intention')).not.toBeNull();
    expect(screen.getByText('Audio safety')).not.toBeNull();
    expect(screen.queryByText('Soft rain')).toBeNull();
    expect(screen.queryByText('Prudent TLR volume')).toBeNull();

    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));

    expect(screen.getByText('Soft rain')).not.toBeNull();
    expect(screen.getByText('Prudent TLR volume')).not.toBeNull();
    expect(screen.getByRole('radio', { name: 'Soft rain' })).not.toBeNull();
  });

  it('computes one safety policy from persisted consent and current toggles', async () => {
    render(<LucidNightScreen />);
    expect(lastNightAudioParams?.policy).toEqual(
      expect.objectContaining({
        mode: 'nightFeaturesBlocked',
        allowNightSignals: false,
        reasons: ['audio_not_consented'],
      })
    );
    cleanup();

    mockAudioSafetyAccepted = true;
    render(<LucidNightScreen />);
    expect(lastNightAudioParams?.policy).toEqual(
      expect.objectContaining({
        mode: 'normal',
        allowNightSignals: true,
        allowWbtb: true,
        reasons: [],
      })
    );
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByTestId('lucid-night-fragile'));
    expect(mockUpdateNightProtection).toHaveBeenCalledWith('sleepIsFragile', true);
    await waitFor(() => expect((screen.getByTestId('lucid-night-fragile') as HTMLButtonElement).disabled).toBe(false));
    expect(lastNightAudioParams?.policy).toEqual(
      expect.objectContaining({
        mode: 'reducedIntensity',
        allowNightSignals: false,
        allowWbtb: false,
        nightSignalIntensity: 'blocked',
        reasons: ['fragile_sleep'],
      })
    );
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/Night cues will stay off tonight/)).not.toBeNull();
    expect(screen.queryByText(/uncheck/i)).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-night-start'));
    expect(mockStartNight).not.toHaveBeenCalled();
  });

  it('explains why identical historical sleep hours pause night cues and blocks the audio hook', () => {
    mockWakeTime = '22:45';
    mockAudioSafetyAccepted = true;
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    expect(screen.getByText(/Choose different bedtime and wake times/)).not.toBeNull();
    expect(lastNightAudioParams?.policy).toMatchObject({ allowNightSignals: false, allowWbtb: false });
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps habitual sensitivity active after consent and speaker confirmation', () => {
    mockWakeSensitive = true;
    mockAudioSafetyAccepted = true;
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    const habitual = screen.getByTestId('lucid-night-fragile') as HTMLButtonElement;
    expect(habitual.disabled).toBe(true);
    expect(habitual.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(habitual);
    expect(mockUpdateNightProtection).not.toHaveBeenCalled();
    expect(lastNightAudioParams?.policy).toMatchObject({ allowNightSignals: false, allowWbtb: false });
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    expect((screen.getByTestId('lucid-night-preview') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps the hearing protection across screen remounts without suggesting it be cleared', async () => {
    mockAudioSafetyAccepted = true;
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-hearing'));
    await waitFor(() => expect((screen.getByTestId('lucid-night-hearing') as HTMLButtonElement).disabled).toBe(false));
    cleanup();
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    expect(screen.getByText(/Night cues will stay off tonight/)).not.toBeNull();
    expect(screen.queryByText(/uncheck/i)).toBeNull();
    expect(lastNightAudioParams?.policy?.reasons).toEqual(['hearing_concern']);
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps cues off and reports a failed protection write', async () => {
    mockAudioSafetyAccepted = true;
    mockUpdateNightProtection.mockRejectedValueOnce(new Error('local write failed'));
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-fragile'));
    expect(await screen.findByText(/Could not save this choice/)).not.toBeNull();
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
  });

  it('keeps a single stop action with remaining time when the ambience panel is collapsed', () => {
    mockAmbiencePlaying = true;
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    expect(screen.getByTestId('lucid-night-ambience-stop')).toBeTruthy();
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    const stop = screen.getByTestId('lucid-night-ambience-stop');
    expect(stop.textContent).toContain('30:00 · Stop');
    fireEvent.click(stop);
    expect(mockAmbienceStop).toHaveBeenCalledTimes(1);
    expect(mockStopNight).not.toHaveBeenCalled();
  });

  it('enables shared audio only after notification scheduling succeeds', async () => {
    mockAudioSafetyAccepted = true;
    mockStartNight.mockResolvedValueOnce(false);
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-start'));
    await waitFor(() => expect(mockStartNight).toHaveBeenCalledTimes(1));
    expect(mockUpdatePreferences).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('lucid-night-start'));
    await waitFor(() => expect(mockUpdatePreferences).toHaveBeenCalledWith({ audioCuesEnabled: true }));
    expect(mockUpdatePreferences).toHaveBeenCalledTimes(1);
  });

  it('plans cues toward the usual wake time and follows an explicit duration', () => {
    mockAudioSafetyAccepted = true;
    render(<LucidNightScreen />);
    expect(lastNightAudioParams?.timerMinutes).toBe(510);
    expect(screen.getByText('Planned around 03:30 AM · 04:30 AM · 05:30 AM · 06:30 AM')).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    expect(screen.getByRole('radio', { name: 'Night window, Wake time 07:15' }).getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByTestId('lucid-night-timer-240'));
    expect(lastNightAudioParams?.timerMinutes).toBe(240);
    expect(screen.getByText('Planned around 01:00 AM · 02:00 AM')).not.toBeNull();
  });

  it('shows the scheduled times once signals are active', () => {
    mockAudioSafetyAccepted = true;
    mockNightPlan = { sessionId: 'lucid-night-1', soundId: 'chime', cues: [{ startsAt: Date.parse('2026-01-15T05:30:00+01:00') }] };
    render(<LucidNightScreen />);
    expect(screen.getByText('Planned around 05:30 AM')).not.toBeNull();
  });

  it('explains that the wake time is too close instead of failing at start', () => {
    mockAudioSafetyAccepted = true;
    mockNow = Date.parse('2026-01-15T06:00:00+01:00');
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/usual wake time is too close/)).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    fireEvent.click(screen.getByTestId('lucid-night-timer-240'));
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(false);
  });

  it('refuses a duration whose cues would fall in the first sleep, and says why', () => {
    mockAudioSafetyAccepted = true;
    mockNow = Date.parse('2026-01-14T20:45:00+01:00');
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    fireEvent.click(screen.getByTestId('lucid-night-timer-240'));
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/in your first sleep/)).not.toBeNull();
  });

  it('opens the bedtime training, and hides it when night cues are paused', () => {
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
    mockAudioSafetyAccepted = true;
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-training'));
    expect(router.push).toHaveBeenCalledWith('/lucid/signal-training');
    cleanup();
    mockWakeSensitive = true;
    render(<LucidNightScreen />);
    expect(screen.queryByTestId('lucid-night-training')).toBeNull();
    expect(screen.queryByTestId('lucid-night-cue-times')).toBeNull();
  });

  it('stops newly scheduled cues if their preference cannot be saved', async () => {
    mockAudioSafetyAccepted = true;
    mockUpdatePreferences.mockRejectedValueOnce(new Error('local write failed'));
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-start'));
    await waitFor(() => expect(mockStopNight).toHaveBeenCalledTimes(1));
  });

  it('does not policy-gate or paywall stop while a plan is still active', () => {
    mockAudioSafetyAccepted = true;
    mockNightPlan = { sessionId: 'lucid-night-1', soundId: 'chime', cues: [{ startsAt: Date.parse('2026-01-15T05:30:00+01:00') }] };
    render(<LucidNightScreen />);

    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-fragile'));

    const stop = screen.getByTestId('lucid-night-stop') as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    expect(screen.queryByTestId('lucid-night-start')).toBeNull();

    fireEvent.click(stop);
    expect(mockStopNight).toHaveBeenCalledTimes(1);
    expect(mockStartNight).not.toHaveBeenCalled();
  });
  it('plays local ambience without night-signal permission and never sends soundId to TLR', () => {
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));

    expect(lastNightAudioParams).toEqual(expect.objectContaining({ experiments: [] }));
    expect(lastNightAudioParams).not.toHaveProperty('soundId');
    expect((screen.getByTestId('lucid-night-start') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId('lucid-night-ambience-play'));
    expect(mockAmbiencePlay).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('lucid-night-ambience-stop'));
    expect(mockAmbienceStop).toHaveBeenCalledTimes(1);
    expect(mockStartNight).not.toHaveBeenCalled();
    expect(mockPreview).not.toHaveBeenCalled();
  });

  it('says when the ambience could not be downloaded and lets the play button retry', () => {
    mockAmbienceError = 'download_failed';
    try {
      render(<LucidNightScreen />);
      fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));

      const play = screen.getByTestId('lucid-night-ambience-play') as HTMLButtonElement;
      expect(play.disabled).toBe(false);
      expect(play.textContent).toContain('Try again');
      expect(screen.getByText(/This sound could not be downloaded\./)).toBeTruthy();
      fireEvent.click(play);
      expect(mockAmbiencePlay).toHaveBeenCalledTimes(1);
    } finally {
      mockAmbienceError = null;
    }
  });

  it('describes the fixed 1.2s experimental cue and keeps the no-REM warning after calibration', () => {
    mockAudioSafetyAccepted = true;
    mockExperiments = [experiment('heard_woke')];
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));

    expect(screen.getByText(/TLR is experimental/)).not.toBeNull();
    expect(screen.getByText(/cannot detect REM in real time/)).not.toBeNull();
    expect(screen.getByText('After one signal wake, tonight stays at two very-low cues.')).not.toBeNull();
    expect(screen.getByText('Tonight’s cue volume is limited to 15%.')).not.toBeNull();
    expect(screen.getByText('Experimental TLR cue')).not.toBeNull();
    expect(screen.getByTestId('lucid-night-preview').textContent).toContain('Preview 1.2-second cue');
    expect(screen.queryByText(/7 seconds/)).toBeNull();
    expect(lastNightAudioParams?.experiments).toEqual([experiment('heard_woke')]);
  });

  it('suspends preview and start after two heard_woke cues while Stop stays available', () => {
    mockAudioSafetyAccepted = true;
    mockNightPlan = null;
    mockExperiments = [experiment('heard_woke', 1), experiment('heard_woke', 2)];
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-speaker'));
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));

    expect(screen.getByText(/TLR is experimental/)).not.toBeNull();
    expect(screen.getByText(/cannot detect REM in real time/)).not.toBeNull();
    expect(
      screen.getByText('After two signal wakes in the last seven check-ins, TLR stays paused.')
    ).not.toBeNull();
    const preview = screen.getByTestId('lucid-night-preview') as HTMLButtonElement;
    const start = screen.getByTestId('lucid-night-start') as HTMLButtonElement;
    expect(preview.disabled).toBe(true);
    expect(start.disabled).toBe(true);
    fireEvent.click(preview);
    fireEvent.click(start);
    expect(mockPreview).not.toHaveBeenCalled();
    expect(mockStartNight).not.toHaveBeenCalled();
    cleanup();

    mockNightPlan = { sessionId: 'lucid-night-1', soundId: 'chime', cues: [{ startsAt: Date.parse('2026-01-15T05:30:00+01:00') }] };
    render(<LucidNightScreen />);
    fireEvent.click(screen.getByTestId('lucid-night-signals-toggle'));
    expect(screen.getByText(/TLR is experimental/)).not.toBeNull();
    expect(screen.queryByTestId('lucid-night-start')).toBeNull();
    const stop = screen.getByTestId('lucid-night-stop') as HTMLButtonElement;
    expect(stop.disabled).toBe(false);
    fireEvent.click(stop);
    expect(mockStopNight).toHaveBeenCalledTimes(1);
  });
});
