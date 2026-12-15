/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Platform } from 'react-native';

const mockPush = jest.fn();
let mockProgress: {
  technique: 'mild';
  status: 'active' | 'paused';
  currentDay: number;
  completedExerciseIds: string[];
}[] = [];
let mockNow = Date.UTC(2026, 7, 24, 12, 0);
let mockExperiments: {
  id: string;
  occurredAt: number;
  updatedAt: number;
  captureMode?: 'speak' | 'write' | 'nothing_for_now';
  recallText?: string;
  recallLevel?: number | null;
  result?: 'none' | 'pre_lucid' | 'lucid' | null;
  sleepQuality?: number | null;
  factors?: string[];
  cueOutcome?: 'not_heard' | 'heard_in_dream' | 'heard_woke' | 'indeterminate' | null;
  voiceCapture?: 'stub' | 'permission_denied' | 'unavailable' | 'local_note';
}[] = [];
let mockOnboarding: {
  goal: 'improve_recall' | 'first_lucid_dream' | 'more_frequent_lucidity' | 'stabilize_lucidity';
  experience: 'beginner' | 'occasional' | 'experienced';
  weeklyTarget: number;
  wakeSensitivity?: 'sensitive' | 'not_sensitive';
  audioSafetyAccepted: boolean;
  sleepSchedule: { bedtime: string; wakeTime: string; timeZone: string };
} = {
  goal: 'improve_recall',
  experience: 'beginner',
  weeklyTarget: 3,
  audioSafetyAccepted: true,
  sleepSchedule: { bedtime: '22:30', wakeTime: '07:00', timeZone: 'UTC' },
};

jest.mock('expo-router', () => ({ router: { push: mockPush } }));

jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: () => <span aria-hidden="true" /> }));

jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }));

jest.mock('expo-image', () => ({
  Image: ({ testID }: { testID: string }) => <img alt="" data-testid={testID} />,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('react-native', () => {
  const native = jest.requireActual('@/tests/react-native-stub');
  return {
    ...native,
    StyleSheet: {
      ...native.StyleSheet,
      hairlineWidth: 1,
    },
    Text: ({ children, testID }: { children?: React.ReactNode; testID?: string }) => (
      <span data-testid={testID}>{children}</span>
    ),
    View: ({
      accessibilityLabel,
      accessibilityRole,
      accessibilityValue,
      children,
      testID,
    }: {
      accessibilityLabel?: string;
      accessibilityRole?: string;
      accessibilityValue?: { max?: number; min?: number; now?: number; text?: string };
      children?: React.ReactNode;
      testID?: string;
    }) => (
      <div
        aria-label={accessibilityLabel}
        aria-valuemax={accessibilityValue?.max}
        aria-valuemin={accessibilityValue?.min}
        aria-valuenow={accessibilityValue?.now}
        aria-valuetext={accessibilityValue?.text}
        data-testid={testID}
        role={accessibilityRole}
      >
        {children}
      </div>
    ),
  };
});

jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  LUCID_TAB_BAR_INSET: 92,
  LucidScreen: ({ children, testID }: { children: React.ReactNode; testID?: string }) => (
    <main data-testid={testID}>{children}</main>
  ),
}));

jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({
    accessibilityLabel,
    accessibilityState,
    children,
    onPress,
    testID,
  }: {
    accessibilityLabel: string;
    accessibilityState?: { expanded?: boolean };
    children: React.ReactNode;
    onPress: () => void;
    testID?: string;
  }) => (
    <button
      aria-expanded={accessibilityState?.expanded}
      aria-label={accessibilityLabel}
      data-testid={testID}
      onClick={onPress}
    >
      {children}
    </button>
  ),
  Reveal: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'dark' }),
}));

jest.mock('@/apps/lucid/core/hooks/useLucidNow', () => ({
  useLucidNow: () => mockNow,
}));

