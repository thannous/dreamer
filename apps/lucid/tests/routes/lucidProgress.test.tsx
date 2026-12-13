/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import type { LucidExperienceLevel, LucidExperiment, LucidGoal } from '@/apps/lucid/core/lib/model';

const NOW = 1_700_000_000_000;

const mockCurrentExperiments = [
  { id: 'mild-1', occurredAt: NOW - 86_400_000, technique: 'mild', result: 'lucid', sleepQuality: 4 },
  { id: 'mild-2', occurredAt: NOW - 2 * 86_400_000, technique: 'mild', result: 'lucid', sleepQuality: 5 },
  { id: 'mild-3', occurredAt: NOW - 3 * 86_400_000, technique: 'mild', result: 'lucid', sleepQuality: 3 },
  { id: 'ssild-1', occurredAt: NOW - 86_400_000, technique: 'ssild', result: 'none', sleepQuality: 2 },
  { id: 'ssild-2', occurredAt: NOW - 2 * 86_400_000, technique: 'ssild', result: 'none', sleepQuality: 2 },
  { id: 'ssild-3', occurredAt: NOW - 3 * 86_400_000, technique: 'ssild', result: 'none', sleepQuality: 2 },
].map((item) => ({
  ...item,
  preparationMinutes: 5,
  lucidityLevel: item.result === 'lucid' ? 4 : 0,
  recallLevel: item.result === 'lucid' ? 4 : 0,
  factors: [],
  updatedAt: item.occurredAt,
}));

const mockStaleExperiment = {
  id: 'stale',
  occurredAt: NOW - 8 * 86_400_000,
  technique: 'wbtb',
  preparationMinutes: 5,
  result: 'none',
  lucidityLevel: 0,
  recallLevel: 0,
  sleepQuality: 0,
  factors: [],
  updatedAt: NOW - 8 * 86_400_000,
};

const mockPush = jest.fn();
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-router', () => ({ router: { push: (...args: unknown[]) => mockPush(...args) } }));
jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: () => <span aria-hidden="true" /> }));

jest.mock('expo-image', () => ({
  Image: () => <img alt="" />,
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.mock('react-native', () => {
  const native = jest.requireActual('@/tests/react-native-stub');
  const flattenStyle = (style: unknown): Record<string, unknown> =>
    (Array.isArray(style) ? style : [style]).reduce(
      (result, item) => ({ ...result, ...(item && typeof item === 'object' ? item : {}) }),
      {},
    );
  return {
    ...native,
    Pressable: ({
      accessibilityLabel,
      accessibilityRole,
      accessibilityState,
      children,
      disabled,
      onPress,
      style,
      testID,
    }: {
      accessibilityLabel?: string;
      accessibilityRole?: string;
      accessibilityState?: { checked?: boolean; selected?: boolean; disabled?: boolean };
      children?: React.ReactNode;
      disabled?: boolean;
      onPress?: () => void;
      style?: unknown;
      testID?: string;
    }) => (
      <button
        aria-checked={accessibilityState?.checked}
        aria-label={accessibilityLabel}
        aria-selected={accessibilityState?.selected}
        data-testid={testID}
        disabled={disabled}
        onClick={onPress}
        role={accessibilityRole}
        style={flattenStyle(style) as React.CSSProperties}
      >
        {children}
      </button>
    ),
    View: ({
      accessible,
      accessibilityElementsHidden,
      accessibilityLabel,
      children,
      importantForAccessibility,
      style,
      testID,
    }: {
      accessible?: boolean;
      accessibilityElementsHidden?: boolean;
      accessibilityLabel?: string;
      children?: React.ReactNode;
      importantForAccessibility?: string;
      style?: unknown;
      testID?: string;
    }) => (
      <div
        aria-hidden={
          accessibilityElementsHidden || importantForAccessibility === 'no-hide-descendants'
            ? 'true'
            : undefined
        }
        aria-label={accessibilityLabel}
        data-accessible={accessible ? 'true' : undefined}
        data-testid={testID}
        style={flattenStyle(style) as React.CSSProperties}
      >
        {children}
      </div>
    ),
    Text: ({ children, style }: { children?: React.ReactNode; style?: unknown }) => (
      <span style={flattenStyle(style) as React.CSSProperties}>{children}</span>
    ),
  };
});

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'dark' }),
}));

jest.mock('@/apps/lucid/core/theme', () => ({
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({
    accent: '#123456',
    accentOn: '#8febd0',
    accentSoft: '#153039',
    amber: '#f3c37d',
    amberSoft: '#3a291e',
    background: '#06131a',
    border: '#1d343d',
    borderInteractive: '#abcdef',
    surface: '#0d2029',
    surfaceRaised: '#eeeeee',
    text: '#111111',
    textMuted: '#777777',
    textSecondary: '#555555',
  }),
}));

