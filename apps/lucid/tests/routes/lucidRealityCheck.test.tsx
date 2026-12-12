/* @jest-environment jsdom */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

const mockReplace = jest.fn();
let mockReduceMotion = false;
const mockAddRealityCheck = jest.fn().mockResolvedValue(undefined);
const mockImpact = jest.fn().mockResolvedValue(undefined);
const mockNotification = jest.fn().mockResolvedValue(undefined);
let mockActiveDreamSigns: { id: string; label: string }[] = [];

jest.mock('react-native', () => {
  const ReactForMock = jest.requireActual('react');
  const stub = jest.requireActual('@/tests/react-native-stub');
  return {
    ...stub,
    AccessibilityInfo: { announceForAccessibility: jest.fn() },
    View: ({ children, testID }: any) => ReactForMock.createElement('div', { 'data-testid': testID }, children),
    Pressable: ({ children, disabled, onPressIn, onPressOut, onPress, onBlur, testID }: any) =>
      ReactForMock.createElement(
        'button',
        {
          'data-testid': testID,
          disabled,
          onMouseDown: onPressIn,
          onMouseUp: onPressOut,
          onKeyDown: onPressIn,
          onKeyUp: (event: React.KeyboardEvent) => onPressOut(event.nativeEvent),
          onClick: onPress,
          onBlur,
        },
        typeof children === 'function' ? children({ pressed: false }) : children
      ),
  };
});

jest.mock('@expo/vector-icons/Ionicons', () => ({ __esModule: true, default: () => null }));

jest.mock('expo-haptics', () => ({
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
  impactAsync: mockImpact,
  notificationAsync: mockNotification,
}));

let mockParams: { signId?: string } = {};

jest.mock('expo-router', () => ({
  router: { back: jest.fn(), canGoBack: () => false, replace: mockReplace },
  useLocalSearchParams: () => mockParams,
}));

jest.mock('@/apps/lucid/core/theme', () => ({
  ...jest.requireActual('@/apps/lucid/core/theme'),
  getLucidPalette: () => ({
    accent: '#0e7a63',
    accentOn: '#0b6a57',
    accentSoft: '#d8f2ea',
    backgroundDeep: '#e6eded',
    borderInteractive: '#748889',
    surfaceRaised: '#eaf1f1',
    text: '#132226',
    textMuted: '#586c6f',
    textSecondary: '#4f6467',
  }),
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: {}, mode: 'light' }),
}));

jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => {
  const { getLucidContent } = jest.requireActual('@/apps/lucid/core/lib/content');
  return {
    useLucidTrainer: () => ({
      state: { onboarding: { accessibility: { reduceMotion: mockReduceMotion } } },
      content: getLucidContent('en'),
      activeDreamSigns: mockActiveDreamSigns,
      addRealityCheck: mockAddRealityCheck,
    }),
  };
});

jest.mock('expo-image', () => ({ Image: () => <img alt="" /> }));

jest.mock('@/shared/ui/motion/PressableScale', () => ({
  PressableScale: ({ accessibilityLabel, accessibilityState, children, disabled, onPress, testID }: any) => (
    <button
      aria-checked={accessibilityState?.checked}
      aria-label={accessibilityLabel}
      data-testid={testID}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  ),
}));

jest.mock('@/apps/lucid/core/ui/LucidUI', () => ({
  LucidScreen: ({ children, footer, testID, trailing }: any) => (
    <main data-testid={testID}>{trailing}{children}{footer}</main>
  ),
  LucidIconAction: ({ label, onPress }: any) => <button aria-label={label} onClick={onPress} />,
  LucidButton: ({ disabled, disabledReason, label, loading, onPress, testID }: any) => (
    <div>
      <button aria-label={label} data-testid={testID} disabled={disabled || loading} onClick={onPress}>{label}</button>
      {disabled && disabledReason ? <span>{disabledReason}</span> : null}
    </div>
  ),
  LucidCard: ({ children }: any) => <section>{children}</section>,
  LucidChoiceCard: ({ onPress, testID, title }: any) => <button data-testid={testID} onClick={onPress}>{title}</button>,
  LucidIconTile: () => null,
}));