let mockRealityChecks: { id: string; occurredAt: number }[] = [];
let mockPreferences: { notificationsEnabled?: boolean; timeZone?: string } | undefined;

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => {
  const { getLucidContent } = jest.requireActual('@/apps/lucid/core/lib/content');
  return {
    useLucidTrainer: () => ({
      state: {
        onboarding: mockOnboarding,
        progress: mockProgress,
        experiments: mockExperiments,
        realityChecks: mockRealityChecks,
        ...(mockPreferences ? { preferences: mockPreferences } : {}),
      },
      content: getLucidContent('fr'),
    }),
  };
});

const { default: LucidTodayScreen } = require('@/apps/lucid/app/lucid/(tabs)/index');

function rememberedExperiments() {
  return [
    { id: 'a', occurredAt: 1, updatedAt: 1, recallText: 'hallway', recallLevel: 3, result: 'pre_lucid' as const },
    { id: 'b', occurredAt: 2, updatedAt: 2, recallText: 'garden', recallLevel: 4, result: 'lucid' as const },
  ];
}

function usePracticeOnboarding() {
  mockOnboarding = {
    ...mockOnboarding,
    goal: 'first_lucid_dream',
    experience: 'occasional',
  };
  mockExperiments = rememberedExperiments();
}


describe('Lucid Trainer today screen', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
    mockProgress = [];
    mockExperiments = [];
    mockRealityChecks = [];
    mockPreferences = undefined;
    mockNow = Date.UTC(2026, 7, 24, 12, 0);
    mockOnboarding = {
      goal: 'improve_recall',
      experience: 'beginner',
      weeklyTarget: 3,
      audioSafetyAccepted: true,
      sleepSchedule: { bedtime: '22:30', wakeTime: '07:00', timeZone: 'UTC' },
    };
  });

  it('keeps the personalized recall plan secondary to the daytime action', () => {
    render(<LucidTodayScreen />);

    expect(screen.getByText('Renforcer le rappel')).not.toBeNull();
    expect(screen.getByText('Gardez le fil de vos rêves')).not.toBeNull();
    expect(screen.getByText('Un fragment au réveil suffit pour commencer.')).not.toBeNull();
    expect(screen.getByLabelText('3 nuits / semaine')).not.toBeNull();
    expect(screen.queryByText('Formuler une intention précise')).toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    expect(screen.getByTestId('lucid-today-why').getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByTestId('lucid-today-why').textContent).toBe('Pourquoi ?');
    expect(screen.queryByTestId('lucid-today-why-reason')).toBeNull();

    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/reality-check');
  });

  it('exposes exactly one primary CTA for the current sleep-window phase', () => {
    render(<LucidTodayScreen />);

    expect(screen.getAllByTestId('lucid-today-primary')).toHaveLength(1);
    expect(screen.queryByTestId('lucid-today-context-primary')).toBeNull();
    expect(screen.getByTestId('lucid-today-primary').getAttribute('aria-label')).toBe('Faire un test conscient');
    expect(screen.getByText('Le détail inattendu')).not.toBeNull();
    expect(screen.getAllByText('Test de réalité').length).toBeGreaterThan(0);
    expect(screen.getByTestId('lucid-today-day-thread').getAttribute('aria-label')).toBe(
      'Moment de la journée : Jour',
    );
  });

  it.each([[8, 'morning'], [12, 'day'], [21, 'bedtime'], [23, 'sleep']] as const)(
    'matches the artwork to the configured moment at %i h', (hour, phase) => {
      mockNow = Date.UTC(2026, 7, 24, hour, 30);
      render(<LucidTodayScreen />);
      expect(screen.getByTestId(`lucid-today-artwork-${phase}`)).not.toBeNull();
      expect(screen.getAllByTestId('lucid-today-primary')).toHaveLength(1);
    },
  );

  it('never invents a history of signals that woke a new sensitive sleeper', () => {
    mockOnboarding.wakeSensitivity = 'sensitive';
    mockOnboarding.audioSafetyAccepted = false;
    mockNow = Date.UTC(2026, 7, 24, 23, 30);
    render(<LucidTodayScreen />);
    expect(screen.queryByText(/qui vous ont réveillé/)).toBeNull();
    expect(screen.getAllByText(/Gardez les signaux désactivés/)).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Préparer cette nuit' })).toHaveLength(1);
  });

  it('prioritizes the morning review during the configured wake window', () => {
    mockNow = Date.UTC(2026, 7, 24, 8, 0);
    render(<LucidTodayScreen />);

    expect(screen.getByTestId('lucid-today-primary').getAttribute('aria-label')).toBe('Noter la nuit passée');
    expect(screen.getByTestId('lucid-today-day-thread').getAttribute('aria-label')).toBe(
      'Moment de la journée : Matin',
    );
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/morning');
  });

  it('uses the active session, real seven-day position and current duration', () => {
    usePracticeOnboarding();
    mockNow = Date.UTC(2026, 7, 24, 21, 30);
    mockProgress = [
      {
        technique: 'mild',
        status: 'active',
        currentDay: 3,
        completedExerciseIds: ['mild-01', 'mild-02'],
      },
    ];

    render(<LucidTodayScreen />);

    expect(screen.getByText('Jour 3 · MILD')).not.toBeNull();
    expect(screen.getByText('Entraîner la mémoire prospective')).not.toBeNull();
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('3');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuetext')).toBe(
      '3/7 aujourd’hui'
    );

    fireEvent.click(screen.getByRole('button', { name: 'Continuer · 8 min' }));
    expect(mockPush).toHaveBeenCalledWith('/lucid/session/mild/3');
  });

  it('does not open the current session from Today while the only program is paused', () => {
    usePracticeOnboarding();
    mockNow = Date.UTC(2026, 7, 24, 21, 30);
    mockProgress = [
      {
        technique: 'mild',
        status: 'paused',
        currentDay: 3,
        completedExerciseIds: ['mild-01', 'mild-02'],
      },
    ];

    render(<LucidTodayScreen />);

    expect(screen.getByTestId('lucid-today-primary').getAttribute('aria-label')).toBe('Reprendre l’entraînement');
    expect(screen.getByTestId('lucid-today-progress-action').getAttribute('aria-label')).toBe('Reprendre l’entraînement');
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/program/mild');
    expect(mockPush).not.toHaveBeenCalledWith('/lucid/session/mild/3');
  });

  it('keeps contextual actions directly reachable while preserving automation IDs', () => {
    render(<LucidTodayScreen />);

    fireEvent.click(screen.getByTestId('lucid-today-morning'));
    fireEvent.click(screen.getByTestId('lucid-today-reality'));
    fireEvent.click(screen.getByTestId('lucid-tab-night'));
    fireEvent.click(screen.getByTestId('lucid-tab-settings'));

    expect(mockPush).toHaveBeenNthCalledWith(1, '/lucid/morning');
    expect(mockPush).toHaveBeenNthCalledWith(2, '/lucid/reality-check');
    expect(mockPush).toHaveBeenNthCalledWith(3, '/lucid/(tabs)/night');
    expect(mockPush).toHaveBeenNthCalledWith(4, '/lucid/(tabs)/settings');
    expect(screen.getByRole('button', { name: 'Nuit' })).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Profil' })).not.toBeNull();
  });

  it('keeps beginner weak recall on morning capture and explains why', () => {
    mockOnboarding = {
      ...mockOnboarding,
      goal: 'first_lucid_dream',
      experience: 'beginner',
    };
    mockExperiments = [
      { id: 'a', occurredAt: 1, updatedAt: 1, result: 'none', recallLevel: 0 },
      { id: 'b', occurredAt: 2, updatedAt: 2, result: 'none', recallLevel: 0 },
    ];

    render(<LucidTodayScreen />);

    expect(screen.getByText('Renforcer le rappel')).not.toBeNull();
    expect(screen.queryByRole('progressbar')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/reality-check');

    const why = screen.getByTestId('lucid-today-why');
    expect(why.getAttribute('aria-expanded')).toBe('false');
    expect(why.textContent).toBe('Pourquoi ?');
    fireEvent.click(why);
    expect(screen.getByTestId('lucid-today-why').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByTestId('lucid-today-why').textContent).toBe('Masquer la raison');
    expect(screen.getByTestId('lucid-today-why-reason').textContent).toBe(
      'Débutant avec un rappel faible : la mémoire des rêves passe avant les techniques de nuit.'
    );
  });

  it('shows the suggested plan once when choosing a program is the evening action', () => {
    usePracticeOnboarding();
    mockNow = Date.UTC(2026, 7, 24, 21, 30);

    render(<LucidTodayScreen />);

    expect(screen.getAllByText('Point de départ suggéré · MILD')).toHaveLength(1);
    expect(screen.queryByTestId('lucid-today-plan')).toBeNull();
    expect(screen.getByTestId('lucid-today-why')).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/(tabs)/programs');
  });

  it('suggests guided MILD when recall is sufficient for a first lucid dream', () => {
    mockOnboarding = {
      ...mockOnboarding,
      goal: 'first_lucid_dream',
      experience: 'occasional',
    };
    mockExperiments = [
      { id: 'a', occurredAt: 1, updatedAt: 1, recallText: 'hallway', recallLevel: 3, result: 'pre_lucid' },
      { id: 'b', occurredAt: 2, updatedAt: 2, recallText: 'garden', recallLevel: 4, result: 'lucid' },
    ];

    render(<LucidTodayScreen />);

    expect(screen.getByText('Point de départ suggéré · MILD')).not.toBeNull();
    expect(screen.getByText('Remarquez ce qui semble étrange')).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/reality-check');
    fireEvent.click(screen.getByTestId('lucid-today-why'));
    expect(screen.getByTestId('lucid-today-why-reason').textContent).toBe(
      'Le rappel suffit pour un premier essai lucide avec MILD guidé.'
    );
  });

  it('protects sleep after degraded mornings and sends the primary action to morning review', () => {
    mockOnboarding = {
      ...mockOnboarding,
      goal: 'first_lucid_dream',
      experience: 'experienced',
    };
    mockExperiments = [
      { id: 'ok', occurredAt: 1, updatedAt: 1, recallText: 'scene', recallLevel: 3, sleepQuality: 4 },
      { id: 'low', occurredAt: 3, updatedAt: 3, recallText: 'still a scene', recallLevel: 2, sleepQuality: 1 },
    ];
    mockProgress = [
      {
        technique: 'mild',
        status: 'active',
        currentDay: 3,
        completedExerciseIds: ['mild-01', 'mild-02'],
      },
    ];
    mockNow = Date.UTC(2026, 7, 24, 23, 30);

    render(<LucidTodayScreen />);

    expect(screen.getAllByText('Protéger le sommeil').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Restez lucide, calmement').length).toBeGreaterThan(0);
    expect(screen.getByRole('progressbar')).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/morning');
    fireEvent.click(screen.getByTestId('lucid-today-why'));
    expect(screen.getByTestId('lucid-today-why-reason').textContent).toContain('sommeil récent');
  });

  it('reduces night signals after two heard_woke cues even with an active program', () => {
    mockOnboarding = {
      ...mockOnboarding,
      goal: 'first_lucid_dream',
      experience: 'occasional',
    };
    mockExperiments = [
      { id: '1', occurredAt: 1, updatedAt: 1, cueOutcome: 'heard_woke', recallText: 'a', recallLevel: 3 },
      { id: '2', occurredAt: 2, updatedAt: 2, cueOutcome: 'not_heard', recallText: 'b', recallLevel: 3 },
      { id: '3', occurredAt: 3, updatedAt: 3, cueOutcome: 'heard_woke', recallText: 'c', recallLevel: 3 },
    ];
    mockProgress = [
      {
        technique: 'mild',
        status: 'active',
        currentDay: 3,
        completedExerciseIds: ['mild-01', 'mild-02'],
      },
    ];
    mockNow = Date.UTC(2026, 7, 24, 23, 30);

    render(<LucidTodayScreen />);

    expect(screen.getAllByText('Alléger les signaux').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/(tabs)/night');
    fireEvent.click(screen.getByTestId('lucid-today-why'));
    expect(screen.getByTestId('lucid-today-why-reason').textContent).toContain('deux fois');
  });

  it('keeps a normal active program in control and hides an inconsistent why reason', () => {
    mockOnboarding = {
      ...mockOnboarding,
      goal: 'first_lucid_dream',
      experience: 'occasional',
    };
    mockExperiments = [
      { id: 'a', occurredAt: 1, updatedAt: 1, recallText: 'hallway', recallLevel: 3, result: 'pre_lucid' },
      { id: 'b', occurredAt: 2, updatedAt: 2, recallText: 'garden', recallLevel: 4, result: 'lucid' },
    ];
    mockProgress = [
      {
        technique: 'mild',
        status: 'active',
        currentDay: 3,
        completedExerciseIds: ['mild-01', 'mild-02'],
      },
    ];

    render(<LucidTodayScreen />);

    expect(screen.getByRole('progressbar')).not.toBeNull();
    expect(screen.queryByTestId('lucid-today-why')).toBeNull();
    expect(screen.queryByTestId('lucid-today-why-reason')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-today-primary'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/reality-check');
  });

  it('shows today counts on morning capture and reality-check shortcuts', () => {
    mockExperiments = [
      { id: 'today-1', occurredAt: mockNow - 3_600_000, updatedAt: mockNow - 3_600_000, captureMode: 'write', recallText: 'A clock without hands.' },
      // The morning flow saves a spoken dream with only its linked recording.
      { id: 'today-voice', occurredAt: mockNow - 2_400_000, updatedAt: mockNow - 2_400_000, captureMode: 'speak', voiceCapture: 'local_note', result: null, cueOutcome: 'not_heard' },
      { id: 'today-nothing', occurredAt: mockNow - 1_200_000, updatedAt: mockNow - 1_200_000, captureMode: 'nothing_for_now', result: null, cueOutcome: 'not_heard' },
      { id: 'yesterday', occurredAt: mockNow - 86_400_000, updatedAt: mockNow - 86_400_000, captureMode: 'write', recallText: 'Old dream' },
    ];
    mockRealityChecks = [
      { id: 'rc-1', occurredAt: mockNow - 1_800_000 },
      { id: 'rc-2', occurredAt: mockNow - 600_000 },
    ];

    render(<LucidTodayScreen />);

    expect(screen.getByTestId('lucid-today-morning-count').textContent).toBe('2 aujourd’hui');
    expect(screen.getByTestId('lucid-today-reality-count').textContent).toBe('2 aujourd’hui');
  });

  it('surfaces a calm reminders opt-in card when training notifications are off and opens Permissions', () => {
    const platform = Platform.OS;
    Platform.OS = 'ios';
    try {
      mockPreferences = { notificationsEnabled: false, timeZone: 'UTC' };
      render(<LucidTodayScreen />);

      expect(screen.getByTestId('lucid-today-reminders')).not.toBeNull();
      // The card promises training reminders, not daytime-only ones: WBTB adds a night alert.
      expect(screen.getByTestId('lucid-today-reminders').textContent).not.toMatch(/journée/);
      fireEvent.click(screen.getByTestId('lucid-today-reminders-enable'));
      expect(mockPush).toHaveBeenCalledWith('/lucid/permissions');

      cleanup();
      mockPreferences = { notificationsEnabled: true, timeZone: 'UTC' };
      render(<LucidTodayScreen />);
      expect(screen.queryByTestId('lucid-today-reminders')).toBeNull();
    } finally {
      Platform.OS = platform;
    }
  });

  it('does not offer reminders on web, where Lucid cannot schedule them', () => {
    mockPreferences = { notificationsEnabled: false, timeZone: 'UTC' };
    render(<LucidTodayScreen />);

    expect(Platform.OS).toBe('web');
    expect(screen.queryByTestId('lucid-today-reminders')).toBeNull();
  });
});