jest.mock('@/apps/lucid/core/hooks/useLucidNow', () => ({ useLucidNow: () => NOW }));

type MockRealityCheck = { id: string; occurredAt: number };
const mockTrainerState = {
  realityChecks: undefined as MockRealityCheck[] | undefined,
  preferences: undefined as { timeZone: string } | undefined,
  onboarding: {
    goal: 'first_lucid_dream' as LucidGoal,
    experience: 'beginner' as LucidExperienceLevel,
  },
  experiments: [...mockCurrentExperiments, mockStaleExperiment] as LucidExperiment[],
  weeklyReviews: [] as {
    id: string;
    weekStart: string;
    completedAt: number;
    practiceDays: number;
    recallDays: number;
    lucidDreams: number;
    recommendedTechnique: 'mild' | 'ssild' | 'wbtb' | null;
    notes?: string;
    updatedAt: number;
  }[],
};
let mockActiveDreamSigns: { id: string; label: string; distinctDreamCount: number }[] = [];
const mockUseLucidStabilizationLab = jest.fn();
let mockLabState = {
  currentSession: null as { sessionId: string } | null,
  insights: { practiceCount: 3, completionCount: 2, repeatCount: 4 },
  isLoading: false,
  error: null as string | null,
};

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => {
  const { getLucidContent } = jest.requireActual('@/apps/lucid/core/lib/content');
  return {
    useLucidTrainer: () => ({
      state: mockTrainerState,
      content: getLucidContent('en'),
      activeDreamSigns: mockActiveDreamSigns,
      deleteExperiment: jest.fn(),
      userScope: 'guest',
    }),
  };
});

jest.mock('@/apps/lucid/features/stabilization-lab/useLucidStabilizationLab', () => ({
  useLucidStabilizationLab: (options: { userScope: string }) => mockUseLucidStabilizationLab(options),
}));

jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  LUCID_TAB_BAR_INSET: 92,
  LucidScreen: ({ children }: { children: React.ReactNode }) => <main>{children}</main>,
  LucidButton: ({ label, onPress, testID }: { label: string; onPress?: () => void; testID?: string }) => (
    <button data-testid={testID} onClick={onPress}>{label}</button>
  ),
  LucidCard: ({
    accessibilityLabel,
    children,
    testID,
  }: {
    accessibilityLabel?: string;
    children: React.ReactNode;
    testID?: string;
  }) => (
    <section aria-label={accessibilityLabel} data-testid={testID}>{children}</section>
  ),
  LucidIconAction: ({ label }: { label: string }) => (
    <button aria-label={label}>{label}</button>
  ),
}));

const { default: LucidProgressScreen } = require('@/apps/lucid/app/lucid/(tabs)/progress');

const originalExperiments = [...mockTrainerState.experiments];