const {
  default: LucidRealityCheckScreen,
  LUCID_MINDFUL_HOLD_DURATION_MS,
} = require('@/apps/lucid/app/lucid/reality-check');

function useAccessibleAlternative() {
  fireEvent.click(screen.getByTestId('lucid-reality-hold-alternative'));
}

function fillObservation(trigger: 'scheduled' | 'transition' | 'emotion' | 'unusual_event' | 'dream_sign' = 'unusual_event') {
  fireEvent.change(screen.getByTestId('lucid-reality-observed-detail'), { target: { value: '  The clock changed twice.  ' } });
  fireEvent.click(screen.getByTestId(`lucid-reality-context-${trigger}`));
}

function advanceThroughTextAndTest() {
  fireEvent.click(screen.getByRole('button', { name: 'Continue to reconstruction' }));
  fireEvent.change(screen.getByTestId('lucid-reality-arrival-path'), { target: { value: '  I left the kitchen and entered this room.  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continue to the test' }));
  fireEvent.click(screen.getByTestId('lucid-reality-method-nose_breathing'));
  fireEvent.click(screen.getByTestId('lucid-reality-outcome-awake'));
  fireEvent.click(screen.getByRole('button', { name: 'Continue to intention' }));
  fireEvent.change(screen.getByTestId('lucid-reality-next-intention'), { target: { value: '  If the clock shifts, I will know I am dreaming.  ' } });
}

