/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { AppState, type AppStateStatus } from 'react-native';

import { CUE_MS, useFilmPlayback } from '../useFilmPlayback';

const originalState = AppState.currentState;
let onChange: (state: AppStateStatus) => void;
const remove = jest.fn();

beforeEach(() => {
  remove.mockClear();
  jest.useFakeTimers();
  AppState.currentState = 'active';
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
    onChange = listener;
    return { remove };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
  AppState.currentState = originalState;
});

function advance(ms: number) {
  act(() => { jest.advanceTimersByTime(ms); });
}

function changeState(state: AppStateStatus) {
  AppState.currentState = state;
  act(() => onChange(state));
}

it('waits for the renderer, advances at cue boundaries and replays after the final frame', () => {
  const { result, rerender } = renderHook(ready => useFilmPlayback(ready, false), { initialProps: false });
  advance(12000);
  expect(result.current).toMatchObject({ playing: false, cue: 0, offsetMs: 0 });
  rerender(true);
  const firstFrame = result.current;
  expect(firstFrame.playing).toBe(true);
  advance(5999);
  expect(result.current).toBe(firstFrame);
  advance(1);
  expect(result.current).toMatchObject({ playing: true, cue: 1, offsetMs: 6000 });
  advance(18000);
  expect(result.current).toMatchObject({ playing: false, ended: true, cue: 3, offsetMs: 24000 });
  act(() => result.current.toggle());
  expect(result.current).toMatchObject({ playing: true, ended: false, cue: 0, offsetMs: 0 });
});

it('keeps elapsed time when paused and plays only the remainder of the current cue', () => {
  const { result } = renderHook(() => useFilmPlayback(true, false));
  advance(2500);
  act(() => result.current.toggle());
  advance(30000);
  expect(result.current).toMatchObject({ playing: false, cue: 0, offsetMs: 2500 });
  act(() => result.current.toggle());
  advance(3500);
  expect(result.current).toMatchObject({ playing: true, cue: 1, offsetMs: 6000 });
});

it('seeks to a cue without starting or stopping playback', () => {
  const { result } = renderHook(() => useFilmPlayback(true, false));
  advance(1500);
  act(() => result.current.seek(2));
  expect(result.current).toMatchObject({ playing: true, cue: 2, offsetMs: 12000 });
  advance(CUE_MS);
  expect(result.current.cue).toBe(3);
  act(() => result.current.pause());
  act(() => result.current.seek(1));
  advance(12000);
  expect(result.current).toMatchObject({ playing: false, cue: 1, offsetMs: 6000 });
});

it('allows explicit play with reduced motion but never autoplays after disabling it', () => {
  const { result, rerender } = renderHook(reduced => useFilmPlayback(true, reduced), { initialProps: true });
  expect(result.current.playing).toBe(false);
  act(() => result.current.toggle());
  advance(CUE_MS);
  expect(result.current).toMatchObject({ playing: true, cue: 1 });
  rerender(false);
  rerender(true);
  expect(result.current.playing).toBe(false);
  rerender(false);
  expect(result.current.playing).toBe(false);
});

it('stays paused after leaving the foreground and releases its subscription and timers', () => {
  const { result, unmount } = renderHook(() => useFilmPlayback(true, false));
  advance(7400);
  changeState('inactive');
  changeState('background');
  advance(9000);
  changeState('active');
  expect(result.current).toMatchObject({ playing: false, cue: 1, offsetMs: 7400 });
  act(() => result.current.toggle());
  expect(result.current.playing).toBe(true);
  unmount();
  expect(remove).toHaveBeenCalled();
  expect(jest.getTimerCount()).toBe(0);
});

it('does not autoplay when the film finishes loading in the background', () => {
  AppState.currentState = 'background';
  const { result } = renderHook(() => useFilmPlayback(true, false));
  changeState('active');
  expect(result.current.playing).toBe(false);
});

it('pauses if the renderer disappears and reserves autoplay for the first load', () => {
  const { result, rerender } = renderHook(ready => useFilmPlayback(ready, false), { initialProps: true });
  advance(1250);
  rerender(false);
  act(() => result.current.toggle());
  advance(CUE_MS);
  rerender(true);
  expect(result.current).toMatchObject({ playing: false, cue: 0, offsetMs: 1250 });
});