describe('Lucid Trainer progress screen', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockLabState = {
      currentSession: null,
      insights: { practiceCount: 3, completionCount: 2, repeatCount: 4 },
      isLoading: false,
      error: null,
    };
    mockUseLucidStabilizationLab.mockImplementation((options: { userScope: string }) => {
      expect(options.userScope).toBe('guest');
      return mockLabState;
    });
  });

  afterEach(() => {
    mockTrainerState.onboarding.goal = 'first_lucid_dream';
    mockTrainerState.onboarding.experience = 'beginner';
    mockTrainerState.weeklyReviews = [];
    mockTrainerState.experiments = [...originalExperiments];
    mockTrainerState.realityChecks = undefined;
    mockTrainerState.preferences = undefined;
    mockActiveDreamSigns = [];
    cleanup();
  });

  it('uses the same seven-day window for sleep quality and visually distinguishes the leader', () => {
    render(<LucidProgressScreen />);

    expect(screen.getByTestId('metric-sleep quality / 5').textContent).toContain('3.0');
    expect(screen.getByTestId('lucid-progress-method-mild').getAttribute('aria-label')).toBe('MILD. 3 attempts · 100%');
    expect(screen.getByTestId('lucid-progress-method-ssild').getAttribute('aria-label')).toBe('SSILD. 3 attempts · 0%');
    expect(screen.getByTestId('lucid-progress-method-wbtb').getAttribute('aria-label')).toBe('WBTB. No attempts yet');
  });

  it('exposes MILD, SSILD and WBTB on the constellation without hiding them from assistive tech', () => {
    render(<LucidProgressScreen />);

    for (const technique of ['mild', 'ssild', 'wbtb']) {
      const method = screen.getByTestId(`lucid-progress-method-${technique}`);
      expect(method.getAttribute('data-accessible')).toBe('true');
      expect(method.closest('[aria-hidden="true"]')).toBeNull();
    }
    expect(screen.queryByRole('radio')).toBeNull();
  });

  it('keeps method bars behind an accessible disclosure so the constellation is not duplicated', () => {
    render(<LucidProgressScreen />);

    expect(screen.getByTestId('lucid-progress-methods-toggle')).not.toBeNull();
    expect(screen.queryAllByText('3 attempts · 100%')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('lucid-progress-methods-toggle'));
    expect(screen.queryAllByText('3 attempts · 100%').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Early signal').length).toBeGreaterThan(0);
  });

  it('leads with recall when the persisted goal is remembering dreams', () => {
    mockTrainerState.onboarding.goal = 'improve_recall';
    mockTrainerState.onboarding.experience = 'occasional';
    render(<LucidProgressScreen />);

    expect(screen.getAllByText('Remember more')).toHaveLength(1);
    const metricIds = screen
      .getAllByTestId(/metric-/)
      .map((node) => node.getAttribute('data-testid'));
    expect(metricIds).toEqual([
      'metric-recall rate',
      'metric-attempts',
      'metric-lucid dreams',
      'metric-sleep quality / 5',
    ]);
    expect(screen.getByTestId('metric-sleep quality / 5').textContent).toContain('3.0');
    expect(screen.getByTestId('metric-recall rate').textContent).toContain('50%');
  });

  it('leads with sleep when the persisted goal is staying lucid calmly', () => {
    mockTrainerState.onboarding.goal = 'stabilize_lucidity';
    mockTrainerState.onboarding.experience = 'experienced';
    render(<LucidProgressScreen />);

    expect(screen.getByText('Stay calm')).not.toBeNull();
    const metricIds = screen
      .getAllByTestId(/metric-/)
      .map((node) => node.getAttribute('data-testid'));
    expect(metricIds).toEqual([
      'metric-sleep quality / 5',
      'metric-lucid dreams',
      'metric-attempts',
      'metric-recall rate',
    ]);
    expect(screen.getByTestId('metric-lucid dreams').textContent).toContain('3');
    expect(screen.getByTestId('metric-attempts').textContent).toContain('6');
  });

  it('renders saved weekly reviews newest first without mixing them with morning entries', () => {
    mockTrainerState.weeklyReviews = [
      {
        id: 'week-older',
        weekStart: '2026-08-04',
        completedAt: 1,
        practiceDays: 2,
        recallDays: 1,
        lucidDreams: 0,
        recommendedTechnique: null,
        notes: 'protected sleep',
        updatedAt: 1,
      },
      {
        id: 'week-recent',
        weekStart: '2026-08-18',
        completedAt: 2,
        practiceDays: 4,
        recallDays: 3,
        lucidDreams: 1,
        recommendedTechnique: 'mild',
        notes: 'MILD felt easier',
        updatedAt: 2,
      },
    ];

    render(<LucidProgressScreen />);

    expect(screen.getByText('Saved weekly reviews')).not.toBeNull();
    expect(screen.getByText('practice days: 4')).not.toBeNull();
    expect(screen.getByText('recall days: 3')).not.toBeNull();
    expect(screen.getByText('Suggested focus: MILD')).not.toBeNull();
    expect(screen.getByText('MILD felt easier')).not.toBeNull();
    expect(screen.getByText('protected sleep')).not.toBeNull();
    expect(screen.getAllByTestId(/lucid-weekly-history-/).map((item) => item.dataset.testid)).toEqual([
      'lucid-weekly-history-week-recent',
      'lucid-weekly-history-week-older',
    ]);
  });

  it('keeps weekly history empty until a review is saved', () => {
    render(<LucidProgressScreen />);

    expect(screen.getByTestId('lucid-weekly-history-empty')).not.toBeNull();
    expect(
      screen.getByText('Saved weekly reviews will appear here after you complete one.'),
    ).not.toBeNull();
  });

  it('shows only confirmed dream signs in Insights', () => {
    mockActiveDreamSigns = [{ id: 'sign:mirror', label: 'My mirror', distinctDreamCount: 3 }];
    render(<LucidProgressScreen />);

    expect(screen.getByTestId('lucid-progress-dream-sign-sign:mirror')).not.toBeNull();
    expect(screen.getByText('My mirror')).not.toBeNull();
    expect(screen.getByText('3 source dreams')).not.toBeNull();
  });

  it('shows local stabilization Insights separately and opens the lab', () => {
    render(<LucidProgressScreen />);

    expect(mockUseLucidStabilizationLab).toHaveBeenCalledWith({ userScope: 'guest' });
    expect(screen.getByTestId('lucid-progress-stabilization')).not.toBeNull();
    expect(screen.getByText('Stabilization practice')).not.toBeNull();
    expect(screen.getByText('Local practice counts only. They do not prove an effect.')).not.toBeNull();
    expect(screen.getByTestId('lucid-progress-stabilization-practices').textContent).toContain('3');
    expect(screen.getByTestId('lucid-progress-stabilization-completions').textContent).toContain('2');
    expect(screen.getByTestId('lucid-progress-stabilization-repeats').textContent).toContain('4');
    expect(screen.getByTestId('lucid-progress-stabilization-open').textContent).toBe('Open lab');
    fireEvent.click(screen.getByTestId('lucid-progress-stabilization-open'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/stabilization-lab');
    expect(screen.getByTestId('metric-attempts').textContent).toContain('6');
  });

  it('uses Resume when a current lab session exists', () => {
    mockLabState.currentSession = { sessionId: 'stab_live' };
    render(<LucidProgressScreen />);
    expect(screen.getByTestId('lucid-progress-stabilization-open').textContent).toBe('Resume');
  });

  it('keeps other Insights visible when the lab fails to load', () => {
    mockLabState.error = 'persistence_failed';
    mockActiveDreamSigns = [{ id: 'sign:mirror', label: 'My mirror', distinctDreamCount: 3 }];
    render(<LucidProgressScreen />);
    expect(screen.getByText('Lab stats unavailable. Other Insights stay visible.')).not.toBeNull();
    expect(screen.getByTestId('lucid-progress-dream-sign-sign:mirror')).not.toBeNull();
    expect(screen.getByTestId('metric-attempts')).not.toBeNull();
    expect(screen.getByTestId('lucid-progress-methods-toggle')).not.toBeNull();
  });

  it('renders a write capture with linked practice without treating it as a reported method or null scores', () => {
    mockTrainerState.experiments = [
      {
        id: 'write-1',
        occurredAt: NOW,
        technique: null,
        preparationMinutes: null,
        result: null,
        lucidityLevel: null,
        recallLevel: null,
        sleepQuality: null,
        factors: [],
        updatedAt: NOW,
        captureMode: 'write',
        recallText: 'a staircase that kept rearranging',
        cueOutcome: 'heard_in_dream',
        techniqueAutoLink: {
          technique: 'ssild',
          source: 'program_practice',
          practiceDate: '2026-08-26',
        },
      },
    ];

    render(<LucidProgressScreen />);

    expect(screen.getByText('Linked practice: SSILD')).not.toBeNull();
    expect(screen.getByText(/Cue heard in the dream/)).not.toBeNull();
    expect(screen.getByText('a staircase that kept rearranging')).not.toBeNull();
    expect(screen.queryByText('null/5')).toBeNull();
    expect(screen.getByLabelText(/Delete: Linked practice: SSILD/)).not.toBeNull();
    const body = document.body.textContent ?? '';
    expect(body).not.toMatch(/No lucidity/);
  });

  it('renders nothing-for-now as open-ended capture rather than no dream or no recall', () => {
    mockTrainerState.experiments = [
      {
        id: 'deferred-1',
        occurredAt: NOW,
        technique: null,
        preparationMinutes: null,
        result: null,
        lucidityLevel: null,
        recallLevel: null,
        sleepQuality: null,
        factors: [],
        updatedAt: NOW,
        captureMode: 'nothing_for_now',
        cueOutcome: 'not_heard',
      },
    ];

    render(<LucidProgressScreen />);

    expect(screen.getByText('Nothing for now')).not.toBeNull();
    expect(screen.getByText(/Cue not heard/)).not.toBeNull();
    expect(screen.queryByText('null/5')).toBeNull();
    const body = (document.body.textContent ?? '').toLowerCase();
    expect(body).not.toMatch(/did not dream|no dream|no recall/);
  });

  it('shows 7-day mindful pause counts and active days separately from the 4 overview metrics', () => {
    // NOW is 14 November 2023 at 22:13 UTC: the card covers 8 to 14 November.
    mockTrainerState.preferences = { timeZone: 'UTC' };
    mockTrainerState.realityChecks = [
      { id: 'rc-1', occurredAt: NOW - 3_600_000 },
      { id: 'rc-2', occurredAt: NOW - 86_400_000 },
      // 7 November at 23:13: inside the last 168 hours but 7 calendar days back.
      { id: 'rc-edge', occurredAt: NOW - 7 * 86_400_000 + 3_600_000 },
      { id: 'rc-old', occurredAt: NOW - 10 * 86_400_000 },
    ];

    render(<LucidProgressScreen />);

    expect(screen.getByTestId('lucid-progress-reality-checks-count').textContent).toBe('2checks');
    expect(screen.getByTestId('lucid-progress-reality-checks-days').textContent).toBe('2active days');
    expect(screen.getAllByTestId(/metric-/)).toHaveLength(4);
    fireEvent.click(screen.getByTestId('lucid-progress-reality-checks-open'));
    expect(mockPush).toHaveBeenCalledWith('/lucid/reality-check');
  });
});