describe('Lucid mindful-pause guide', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
    mockAddRealityCheck.mockResolvedValue(undefined);
    mockActiveDreamSigns = [];
    mockParams = {};
    mockReduceMotion = false;
  });

  afterEach(() => {
    cleanup();
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it('shows static feedback under Reduce Motion and still waits for the full hold', () => {
    mockReduceMotion = true;
    render(<LucidRealityCheckScreen />);
    const hold = screen.getByTestId('lucid-reality-hold');
    fireEvent.mouseDown(hold);
    const ring = screen.getByTestId('lucid-reality-ring').querySelector('circle');
    expect(ring).not.toBeNull();
    expect(ring?.hasAttribute('stroke-dasharray')).toBe(false);
    expect(screen.getByText('Keep holding…')).not.toBeNull();
    act(() => jest.advanceTimersByTime(LUCID_MINDFUL_HOLD_DURATION_MS));
    expect(screen.getByText('Release to observe')).not.toBeNull();
    fireEvent.mouseUp(hold);
    expect(screen.queryByTestId('lucid-reality-context-transition')).toBeNull();
    fireEvent.click(hold);
    expect(screen.getByText('Step 2 · Observe')).not.toBeNull();
    expect(screen.getByTestId('lucid-reality-context-transition').getAttribute('aria-checked')).not.toBe('true');
  });

  it('makes the orb itself a two-second target, resets on early release and advances once', () => {
    render(<LucidRealityCheckScreen />);
    const hold = screen.getByTestId('lucid-reality-hold');
    expect(hold.contains(screen.getByTestId('lucid-guide-orb'))).toBe(true);
    expect(screen.getByText('Step 1 · Stop')).not.toBeNull();
    expect(screen.queryByTestId('lucid-reality-save')).toBeNull();

    fireEvent.mouseDown(hold);
    const ring = screen.getByTestId('lucid-reality-ring').querySelector('circle');
    expect(ring?.hasAttribute('stroke-dasharray')).toBe(true);
    act(() => jest.advanceTimersByTime(LUCID_MINDFUL_HOLD_DURATION_MS - 1));
    expect(screen.queryByTestId('lucid-reality-observed-detail')).toBeNull();
    fireEvent.mouseUp(hold);
    fireEvent.click(hold);
    act(() => jest.advanceTimersByTime(LUCID_MINDFUL_HOLD_DURATION_MS));
    expect(screen.queryByTestId('lucid-reality-ring')).toBeNull();
    expect(screen.getByText('Step 1 · Stop')).not.toBeNull();

    fireEvent.mouseDown(hold);
    act(() => jest.advanceTimersByTime(LUCID_MINDFUL_HOLD_DURATION_MS));
    expect(screen.getByText('Release to observe')).not.toBeNull();
    fireEvent.mouseUp(hold);
    expect(screen.queryByTestId('lucid-reality-context-transition')).toBeNull();
    fireEvent.click(hold);
    expect(screen.getByText('Step 2 · Observe')).not.toBeNull();
    expect(screen.getByTestId('lucid-reality-context-transition').getAttribute('aria-checked')).not.toBe('true');
    expect(mockAddRealityCheck).not.toHaveBeenCalled();
  });

  it('handles a raw web Enter release after the keydown click', () => {
    render(<LucidRealityCheckScreen />);
    const hold = screen.getByTestId('lucid-reality-hold');
    fireEvent.keyDown(hold, { key: 'Enter' });
    fireEvent.click(hold);
    expect(screen.queryByTestId('lucid-reality-observed-detail')).toBeNull();
    act(() => jest.advanceTimersByTime(LUCID_MINDFUL_HOLD_DURATION_MS));
    fireEvent.keyUp(hold, { key: 'Enter' });
    expect(screen.getByText('Step 2 · Observe')).not.toBeNull();
  });

  it('cancels the timer on blur and lets the user return without resetting their observation', () => {
    render(<LucidRealityCheckScreen />);
    const hold = screen.getByTestId('lucid-reality-hold');
    fireEvent.mouseDown(hold);
    fireEvent.blur(hold);
    act(() => jest.advanceTimersByTime(LUCID_MINDFUL_HOLD_DURATION_MS));
    expect(screen.getByText('Step 1 · Stop')).not.toBeNull();
    useAccessibleAlternative();
    fillObservation();
    fireEvent.click(screen.getByTestId('lucid-reality-previous'));
    useAccessibleAlternative();
    expect((screen.getByTestId('lucid-reality-observed-detail') as HTMLInputElement).value)
      .toContain('The clock changed twice.');
  });

  it('offers an explicit accessible alternative without preselecting an answer', () => {
    render(<LucidRealityCheckScreen />);

    expect(screen.getByTestId('lucid-reality-hold-alternative')).not.toBeNull();
    expect(mockAddRealityCheck).not.toHaveBeenCalled();
    useAccessibleAlternative();

    expect(screen.getByText('Step 2 · Observe')).not.toBeNull();
    expect((screen.getByTestId('lucid-reality-save') as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByTestId('lucid-reality-context-scheduled')).not.toBeNull();
    expect(screen.getByText(/Still to answer: Observed detail, What anchored this pause/)).not.toBeNull();
    expect((screen.getByTestId('lucid-reality-context-scheduled') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
    expect((screen.getByTestId('lucid-reality-context-unusual_event') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
  });

  it('persists the complete five-step flow with trimmed short responses', async () => {
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();
    fillObservation();
    advanceThroughTextAndTest();
    fireEvent.click(screen.getByRole('button', { name: 'Save mindful pause' }));

    await waitFor(() => expect(mockAddRealityCheck).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      method: 'nose_breathing',
      context: 'spontaneous',
      mindfulPauseAnchor: 'unusual_event',
      outcome: 'awake',
      mindful: true,
      observedDetail: 'The clock changed twice.',
      arrivalPath: 'I left the kitchen and entered this room.',
      nextDreamIntention: 'If the clock shifts, I will know I am dreaming.',
    }));
    expect(await screen.findByText('Pause saved')).not.toBeNull();
    expect(screen.getByText('The clock changed twice.')).not.toBeNull();
    expect(screen.queryByTestId('lucid-reality-save')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-reality-done'));
    expect(mockReplace).toHaveBeenCalledWith('/lucid');
  });

  it('blocks repeated writes before and after the save promise resolves', async () => {
    let finish!: () => void;
    mockAddRealityCheck.mockReturnValueOnce(new Promise<void>((resolve) => { finish = resolve; }));
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();
    fillObservation();
    advanceThroughTextAndTest();
    const save = screen.getByTestId('lucid-reality-save') as HTMLButtonElement;
    act(() => { save.click(); save.click(); });
    expect(save.disabled).toBe(true);
    expect(mockAddRealityCheck).toHaveBeenCalledTimes(1);
    await act(async () => { finish(); });
    expect(screen.queryByTestId('lucid-reality-save')).toBeNull();
    fireEvent.click(screen.getByTestId('lucid-reality-done'));
    expect(mockAddRealityCheck).toHaveBeenCalledTimes(1);
  });

  it('preserves the answers and permits a retry when saving fails', async () => {
    mockAddRealityCheck.mockRejectedValueOnce(new Error('write failed'));
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();
    fillObservation();
    advanceThroughTextAndTest();
    fireEvent.click(screen.getByTestId('lucid-reality-save'));
    expect(await screen.findByText(/Couldn’t save your pause/)).not.toBeNull();
    expect((screen.getByTestId('lucid-reality-next-intention') as HTMLInputElement).value)
      .toContain('If the clock shifts');
    fireEvent.click(screen.getByTestId('lucid-reality-save'));
    expect(await screen.findByText('Pause saved')).not.toBeNull();
    expect(mockAddRealityCheck).toHaveBeenCalledTimes(2);
  });

  it('requires an explicit confirmed sign for the dream-sign anchor', async () => {
    mockActiveDreamSigns = [{ id: 'sign:mirror', label: 'My mirror' }];
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();
    fillObservation('dream_sign');

    expect(screen.getByText(/Still to answer: Which confirmed sign/)).not.toBeNull();
    fireEvent.click(screen.getByTestId('lucid-reality-sign-sign:mirror'));
    advanceThroughTextAndTest();
    fireEvent.click(screen.getByRole('button', { name: 'Save mindful pause' }));

    await waitFor(() => expect(mockAddRealityCheck).toHaveBeenCalledWith(expect.objectContaining({
      context: 'dream_sign',
      mindfulPauseAnchor: 'dream_sign',
      dreamSignId: 'sign:mirror',
      dreamSignLabel: 'My mirror',
    })));
  });

  it('lets a notification response persist as scheduled without a real-world anchor', async () => {
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();
    fillObservation('scheduled');
    advanceThroughTextAndTest();
    fireEvent.click(screen.getByRole('button', { name: 'Save mindful pause' }));

    await waitFor(() => expect(mockAddRealityCheck).toHaveBeenCalledWith({
      submissionId: expect.any(String),
      method: 'nose_breathing',
      context: 'scheduled',
      outcome: 'awake',
      mindful: true,
      observedDetail: 'The clock changed twice.',
      arrivalPath: 'I left the kitchen and entered this room.',
      nextDreamIntention: 'If the clock shifts, I will know I am dreaming.',
    }));
  });

  it('keeps a targeted Atlas sign without preselecting the test conclusion', async () => {
    mockActiveDreamSigns = [
      { id: 'sign:mirror', label: 'My mirror' },
      { id: 'sign:stairs', label: 'The stairs' },
    ];
    mockParams = { signId: 'sign:mirror' };
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();

    expect((screen.getByTestId('lucid-reality-context-dream_sign') as HTMLButtonElement).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByTestId('lucid-reality-sign-sign:mirror') as HTMLButtonElement).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByTestId('lucid-reality-sign-sign:stairs') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
    expect(screen.queryByTestId('lucid-reality-method-nose_breathing')).toBeNull();
    expect(screen.queryByTestId('lucid-reality-outcome-awake')).toBeNull();
    expect(screen.queryByTestId('lucid-reality-outcome-dreaming')).toBeNull();
    expect(screen.queryByTestId('lucid-reality-outcome-uncertain')).toBeNull();

    fireEvent.change(screen.getByTestId('lucid-reality-observed-detail'), { target: { value: 'The clock changed twice.' } });
    advanceThroughTextAndTest();
    fireEvent.click(screen.getByRole('button', { name: 'Save mindful pause' }));

    await waitFor(() => expect(mockAddRealityCheck).toHaveBeenCalledWith(expect.objectContaining({
      context: 'dream_sign',
      mindfulPauseAnchor: 'dream_sign',
      dreamSignId: 'sign:mirror',
      dreamSignLabel: 'My mirror',
      outcome: 'awake',
    })));
  });

  it('asks for a new anchor if the targeted sign disappears while writing the intention', () => {
    mockActiveDreamSigns = [{ id: 'sign:mirror', label: 'Mirror' }];
    mockParams = { signId: 'sign:mirror' };
    const { rerender } = render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();
    fireEvent.change(screen.getByTestId('lucid-reality-observed-detail'), { target: { value: 'A mirror.' } });
    advanceThroughTextAndTest();
    mockActiveDreamSigns = [];
    rerender(<LucidRealityCheckScreen />);
    fireEvent.click(screen.getByTestId('lucid-reality-save'));
    expect(screen.getByText('Step 2 · Observe')).not.toBeNull();
    expect(mockAddRealityCheck).not.toHaveBeenCalled();
  });

  it('ignores an unknown targeted sign instead of guessing an answer', () => {
    mockActiveDreamSigns = [{ id: 'sign:mirror', label: 'My mirror' }];
    mockParams = { signId: 'sign:unknown' };
    render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();

    expect((screen.getByTestId('lucid-reality-context-dream_sign') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
    expect(screen.queryByTestId('lucid-reality-sign-sign:mirror')).toBeNull();
    expect(screen.queryByTestId('lucid-reality-outcome-awake')).toBeNull();
  });

  it('hydrates a targeted Atlas sign after a cold load without clobbering a later choice', async () => {
    mockActiveDreamSigns = [];
    mockParams = { signId: 'sign:mirror' };
    const { rerender } = render(<LucidRealityCheckScreen />);
    useAccessibleAlternative();

    expect((screen.getByTestId('lucid-reality-context-dream_sign') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
    expect(screen.queryByTestId('lucid-reality-sign-sign:mirror')).toBeNull();

    mockActiveDreamSigns = [
      { id: 'sign:mirror', label: 'My mirror' },
      { id: 'sign:stairs', label: 'The stairs' },
    ];
    rerender(<LucidRealityCheckScreen />);

    expect((screen.getByTestId('lucid-reality-context-dream_sign') as HTMLButtonElement).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByTestId('lucid-reality-sign-sign:mirror') as HTMLButtonElement).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByTestId('lucid-reality-sign-sign:stairs') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
    expect(screen.queryByTestId('lucid-reality-outcome-awake')).toBeNull();

    fireEvent.click(screen.getByTestId('lucid-reality-sign-sign:stairs'));
    mockActiveDreamSigns = [
      { id: 'sign:mirror', label: 'My mirror' },
      { id: 'sign:stairs', label: 'The stairs' },
      { id: 'sign:clock', label: 'The clock' },
    ];
    rerender(<LucidRealityCheckScreen />);

    expect((screen.getByTestId('lucid-reality-sign-sign:stairs') as HTMLButtonElement).getAttribute('aria-checked')).toBe('true');
    expect((screen.getByTestId('lucid-reality-sign-sign:mirror') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
    expect((screen.getByTestId('lucid-reality-sign-sign:clock') as HTMLButtonElement).getAttribute('aria-checked')).not.toBe('true');
  });
});
