/* @jest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { AppState } from 'react-native';

import { evaluateLucidSafetyPolicy } from '@/apps/lucid/core/lib/safety';
import { createLucidSignalTrainingPlan } from '@/apps/lucid/features/signal-training/model';
import { useLucidSignalTraining } from '@/apps/lucid/features/signal-training/useLucidSignalTraining';

const mockPlay = jest.fn();
const mockStop = jest.fn();
const mockActivate = jest.fn();
const mockDeactivate = jest.fn();

jest.mock('@/apps/lucid/core/hooks/useLucidCuePlayer', () => ({
  useLucidCuePlayer: () => ({ isLoaded: true, isPlaying: false, play: mockPlay, stop: mockStop }),
}));
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: (...args: unknown[]) => mockActivate(...args),
  deactivateKeepAwake: (...args: unknown[]) => mockDeactivate(...args),
}));

const policyFor = (sleepIsFragile: boolean) =>
  evaluateLucidSafetyPolicy({
    recoveryRequested: false,
    recentSleepDegraded: false,
    sleepIsFragile,
    hearingConcern: false,
    audioConsented: true,
  });
const plan = createLucidSignalTrainingPlan({ length: 'short', practicedBefore: true });
const experiments: { cueOutcome?: string }[] = [];

function mount() {
  const onComplete = jest.fn();
  const view = renderHook(
    ({ fragile }) =>
      useLucidSignalTraining({
        volume: 0.25,
        safety: {
          acknowledged: true,
          playbackRoute: 'speaker',
          sleepIsFragile: fragile,
          hearingConcern: false,
        },
        policy: policyFor(fragile),
        experiments,
        onComplete,
      }),
    { initialProps: { fragile: false } }
  );
  return { ...view, onComplete };
}

/** One tick per render, as on a phone. */
async function advance(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += 500) {
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
  }
}

describe('useLucidSignalTraining', () => {
  let changeAppState: (state: 'active' | 'background') => void = () => undefined;

  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockPlay.mockResolvedValue(undefined);
    mockStop.mockResolvedValue(undefined);
    mockActivate.mockResolvedValue(undefined);
    mockDeactivate.mockResolvedValue(undefined);
    jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, listener: never) => {
      changeAppState = listener;
      return { remove: jest.fn() };
    }) as never);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('plays tonight’s own chime on schedule, then completes once and lets the phone sleep', async () => {
    const { result, onComplete } = mount();
    act(() => result.current.start(plan));
    expect(mockActivate).toHaveBeenCalledTimes(1);
    expect(mockPlay).not.toHaveBeenCalled();
    await advance(5_000);
    expect(mockPlay).toHaveBeenCalledWith('lucid_cue_chime_low.wav', 1_200);
    expect(result.current.moment).toEqual({ phase: 'guided', guidance: 'recap' });
    await advance(60_000);
    expect(mockPlay).toHaveBeenCalledTimes(2);
    expect(result.current.moment).toEqual({ phase: 'rest' });
    await advance(plan.durationMs);
    expect(result.current.status).toBe('done');
    expect(mockPlay).toHaveBeenCalledTimes(plan.cues.length);
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(mockDeactivate).toHaveBeenCalled();
  });

  it('pauses in the background and resumes where it stopped, without catching up', async () => {
    const { result } = mount();
    act(() => result.current.start(plan));
    await advance(10_000);
    act(() => changeAppState('background'));
    expect(result.current.status).toBe('paused');
    await advance(120_000);
    expect(mockPlay).toHaveBeenCalledTimes(1);
    act(() => result.current.resume());
    await advance(54_000);
    expect(mockPlay).toHaveBeenCalledTimes(1);
    await advance(2_000);
    expect(mockPlay).toHaveBeenCalledTimes(2);
  });

  it('plays one sound, not a burst, after a late timer', async () => {
    const { result } = mount();
    act(() => result.current.start(plan));
    act(() => jest.setSystemTime(Date.now() + 200_000));
    await advance(500);
    expect(mockPlay).toHaveBeenCalledTimes(1);
  });

  it('pauses when a sound fails and plays that sound again on resume', async () => {
    const { result } = mount();
    mockPlay.mockRejectedValueOnce(new Error('audio_not_loaded'));
    act(() => result.current.start(plan));
    await advance(5_000);
    expect(result.current).toMatchObject({ failed: true, status: 'paused' });
    act(() => result.current.resume());
    await advance(500);
    expect(result.current).toMatchObject({ failed: false, status: 'running' });
    expect(mockPlay).toHaveBeenCalledTimes(2);
  });

  it('plays nothing more once a sleep concern is saved', async () => {
    const { result, rerender } = mount();
    act(() => result.current.start(plan));
    await advance(5_000);
    rerender({ fragile: true });
    await advance(60_000);
    expect(mockPlay).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('paused');
  });
});
