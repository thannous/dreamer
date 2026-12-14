import { fireEvent, render, screen } from '@testing-library/react-native-legacy';
import React from 'react';
import * as ReactNative from 'react-native';

import BreatheExercise from '@/app/breathe/[pattern]';
import { BreathGauge } from '@/components/breathe/BreathGauge';
import { BreathRing } from '@/components/breathe/BreathRing';

import type { BreathEngine } from '@/hooks/useBreathEngine';
import { TID } from '@/lib/testIDs';

const mockExit = jest.fn();
const mockRecord = jest.fn(() => Promise.resolve());
const mockStart = jest.fn();
const mockPause = jest.fn();
const mockReset = jest.fn();
const mockToggleSound = jest.fn();
const mockTogglePlayer = jest.fn();
let mockReducedMotion = false;
let mockDimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
let mockSoundEnabled = true;
let mockPlayerStatus = 'idle';
let mockEngine: BreathEngine;
let mockPatternId = 'calm';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ pattern: mockPatternId }),
  useIsFocused: () => true,
  useRouter: () => ({
    back: jest.fn(),
    canGoBack: () => false,
    replace: mockExit,
  }),
}));

jest.mock('@/context/LibraryContext', () => ({
  useLibrary: () => ({ recordPractice: (...args: []) => mockRecord(...args) }),
}));

jest.mock('@/hooks/useBreathEngine', () => {
  const actual = jest.requireActual('@/hooks/useBreathEngine');

  return {
    ...actual,
    useBreathEngine: () => mockEngine,
  };
});

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  default: () => mockDimensions,
  __esModule: true,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

let mockScreenReader = false;

jest.mock('@/hooks/useScreenReader', () => ({
  useScreenReader: () => mockScreenReader,
}));

jest.mock('@/hooks/useWorldSoundscape', () => ({
  useWorldSoundscape: () => ({
    soundEnabled: mockSoundEnabled,
    toggleSound: mockToggleSound,
  }),
}));

jest.mock('@/context/PlayerContext', () => ({
  usePlayerState: () => ({ status: mockPlayerStatus }),
  usePlayerCommands: () => ({ toggle: mockTogglePlayer }),
}));

const mockSpeakBreathPhase = jest.fn(() => Promise.resolve());
const mockStopBreathVoice = jest.fn(() => Promise.resolve());

jest.mock('@/lib/breathGuidance', () => ({
  speakBreathPhase: (...args: unknown[]) => mockSpeakBreathPhase(...(args as [])),
  stopBreathVoice: (...args: unknown[]) => mockStopBreathVoice(...(args as [])),
}));

// The screen sizes its ring from the height between the system bars; expo-router
// provides the safe area in the app.
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

const engineState = (overrides: Partial<BreathEngine> = {}): BreathEngine => ({
  state: {
    phase: 'inhale',
    phaseIndex: 0,
    phaseProgress: 0.25,
    phaseRemainingSec: 3,
    cycleIndex: 0,
  },
  scale: {
    value: 0.65,
    get: () => 0.65,
    set: jest.fn(),
    addListener: jest.fn(),
    removeListener: jest.fn(),
    modify: jest.fn(),
  },
  running: false,
  started: false,
  status: 'ready',
  remainingSec: 180,
  finished: false,
  start: mockStart,
  pause: mockPause,
  reset: mockReset,
  ...overrides,
});

describe('immersive breathing trainer', () => {
  beforeEach(() => {
    mockReducedMotion = false;
    mockDimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
    mockSoundEnabled = true;
    mockScreenReader = false;
    mockPlayerStatus = 'idle';
    mockToggleSound.mockClear();
    mockTogglePlayer.mockClear();
    mockSpeakBreathPhase.mockClear();
    mockStopBreathVoice.mockClear();
    mockEngine = engineState();
    mockPatternId = 'calm';
  });

  it('warns about dizziness before a rhythm with breath holds, and only then', () => {
    mockPatternId = 'four-seven-eight';
    const hold = render(<BreatheExercise />);
    expect(
      screen.getByText('Hold without forcing. If you feel dizzy, stop and breathe normally.')
    ).toBeTruthy();
    hold.unmount();

    mockPatternId = 'calm';
    render(<BreatheExercise />);
    expect(screen.queryByText(/dizzy/)).toBeNull();
  });

  it('preserves the exercise anchors and starts from the primary action', () => {
    render(<BreatheExercise />);

    expect(screen.getByTestId(TID.Screen.BreatheExercise)).toBeTruthy();
    expect(screen.getByTestId(TID.Text.BreathePhase)).toHaveTextContent('Ready');
    expect(screen.getByTestId(TID.Text.BreathePhase).props.accessibilityLiveRegion).toBeUndefined();
    expect(screen.queryByLabelText('Cycle 1 of 18')).toBeNull();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Begin');
    expect(screen.getByTestId(TID.Button.BreatheStart).props.accessibilityHint).toBeUndefined();

    fireEvent.press(screen.getByTestId(TID.Button.BreatheStart));
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('reproduces the ready/active ambiguity before launch and keeps them distinct', () => {
    const ready = render(<BreatheExercise />);
    const readyPhase = screen.getByTestId(TID.Text.BreathePhase);

    expect(readyPhase).toHaveTextContent('Ready');
    expect(readyPhase).not.toHaveTextContent('Begin');
    expect(readyPhase).not.toHaveTextContent('Breathe in');
    expect(screen.queryByText('4')).toBeNull();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Begin');
    expect(screen.getByText('3 min')).toBeTruthy();
    expect(screen.queryByText('3:00')).toBeNull();
    ready.unmount();

    mockEngine = engineState({
      running: true,
      started: true,
      status: 'active',
      remainingSec: 176,
      state: {
        phase: 'inhale',
        phaseIndex: 0,
        phaseProgress: 0.25,
        phaseRemainingSec: 4,
        cycleIndex: 0,
      },
    });
    render(<BreatheExercise />);

    const activePhase = screen.getByTestId(TID.Text.BreathePhase);
    expect(activePhase).toHaveTextContent('Breathe in');
    expect(activePhase.props.accessibilityLiveRegion).toBeUndefined();
    expect(screen.getByText('4')).toBeTruthy();
    expect(screen.getByLabelText('Cycle 1 of 18')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Pause');
  });

  it('announces an active phase once without a live region echo', () => {
    const announce = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility');
    mockScreenReader = true;
    mockEngine = engineState({
      running: true,
      started: true,
      status: 'active',
      remainingSec: 176,
    });
    render(<BreatheExercise />);

    const phase = screen.getByTestId(TID.Text.BreathePhase);
    expect(phase.props.accessibilityLiveRegion).toBeUndefined();
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Breathe in');
    announce.mockRestore();
  });

  it('names the way out for what it does and counts no steps the exercise does not have', () => {
    const ready = render(<BreatheExercise />);

    // Before the first breath it is a plain « Back »; the player's « Stop
    // playback » named something this screen never plays.
    expect(screen.getByTestId(TID.Button.BreatheClose)).toHaveTextContent('Back');
    expect(screen.queryByText('Stop playback')).toBeNull();
    // No « 2/3 · Practise »: an exercise opened from the tab has no step 1 or 3.
    expect(screen.queryByTestId('practice.progress')).toBeNull();
    ready.unmount();

    mockEngine = engineState({ running: true, started: true, status: 'active', remainingSec: 176 });
    render(<BreatheExercise />);

    expect(screen.getByTestId(TID.Button.BreatheClose)).toHaveTextContent('End the exercise');
    expect(screen.queryByTestId('practice.progress')).toBeNull();
  });

  it('draws both states of an option, so an inactive one does not read as a label', () => {
    render(<BreatheExercise />);

    expect(screen.queryByTestId('btn.breathe.voice')).toBeNull();
    fireEvent.press(screen.getByTestId('btn.breathe.guidance'));
    // Haptics start on, voice starts off: each carries its own state mark.
    expect(screen.getByTestId('btn.breathe.haptic').props.accessibilityState).toMatchObject({ checked: true });
    expect(screen.getByTestId('btn.breathe.voice').props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByTestId('btn.breathe.haptic.state')).toBeTruthy();
    expect(screen.getByTestId('btn.breathe.voice.state')).toBeTruthy();
    expect(screen.getByTestId('btn.breathe.voice').props.className).toContain('border-hairline');
    expect(screen.getByTestId('btn.breathe.haptic').props.className).toContain('border-champagne-text');
  });

  it('keeps phase semantics and maps the same action to pause while running', () => {
    mockEngine = engineState({ running: true, started: true, status: 'active', remainingSec: 176 });
    render(<BreatheExercise />);

    const phase = screen.getByTestId(TID.Text.BreathePhase);
    expect(phase).toHaveTextContent('Breathe in');
    expect(phase.props.accessibilityRole).toBe('header');
    expect(phase.props.accessibilityLiveRegion).toBeUndefined();

    const action = screen.getByTestId(TID.Button.BreatheStart);
    expect(action).toHaveTextContent('Pause');
    expect(action.props.accessibilityHint).toBeUndefined();
    fireEvent.press(action);
    expect(mockPause).toHaveBeenCalledTimes(1);
  });

  it('exposes one native accessible sound switch without spoken guidance', () => {
    render(<BreatheExercise />);

    fireEvent.press(screen.getByTestId('btn.breathe.guidance'));
    const sound = screen.getByTestId(TID.Button.BreatheSound);
    expect(sound.props).toMatchObject({
      accessibilityRole: 'switch',
      accessibilityState: { checked: true },
    });

    fireEvent.press(sound);
    expect(mockToggleSound).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('btn.breathe.voice').props).toMatchObject({
      accessibilityRole: 'switch',
      accessibilityState: { checked: false },
      accessibilityLabel: 'Turn spoken guidance on',
    });
    expect(screen.getByTestId('btn.breathe.voice')).toHaveTextContent('Voice');
    expect(screen.getByTestId('btn.breathe.haptic').props).toMatchObject({
      accessibilityRole: 'switch',
      accessibilityState: { checked: true },
      accessibilityLabel: 'Turn vibration off',
    });
    expect(screen.getByTestId('btn.breathe.haptic')).toHaveTextContent('Vibration');
    expect(screen.getByTestId(TID.Button.BreatheSound)).toHaveTextContent('Sound');
  });

  it('lets voice-only practice speak each phase without TalkBack or ambience', () => {
    const announce = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility');
    mockSoundEnabled = false;
    mockEngine = engineState({
      running: true,
      started: true,
      status: 'active',
      remainingSec: 176,
    });
    render(<BreatheExercise />);

    fireEvent.press(screen.getByTestId('btn.breathe.guidance'));
    fireEvent.press(screen.getByTestId('btn.breathe.voice'));

    expect(mockSpeakBreathPhase).toHaveBeenCalledWith('Breathe in', 'en');
    expect(announce).not.toHaveBeenCalled();
    expect(screen.getByTestId(TID.Button.BreatheSound).props.accessibilityState).toMatchObject({
      checked: false,
    });
    announce.mockRestore();
  });

  it('never doubles TalkBack with optional TTS', () => {
    const announce = jest.spyOn(ReactNative.AccessibilityInfo, 'announceForAccessibility');
    mockScreenReader = true;
    mockEngine = engineState({
      running: true,
      started: true,
      status: 'active',
      remainingSec: 176,
    });
    render(<BreatheExercise />);

    fireEvent.press(screen.getByTestId('btn.breathe.guidance'));
    fireEvent.press(screen.getByTestId('btn.breathe.voice'));

    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith('Breathe in');
    expect(mockSpeakBreathPhase).not.toHaveBeenCalled();
    expect(mockStopBreathVoice).toHaveBeenCalled();
    announce.mockRestore();
  });

  it('stops spoken guidance on pause and unmount', () => {
    mockEngine = engineState({
      running: true,
      started: true,
      status: 'active',
      remainingSec: 176,
    });
    const view = render(<BreatheExercise />);

    fireEvent.press(screen.getByTestId('btn.breathe.guidance'));
    fireEvent.press(screen.getByTestId('btn.breathe.voice'));
    expect(mockSpeakBreathPhase).toHaveBeenCalledTimes(1);

    mockEngine = engineState({
      running: false,
      started: true,
      status: 'paused',
      remainingSec: 150,
    });
    // Mounting with the voice off already stopped it: count only what the pause does.
    mockStopBreathVoice.mockClear();
    view.rerender(<BreatheExercise />);
    expect(mockStopBreathVoice).toHaveBeenCalled();

    // While paused no phase effect holds a cleanup, so only the unmount can stop it here.
    mockStopBreathVoice.mockClear();
    view.unmount();
    expect(mockStopBreathVoice).toHaveBeenCalledTimes(1);
  });

  it('maps resume after a pause without looking like a fresh start', () => {
    mockEngine = engineState({
      running: false,
      started: true,
      status: 'paused',
      remainingSec: 150,
      state: {
        phase: 'exhale',
        phaseIndex: 1,
        phaseProgress: 0.4,
        phaseRemainingSec: 4,
        cycleIndex: 0,
      },
    });
    render(<BreatheExercise />);

    const phase = screen.getByTestId(TID.Text.BreathePhase);
    expect(phase).toHaveTextContent('Paused');
    expect(phase).not.toHaveTextContent('Breathe out');
    expect(phase).not.toHaveTextContent('Ready');
    expect(screen.queryByText('4')).toBeNull();
    expect(screen.queryByText('Next: inhale')).toBeNull();
    expect(screen.queryByLabelText('Cycle 1 of 18')).toBeNull();
    expect(screen.getByText('2:30')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Resume');
    fireEvent.press(screen.getByTestId(TID.Button.BreatheStart));
    expect(mockStart).toHaveBeenCalledTimes(1);
  });

  it('freezes phase semantics while paused instead of looking still active', () => {
    mockEngine = engineState({
      running: false,
      started: true,
      status: 'paused',
      remainingSec: 176,
      state: {
        phase: 'inhale',
        phaseIndex: 0,
        phaseProgress: 0.25,
        phaseRemainingSec: 4,
        cycleIndex: 0,
      },
    });
    render(<BreatheExercise />);

    const phase = screen.getByTestId(TID.Text.BreathePhase);
    expect(phase).toHaveTextContent('Paused');
    expect(phase).not.toHaveTextContent('Breathe in');
    expect(screen.queryByText('4')).toBeNull();
    expect(screen.queryByText('Next: exhale')).toBeNull();
    expect(screen.queryByLabelText('Cycle 1 of 18')).toBeNull();
    expect(screen.getByText('2:56')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Resume');
  });

  it('records a completed minute once and exits without silently starting another', () => {
    const view = render(<BreatheExercise />);
    fireEvent.press(screen.getByText('1 min'));
    mockEngine = engineState({
      started: true, status: 'finished', finished: true, remainingSec: 0,
    });
    view.rerender(<BreatheExercise />);
    view.rerender(<BreatheExercise />);

    expect(mockRecord).toHaveBeenCalledTimes(1);
    expect(mockRecord).toHaveBeenCalledWith({ patternId: 'calm', seconds: 60 });
    expect(screen.getByTestId(TID.Text.BreathePhase)).toHaveTextContent('1 min complete');
    expect(screen.queryByText('0:00')).toBeNull();
    expect(screen.queryByTestId('btn.breathe.guidance')).toBeNull();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Finish');
    fireEvent.press(screen.getByTestId(TID.Button.BreatheStart));
    expect(mockExit).toHaveBeenCalledWith('/(drawer)/(tabs)/breathe');
    expect(mockReset).not.toHaveBeenCalled();
    expect(mockStart).not.toHaveBeenCalled();
  });

  it('resets a completed exercise only when explicitly choosing a new duration', () => {
    mockEngine = engineState({ started: true, status: 'finished', finished: true, remainingSec: 0 });
    render(<BreatheExercise />);
    expect(screen.getByTestId(TID.Text.BreathePhase)).toHaveTextContent('3 min complete');
    fireEvent.press(screen.getByTestId('btn.breathe.duration'));
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(mockStart).not.toHaveBeenCalled();
  });

  it.each([1.6, 2])(
    'keeps essential type scale at %sx instead of clamping it',
    (fontScale) => {
      mockDimensions = {
        width: 390,
        height: 844,
        scale: 3,
        fontScale,
      };
      // React Native leaves text unclamped when the multiplier is unset or 0.
      const expectScalesTo = (multiplier: number | undefined) => {
        if (multiplier === undefined || multiplier === 0) return;
        expect(multiplier).toBeGreaterThanOrEqual(fontScale);
      };

      render(<BreatheExercise />);
      const phase = screen.getByTestId(TID.Text.BreathePhase);
      expect(phase).toHaveTextContent('Ready');
      expectScalesTo(phase.props.maxFontSizeMultiplier);

      expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Begin');
      expectScalesTo(screen.getByText('Begin').props.maxFontSizeMultiplier);
    }
  );

  it('pauses a playing session before the trainer takes over the soundscape', () => {
    mockPlayerStatus = 'playing';
    render(<BreatheExercise />);

    fireEvent.press(screen.getByTestId(TID.Button.BreatheStart));

    expect(mockTogglePlayer).toHaveBeenCalledTimes(1);
    expect(mockStart).toHaveBeenCalledTimes(1);
    expect(mockTogglePlayer.mock.invocationCallOrder[0]).toBeLessThan(
      mockStart.mock.invocationCallOrder[0]
    );
  });

  it('replaces the animated ring with a static gauge under reduced motion', () => {
    mockReducedMotion = true;
    mockEngine = engineState({ running: true, started: true, status: 'active', remainingSec: 176 });
    const view = render(<BreatheExercise />);

    expect(view.UNSAFE_getByType(BreathGauge)).toBeTruthy();
    expect(view.root.findAllByType(BreathRing)).toHaveLength(0);
    expect(screen.getByText('3')).toBeTruthy();
  });

  it('still shows a moving halo on short phones when motion is enabled', () => {
    mockDimensions = {
      width: 320, height: 568, scale: 2, fontScale: 1,
    };
    mockEngine = engineState({ running: true, started: true, status: 'active', remainingSec: 176 });
    const view = render(<BreatheExercise />);
    expect(view.root.findByType(BreathRing).props.scale).toBe(mockEngine.scale);
    expect(screen.getByTestId(TID.Text.BreathePhase)).toHaveTextContent('Breathe in');
    expect(screen.getByText('3')).toBeTruthy();
    expect(screen.getByText('2:56')).toBeTruthy();
  });

  it('uses the compact trainer at large Dynamic Type without losing controls', () => {
    mockDimensions = {
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 3,
    };

    const view = render(<BreatheExercise />);

    expect(screen.queryByText('Calming')).toBeNull();
    expect(view.UNSAFE_queryByType(BreathGauge)).toBeNull();
    expect(view.root.findAllByType(BreathRing)).toHaveLength(0);
    expect(screen.getByText('3 min')).toBeTruthy();
    expect(screen.queryByText('3:00')).toBeNull();
    expect(screen.queryByLabelText('Cycle 1 of 18')).toBeNull();
    const compactColumn = screen.getByTestId(TID.Screen.BreatheExercise);
    expect(compactColumn.props.horizontal).toBeFalsy();
    expect(screen.getByTestId(TID.Button.BreatheStart)).toHaveTextContent('Begin');
    fireEvent.press(screen.getByTestId('btn.breathe.guidance'));
    expect(screen.getByTestId('btn.breathe.voice')).toBeTruthy();
    expect(screen.getByTestId('btn.breathe.haptic')).toBeTruthy();
    expect(
      screen.getByTestId(TID.Text.BreathePhase).props.maxFontSizeMultiplier ?? 2
    ).toBeGreaterThanOrEqual(2);
  });

});
