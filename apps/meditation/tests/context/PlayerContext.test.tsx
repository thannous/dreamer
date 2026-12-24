/* eslint-disable @typescript-eslint/no-require-imports -- Jest hoists module factories above imports. */
import { act, render, renderHook, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';
import { AppState } from 'react-native';

import { MiniPlayer } from '@/components/player/MiniPlayer';
import { PlayerControls } from '@/components/player/PlayerControls';
import { PlayerProvider, usePlayer, usePlayerCommands, usePlayerState, usePlayerProgress } from '@/context/PlayerContext';
import { fadeVolume } from '@/lib/audio';
import { TID } from '@/lib/testIDs';
import * as audio from '@/services/audioService';

const mockRecordProgress = jest.fn().mockResolvedValue(undefined);
const mockRecordPractice = jest.fn().mockResolvedValue(undefined);
const mockReplace = jest.fn();
let playbackListener: ((status: Record<string, unknown>) => void) | null = null;

jest.mock('expo-router', () => ({
  useRouter: () => ({ replace: mockReplace, push: jest.fn() }),
  useSegments: () => ['(drawer)', '(tabs)'],
}));

jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageCode: 'en' }],
}));

jest.mock('@/components/session/SessionArtwork', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SessionArtwork: () => React.createElement(View, { testID: 'session-artwork' }),
  };
});

jest.mock('@/context/LibraryContext', () => ({
  useLibraryCommands: () => ({
    recordProgress: mockRecordProgress,
    recordPractice: mockRecordPractice,
  }),
}));

jest.mock('@/services/audioService', () => ({
  configureAudioSession: jest.fn().mockResolvedValue(undefined),
  resolvePlayableSource: jest.fn(async (source) => source),
  createSessionPlayer: jest.fn(() => ({
    currentTime: 0,
    duration: 600,
    playing: false,
    volume: 1,
    loop: false,
    addListener: jest.fn((_eventName: string, listener: typeof playbackListener) => {
      playbackListener = listener;
      return { remove: jest.fn() };
    }),
    remove: jest.fn(),
  })),
  createPlayer: jest.fn(() => ({
    currentTime: 0,
    duration: 300,
    playing: false,
    volume: 1,
    loop: false,
    addListener: jest.fn(),
    remove: jest.fn(),
  })),
  play: jest.fn((player: { playing: boolean }) => {
    player.playing = true;
  }),
  pause: jest.fn((player: { playing: boolean }) => {
    player.playing = false;
  }),
  seekTo: jest.fn().mockResolvedValue(undefined),
  setRate: jest.fn(),
  setVolume: jest.fn(),
  setLoop: jest.fn(),
  release: jest.fn(),
}));

describe('PlayerContext world continuity', () => {
  let appStateHandler: ((next: string) => void) | null = null;

  beforeEach(() => {
    playbackListener = null;
    appStateHandler = null;
    mockRecordProgress.mockClear();
    mockRecordPractice.mockClear();
    mockReplace.mockClear();
    jest.clearAllMocks();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((event, listener) => {
      if (event === 'change') appStateHandler = listener as (next: string) => void;
      return { remove: jest.fn() };
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('persists completion against the opened session and carries its world to the finish route', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(result.current.worldId).toBe('constellation'));
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value;
    expect(audio.createSessionPlayer).toHaveBeenCalledWith(
      expect.anything(),
      600,
      241,
      500,
      expect.objectContaining({
        title: 'Bringing the breath down',
        artist: 'Noctalia Meditation',
        albumTitle: 'Constellation',
      })
    );
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0.24);
    expect(playbackListener).not.toBeNull();

    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 580_000);
    act(() => {
      playbackListener?.({
        currentTime: 580,
        duration: 600,
        playing: false,
        didJustFinish: true,
      });
    });

    expect(mockRecordProgress).toHaveBeenCalledWith('sleep-descent', 580, true, {
      id: expect.any(String), seconds: 580,
    });
    expect(mockReplace).toHaveBeenCalledWith(
      '/session-complete?id=sleep-descent&worldId=constellation&listenedSec=580'
    );
    expect(audio.release).toHaveBeenCalledWith(primaryPlayer);
    expect(result.current.session).toBeNull();
    expect(result.current.status).toBe('idle');
    expect(result.current.positionSec).toBe(0);
  });

  it('replays a finished session from the start instead of seeking into a dead loop', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 580, 'constellation', { id: 'finished', seconds: 580 });
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(result.current.positionSec).toBe(0));
    expect(audio.seekTo).not.toHaveBeenCalled();
    expect(audio.play).toHaveBeenCalled();
    act(() => result.current.close());
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 0, false, {
      id: expect.not.stringMatching(/^finished$/), seconds: 0,
    });
  });

  it.each([535, 540])('keeps %i seconds and one practice after rewinding, closing and reopening at zero', async (heard) => {
    const { LibraryProvider, useLibrary } =
      jest.requireActual<typeof import('@/context/LibraryContext')>('@/context/LibraryContext');
    const library = renderHook(useLibrary, { wrapper: LibraryProvider });
    await waitFor(() => expect(library.result.current.loaded).toBe(true));
    mockRecordProgress.mockImplementation(library.result.current.recordProgress);
    try {
      const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
      const now = Date.now();
      const time = jest.spyOn(Date, 'now').mockReturnValue(now);
      const tick = (position: number) => playbackListener?.({
        currentTime: position, duration: 600, playing: true, didJustFinish: false,
      });
      act(() => result.current.open('sleep-descent'));
      await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
      time.mockReturnValue(now + heard * 1000);
      await act(async () => {
        tick(heard);
        result.current.seekTo(0);
        result.current.close();
        await Promise.all(mockRecordProgress.mock.results.map(({ value }) => value));
      });
      const saved = library.result.current.progress['sleep-descent'];
      expect(saved.positionSec).toBe(0);
      expect(saved.listening?.seconds).toBe(heard);
      expect(saved.completedCount).toBe(heard >= 540 ? 1 : 0);

      act(() => result.current.open('sleep-descent', saved.positionSec, 'constellation', saved.listening));
      await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(2));
      time.mockReturnValue(now + (heard + 10) * 1000);
      await act(async () => {
        tick(10);
        await Promise.all(mockRecordProgress.mock.results.map(({ value }) => value));
      });
      const { progress, practiceLog } = library.result.current;
      expect(progress['sleep-descent'].listening).toEqual({ id: saved.listening?.id, seconds: heard + 10 });
      expect(progress['sleep-descent'].completedCount).toBe(1);
      expect(practiceLog).toEqual([expect.objectContaining({
        listeningId: saved.listening?.id, seconds: heard + 10,
      })]);
    } finally {
      mockRecordProgress.mockResolvedValue(undefined);
    }
  });

  it('keeps the live position, listening and timer when resuming in a different world', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    act(() => result.current.open('sleep-descent', 80, 'constellation', { id: 'listening', seconds: 17 }));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    act(() => playbackListener?.({ currentTime: 80, duration: 600, playing: true }));
    act(() => result.current.toggle());
    act(() => result.current.seekTo(92));
    act(() => result.current.setFadeTimer(5));
    act(() => result.current.open('sleep-descent', 'current', 'dawn'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(2));
    const dawn = jest.mocked(audio.createSessionPlayer).mock.results[1].value;
    expect(audio.createSessionPlayer).toHaveBeenLastCalledWith(expect.anything(), 600, 90, 500, expect.anything());
    expect(audio.setRate).toHaveBeenCalledWith(dawn, 1.06);
    expect(audio.play).toHaveBeenCalledWith(dawn);
    expect(result.current.positionSec).toBe(92);
    expect(result.current.worldId).toBe('dawn');
    expect(result.current.fadeMinutes).toBe(5);
    expect(audio.seekTo).toHaveBeenLastCalledWith(expect.anything(), 92);
    act(() => result.current.seekTo(120));
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 120, false, {
      id: 'listening', seconds: 17,
    });
  });

  it('keeps rapid mix edits paused until the user explicitly resumes both layers', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    const mix = { primary: 'stream', secondary: 'rain', primaryLevel: 0.8, secondaryLevel: 0.2 } as const;
    const edited = { ...mix, primary: 'mist' } as const;
    act(() => result.current.open('free-30', 123, 'dawn', { id: 'existing', seconds: 100 }, mix));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    act(() => playbackListener?.({ currentTime: 123, duration: 1800, playing: true }));
    act(() => result.current.toggle());
    act(() => result.current.setFadeTimer(10));
    jest.mocked(audio.play).mockClear();
    act(() => {
      result.current.open('free-30', 'current', 'dawn', undefined, { ...mix, primaryLevel: 0.4 });
      result.current.open('free-30', 'current', 'dawn', undefined, edited);
    });
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(2));
    expect(result.current.status).toBe('paused');
    expect(result.current.mix).toEqual(edited);
    expect(result.current.positionSec).toBe(123);
    expect(result.current.fadeRemainingSec).toBe(600);
    expect(audio.play).not.toHaveBeenCalled();
    expect(mockRecordProgress).toHaveBeenLastCalledWith('free-30', 123, false, {
      id: 'existing', seconds: 100, mix: edited,
    });
    act(() => result.current.toggle());
    expect(audio.play).toHaveBeenCalledWith(jest.mocked(audio.createSessionPlayer).mock.results[1].value);
    expect(audio.play).toHaveBeenCalledWith(jest.mocked(audio.createPlayer).mock.results[1].value);
  });

  it('keeps the requested sound mix through a pause and clears it on a new world session', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    const mix = { primary: 'stream', secondary: 'rain', primaryLevel: 0.8, secondaryLevel: 0.2 } as const;
    act(() => result.current.open('focus-thread', 0, 'forest', undefined, mix));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    const primary = jest.mocked(audio.createSessionPlayer).mock.results[0].value;
    const secondary = jest.mocked(audio.createPlayer).mock.results[0].value;
    expect(audio.createSessionPlayer).toHaveBeenCalledWith(expect.anything(), 600, 90, 500, expect.anything());
    expect(audio.setVolume).toHaveBeenCalledWith(primary, 0.24);
    expect(audio.setVolume).toHaveBeenCalledWith(secondary, 0.06);
    act(() => playbackListener?.({ currentTime: 40, duration: 600, playing: true }));
    act(() => result.current.toggle());
    expect(result.current.status).toBe('paused');
    expect(result.current.mix).toEqual(mix);
    act(() => result.current.toggle());
    expect(result.current.mix).toEqual(mix);
    act(() => result.current.open('focus-thread', 'current', 'forest'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(2));
    expect(result.current.mix).toBeUndefined();
    expect(result.current.positionSec).toBe(40);
    const overlay = jest.mocked(audio.createPlayer).mock.results[1].value;
    // The session's glass overlay replaces the default forest texture.
    expect(audio.setVolume).toHaveBeenCalledWith(overlay, 0.14);
    expect(audio.release).toHaveBeenCalledWith(secondary);
  });

  it('releases lock-screen controls if setting up the secondary layer throws', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    jest.mocked(audio.createPlayer).mockImplementationOnce(() => { throw new Error('texture unavailable'); });
    act(() => result.current.open('sleep-descent', 0, 'forest'));
    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    const primary = jest.mocked(audio.createSessionPlayer).mock.results[0].value;
    expect(audio.release).toHaveBeenCalledWith(primary);
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('resumes a free timer, persists its mix, and starts a fresh mix at zero when requested', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    const mix = { primary: 'ocean', secondary: null, primaryLevel: 0.6, secondaryLevel: 0 } as const;
    const previous = { id: 'existing', seconds: 800, mix };
    act(() => result.current.open('free-60', 845, 'forest', previous, mix));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    expect(audio.createSessionPlayer).toHaveBeenCalledWith(expect.anything(), 3600, 300, 500, expect.anything());
    expect(audio.createPlayer).not.toHaveBeenCalled();
    expect(audio.seekTo).toHaveBeenCalledWith(expect.anything(), 845);
    act(() => playbackListener?.({ currentTime: 845, duration: 3600, playing: true }));
    act(() => result.current.toggle());
    expect(mockRecordProgress).toHaveBeenLastCalledWith('free-60', 845, false, previous);
    const fresh = { ...mix, primary: 'aurora' } as const;
    // An explicit start from the timer omits the previous listening.
    act(() => result.current.open('free-60', 0, 'forest', undefined, fresh));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(2));
    expect(result.current.positionSec).toBe(0);
    expect(result.current.mix).toEqual(fresh);
    expect(audio.seekTo).toHaveBeenCalledTimes(1);
    act(() => result.current.close());
    expect(mockRecordProgress).toHaveBeenLastCalledWith('free-60', 0, false, {
      id: expect.not.stringMatching(/^existing$/), seconds: 0, mix: fresh,
    });
    expect(result.current.mix).toBeUndefined();
  });

  it('ignores malformed seeks without persisting or stalling the active track', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    act(() => result.current.open('gratitude-three', 0, 'dawn'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    mockRecordProgress.mockClear();
    act(() => result.current.seekTo(Number.NaN));
    expect(mockRecordProgress).not.toHaveBeenCalled();
    expect(audio.seekTo).not.toHaveBeenCalled();
    act(() => playbackListener?.({ currentTime: 3, duration: 300, playing: true, didJustFinish: false }));
    expect(result.current.positionSec).toBe(3);
  });

  it('does not count a paused jump to 92%, even if the remaining seconds finish normally', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    act(() => result.current.open('gratitude-three', 62, 'dawn', { id: 'existing', seconds: 62 }));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    const tick = (currentTime: number, playing: boolean, didJustFinish = false) =>
      playbackListener?.({ currentTime, duration: 300, playing, didJustFinish });
    act(() => tick(62, true));
    act(() => result.current.toggle());
    act(() => result.current.seekTo(276));
    act(() => tick(276, false));
    expect(mockRecordProgress).toHaveBeenLastCalledWith('gratitude-three', 276, false, {
      id: 'existing', seconds: 62,
    });
    act(() => result.current.toggle());
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 24_000);
    act(() => tick(300, false, true));
    expect(mockRecordProgress).toHaveBeenLastCalledWith('gratitude-three', 300, false, {
      id: 'existing', seconds: 86,
    });
    expect(mockRecordProgress.mock.calls.some(([, , earned]) => earned)).toBe(false);
    expect(mockReplace).toHaveBeenCalledWith('/session-complete?id=gratitude-three&worldId=dawn&listenedSec=86');
  });

  it('can leave the exact end of a paused track without waiting for another native tick', async () => {
    const { result } = renderHook(usePlayer, { wrapper: PlayerProvider });
    act(() => result.current.open('gratitude-three', 62, 'dawn', { id: 'existing', seconds: 62 }));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    const detached = playbackListener;
    act(() => detached?.({ currentTime: 62, duration: 300, playing: true, didJustFinish: false }));
    act(() => result.current.toggle());
    act(() => result.current.seekTo(300));
    expect(result.current.status).toBe('idle');
    expect(mockRecordProgress).toHaveBeenLastCalledWith('gratitude-three', 300, false, {
      id: 'existing', seconds: 62,
    });
    expect(mockReplace).toHaveBeenCalledWith('/session-complete?id=gratitude-three&worldId=dawn&listenedSec=62');
    act(() => detached?.({ currentTime: 300, duration: 300, playing: false, didJustFinish: true }));
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('resumes an in-progress session at the saved position', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 120, 'constellation');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(result.current.positionSec).toBe(120));
    expect(audio.seekTo).toHaveBeenCalledWith(
      jest.mocked(audio.createSessionPlayer).mock.results[0].value,
      120
    );
  });

  it('falls back to the native position when the initial resume seek fails', async () => {
    jest.mocked(audio.seekTo).mockRejectedValueOnce(new Error('seek unavailable'));
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 120, 'constellation');
    });

    await waitFor(() => expect(audio.seekTo).toHaveBeenCalled());
    await waitFor(() => expect(result.current.positionSec).toBe(0));
    expect(mockRecordProgress.mock.calls.at(-1)).toEqual(['sleep-descent', 0, false, expect.any(Object)]);
  });

  it('persists an explicit backward seek as the resume base even after a stale native tick', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('anxiety-ground', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value as {
      playing: boolean;
      currentTime: number;
    };

    act(() => {
      playbackListener?.({
        currentTime: 445,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.positionSec).toBe(445);
    expect(mockRecordProgress).toHaveBeenCalledWith('anxiety-ground', 445, false, expect.any(Object));

    act(() => result.current.toggle());
    expect(result.current.status).toBe('paused');

    act(() => result.current.seekTo(37));
    expect(result.current.positionSec).toBe(37);
    expect(audio.seekTo).toHaveBeenCalledWith(primaryPlayer, 37);
    expect(mockRecordProgress).toHaveBeenCalledWith('anxiety-ground', 37, false, expect.any(Object));

    act(() => {
      playbackListener?.({
        currentTime: 445,
        duration: 600,
        playing: false,
        didJustFinish: false,
      });
    });
    expect(result.current.positionSec).toBe(37);
    expect(mockRecordProgress.mock.calls.at(-1)).toEqual(['anxiety-ground', 37, false, expect.any(Object)]);

    act(() => {
      appStateHandler?.('background');
    });
    expect(mockRecordProgress.mock.calls.at(-1)).toEqual(['anxiety-ground', 37, false, expect.any(Object)]);
    expect(mockRecordProgress.mock.calls.filter((call) => call[2] === true)).toHaveLength(0);

    const savedPosition = mockRecordProgress.mock.calls.at(-1)?.[1] as number;
    act(() => {
      result.current.close();
    });
    act(() => {
      result.current.open('anxiety-ground', savedPosition, 'forest');
    });
    await waitFor(() =>
      expect(audio.seekTo).toHaveBeenCalledWith(
        jest.mocked(audio.createSessionPlayer).mock.results.at(-1)?.value,
        37
      )
    );
    expect(result.current.positionSec).toBe(37);
    expect(mockRecordPractice).not.toHaveBeenCalled();
  });

  it('clears a failed explicit seek and restores the native position', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('anxiety-ground', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value as {
      currentTime: number;
    };
    primaryPlayer.currentTime = 83;

    act(() => {
      playbackListener?.({
        currentTime: 83,
        duration: 600,
        playing: false,
        didJustFinish: false,
      });
    });
    jest.mocked(audio.seekTo).mockRejectedValueOnce(new Error('seek unavailable'));

    act(() => result.current.seekTo(37));
    expect(result.current.positionSec).toBe(37);
    await waitFor(() => expect(result.current.positionSec).toBe(83));
    expect(mockRecordProgress.mock.calls.at(-1)).toEqual(['anxiety-ground', 83, false, expect.any(Object)]);
  });

  it('layers the forest texture and lets the user silence and restore it', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('anxiety-ground', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(result.current.worldId).toBe('forest'));
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value;
    const texturePlayer = jest.mocked(audio.createPlayer).mock.results[0].value;
    expect(audio.createPlayer).toHaveBeenCalledTimes(1);
    expect(audio.setLoop).toHaveBeenCalledWith(texturePlayer, true);
    expect(audio.setRate).toHaveBeenCalledWith(texturePlayer, 0.92);
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0.26);
    expect(audio.setVolume).toHaveBeenCalledWith(texturePlayer, 0.11);
    expect(audio.play).toHaveBeenCalledWith(texturePlayer);

    act(() => result.current.toggleSound());
    await waitFor(() => expect(result.current.soundEnabled).toBe(false));
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0);
    expect(audio.pause).toHaveBeenCalledWith(texturePlayer);

    act(() => {
      playbackListener?.({
        currentTime: 1,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    act(() => result.current.toggleSound());
    await waitFor(() => expect(result.current.soundEnabled).toBe(true));
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0.26);
    expect(audio.play).toHaveBeenCalledWith(texturePlayer);
  });
  it('marks the session unavailable when native playback reports an error', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());

    act(() => {
      playbackListener?.({
        currentTime: 0,
        duration: 600,
        playing: false,
        didJustFinish: false,
        error: 'Source error',
      });
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
  });


  it('marks the session unavailable when the audio cache fails before playback', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });
    jest.mocked(audio.resolvePlayableSource).mockRejectedValueOnce(new Error('cache failed'));

    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });

    await waitFor(() => expect(result.current.status).toBe('unavailable'));
    expect(audio.createSessionPlayer).not.toHaveBeenCalled();
    expect(audio.play).not.toHaveBeenCalled();
  });

  it('toggles pause and resume without duplicating a practised log', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value;

    const now = Date.now();
    const time = jest.spyOn(Date, 'now').mockReturnValue(now + 12_000);
    act(() => {
      playbackListener?.({
        currentTime: 12,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('playing');

    act(() => result.current.toggle());
    expect(audio.pause).toHaveBeenCalledWith(primaryPlayer);
    expect(result.current.status).toBe('paused');
    expect(mockRecordProgress).toHaveBeenCalledWith('sleep-descent', 12, false, expect.any(Object));

    act(() => result.current.toggle());
    expect(audio.play).toHaveBeenCalledWith(primaryPlayer);
    expect(result.current.status).toBe('playing');

    time.mockReturnValue(now + 540_000);
    act(() => {
      playbackListener?.({
        currentTime: 540,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    time.mockReturnValue(now + 550_000);
    act(() => {
      playbackListener?.({
        currentTime: 550,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });

    const earned = mockRecordProgress.mock.calls.filter((call) => call[2] === true);
    expect(earned.map((call) => call[3].seconds)).toEqual([540, 550]);
    expect(earned[1][3].id).toBe(earned[0][3].id);
    expect(mockRecordPractice).not.toHaveBeenCalled();
  });

  it('keeps playing in the background and only persists the latest position', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value;
    expect(audio.createSessionPlayer).toHaveBeenCalledWith(
      expect.anything(),
      600,
      241,
      500,
      expect.objectContaining({
        title: 'Bringing the breath down',
        artist: 'Noctalia Meditation',
        albumTitle: 'Constellation',
      })
    );

    act(() => {
      playbackListener?.({
        currentTime: 20,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('playing');

    expect(appStateHandler).not.toBeNull();
    act(() => {
      appStateHandler?.('background');
    });

    expect(audio.pause).not.toHaveBeenCalledWith(primaryPlayer);
    expect(result.current.status).toBe('playing');
    expect(mockRecordProgress).toHaveBeenCalledWith('sleep-descent', 20, false, expect.any(Object));
  });

  it('mirrors lock-screen pause onto the layered texture without duplicating practice', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('anxiety-ground', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const texturePlayer = jest.mocked(audio.createPlayer).mock.results[0].value;

    act(() => {
      playbackListener?.({
        currentTime: 18,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('playing');

    act(() => {
      playbackListener?.({
        currentTime: 19,
        duration: 600,
        playing: false,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('paused');
    expect(audio.pause).toHaveBeenCalledWith(texturePlayer);
    expect(mockRecordPractice).not.toHaveBeenCalled();
  });

  it('resyncs a native interruption on AppState active so hidden chrome can return', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('anxiety-ground', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value as {
      playing: boolean;
      currentTime: number;
    };
    const texturePlayer = jest.mocked(audio.createPlayer).mock.results[0].value;

    act(() => {
      playbackListener?.({
        currentTime: 83,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('playing');
    expect(result.current.positionSec).toBe(83);

    act(() => {
      appStateHandler?.('background');
    });
    expect(result.current.status).toBe('playing');

    primaryPlayer.playing = false;
    primaryPlayer.currentTime = 83.916;
    const progressCalls = mockRecordProgress.mock.calls.length;

    act(() => {
      appStateHandler?.('active');
    });

    expect(result.current.status).toBe('paused');
    expect(result.current.positionSec).toBe(83.916);
    expect(audio.pause).toHaveBeenCalledWith(texturePlayer);
    expect(mockRecordProgress.mock.calls.length).toBeGreaterThan(progressCalls);
    expect(mockRecordProgress).toHaveBeenCalledWith('anxiety-ground', 84, false, expect.any(Object));
    expect(mockRecordPractice).not.toHaveBeenCalled();
  });

  it('detects a native interruption when Android keeps both media activities resumed', async () => {
    jest.useFakeTimers();
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result, unmount } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('anxiety-ground', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results[0].value as {
      playing: boolean;
      currentTime: number;
    };
    const texturePlayer = jest.mocked(audio.createPlayer).mock.results[0].value;

    act(() => {
      playbackListener?.({
        currentTime: 14,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('playing');
    expect(primaryPlayer.playing).toBe(true);

    primaryPlayer.playing = false;
    primaryPlayer.currentTime = 14.208;

    act(() => {
      jest.advanceTimersByTime(500);
    });

    expect(result.current.status).toBe('paused');
    expect(result.current.positionSec).toBe(14.208);
    expect(audio.pause).toHaveBeenCalledWith(texturePlayer);
    expect(mockRecordProgress).toHaveBeenCalledWith('anxiety-ground', 14, false, expect.any(Object));
    expect(mockRecordPractice).not.toHaveBeenCalled();

    unmount();
    jest.useRealTimers();
  });

  it('exposes localized play/pause labels without internal-state TalkBack hints', async () => {
    const onToggle = jest.fn();
    const onSkip = jest.fn();
    const view = render(
      <PlayerControls playing={false} loading={false} onToggle={onToggle} onSkip={onSkip} />
    );
    const toggle = screen.getByTestId(TID.Button.PlayerToggle);
    expect(toggle.props.accessibilityLabel).toBe('Play');
    expect(toggle.props.accessibilityHint).toBeUndefined();
    expect(toggle.props.accessibilityState).toMatchObject({ busy: false, selected: false });
    view.unmount();

    const pauseView = render(
      <PlayerControls playing loading={false} onToggle={onToggle} onSkip={onSkip} />
    );
    const pause = screen.getByTestId(TID.Button.PlayerToggle);
    expect(pause.props.accessibilityLabel).toBe('Pause');
    expect(pause.props.accessibilityHint).toBeUndefined();
    expect(pause.props.accessibilityState).toMatchObject({ busy: false, selected: true });
    pauseView.unmount();

    const { result } = renderHook(() => usePlayer(), {
      wrapper: ({ children }: React.PropsWithChildren) => (
        <PlayerProvider>
          <MiniPlayer />
          {children}
        </PlayerProvider>
      ),
    });
    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });
    await waitFor(() => expect(playbackListener).not.toBeNull());
    act(() => {
      playbackListener?.({
        currentTime: 4,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    await waitFor(() => expect(result.current.status).toBe('playing'));
    const miniToggle = screen.getByLabelText('Pause');
    expect(miniToggle.props.accessibilityHint).toBeUndefined();
    expect(miniToggle.props.accessibilityState).toMatchObject({ selected: true });
  });

  it('keeps one AppState listener and persists the latest position after later ticks', async () => {
    const wrapper = ({ children }: React.PropsWithChildren) => (
      <PlayerProvider>{children}</PlayerProvider>
    );
    const { result } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 0, 'constellation');
    });
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());
    expect(
      jest.mocked(AppState.addEventListener).mock.calls.filter(([event]) => event === 'change')
    ).toHaveLength(1);

    act(() => {
      playbackListener?.({
        currentTime: 8,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    act(() => {
      playbackListener?.({
        currentTime: 27,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.positionSec).toBe(27);
    expect(
      jest.mocked(AppState.addEventListener).mock.calls.filter(([event]) => event === 'change')
    ).toHaveLength(1);

    act(() => {
      appStateHandler?.('inactive');
    });
    expect(result.current.status).toBe('playing');
    expect(mockRecordProgress).toHaveBeenCalledWith('sleep-descent', 27, false, expect.any(Object));
  });
});

describe('PlayerContext fade timer', () => {
  const wrapper = ({ children }: React.PropsWithChildren) => (
    <PlayerProvider>{children}</PlayerProvider>
  );

  const openPlayingForestSession = async () => {
    const { result, unmount } = renderHook(() => usePlayer(), { wrapper });

    act(() => {
      result.current.open('sleep-descent', 0, 'forest');
    });

    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    await waitFor(() => expect(playbackListener).not.toBeNull());

    const primaryPlayer = jest.mocked(audio.createSessionPlayer).mock.results.at(-1)?.value;
    const texturePlayer = jest.mocked(audio.createPlayer).mock.results.at(-1)?.value;

    act(() => {
      playbackListener?.({
        currentTime: 12,
        duration: 600,
        playing: true,
        didJustFinish: false,
      });
    });
    expect(result.current.status).toBe('playing');

    return { result, unmount, primaryPlayer, texturePlayer };
  };

  beforeEach(() => {
    playbackListener = null;
    mockRecordProgress.mockClear();
    mockRecordPractice.mockClear();
    mockReplace.mockClear();
    jest.clearAllMocks();
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('starts a fade, ramps the last minute, then pauses without logging extra practice', async () => {
    const { result, unmount, primaryPlayer, texturePlayer } = await openPlayingForestSession();

    act(() => {
      result.current.setFadeTimer(5);
    });
    expect(result.current.fadeMinutes).toBe(5);
    expect(result.current.fadeRemainingSec).toBe(300);

    act(() => {
      jest.advanceTimersByTime(241_000);
    });
    expect(result.current.fadeRemainingSec).toBe(59);
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, fadeVolume(59, 0.26));
    expect(audio.setVolume).toHaveBeenCalledWith(texturePlayer, fadeVolume(59, 0.11));

    const progressBeforeExpiry = mockRecordProgress.mock.calls.length;
    const practiceBeforeExpiry = mockRecordPractice.mock.calls.length;

    act(() => {
      jest.advanceTimersByTime(59_000);
    });
    expect(result.current.fadeRemainingSec).toBeNull();
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0);
    expect(audio.setVolume).toHaveBeenCalledWith(texturePlayer, 0);
    expect(audio.pause).toHaveBeenCalledWith(primaryPlayer);
    expect(audio.pause).toHaveBeenCalledWith(texturePlayer);
    expect(result.current.status).toBe('paused');
    expect(mockReplace).not.toHaveBeenCalled();
    expect(mockRecordPractice).toHaveBeenCalledTimes(practiceBeforeExpiry);
    expect(mockRecordProgress.mock.calls.length).toBe(progressBeforeExpiry + 1);
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 12, false, expect.any(Object));

    const pauseCalls = jest.mocked(audio.pause).mock.calls.length;
    act(() => {
      jest.advanceTimersByTime(5_000);
    });
    expect(jest.mocked(audio.pause).mock.calls.length).toBe(pauseCalls);
    expect(result.current.fadeRemainingSec).toBeNull();
    expect(result.current.status).toBe('paused');

    act(() => result.current.toggle());
    expect(result.current.status).toBe('playing');
    expect(audio.play).toHaveBeenCalledWith(primaryPlayer);

    unmount();
  });

  it('ends on time from a native tick when the screen is off and JavaScript timers have stopped', async () => {
    const { result, unmount, primaryPlayer, texturePlayer } = await openPlayingForestSession();

    act(() => {
      result.current.setFadeTimer(5);
    });
    expect(result.current.fadeRemainingSec).toBe(300);

    // Screen off: four and a half minutes pass and no interval fires.
    jest.setSystemTime(Date.now() + 270_000);
    act(() => {
      playbackListener?.({ currentTime: 282, duration: 600, playing: true, didJustFinish: false });
    });
    expect(result.current.fadeRemainingSec).toBe(30);
    // The 270-second gap only advances the evolving mix by one half-percent
    // step. The 30 remaining seconds still halve both resulting gains.
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, fadeVolume(30, 0.26 * 0.995));
    expect(audio.setVolume).toHaveBeenCalledWith(texturePlayer, fadeVolume(30, 0.11 * 0.995));
    expect(audio.pause).not.toHaveBeenCalledWith(primaryPlayer);

    // Past the end, still without a single interval.
    jest.setSystemTime(Date.now() + 45_000);
    jest.mocked(audio.play).mockClear();
    act(() => {
      playbackListener?.({ currentTime: 327, duration: 600, playing: true, didJustFinish: false });
    });
    expect(result.current.fadeRemainingSec).toBeNull();
    expect(result.current.fadeMinutes).toBeNull();
    expect(result.current.status).toBe('paused');
    expect(audio.play).not.toHaveBeenCalledWith(texturePlayer);
    expect(audio.pause).toHaveBeenCalledWith(primaryPlayer);
    expect(audio.pause).toHaveBeenCalledWith(texturePlayer);
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 327, false, expect.any(Object));

    unmount();
  });

  it('keeps the evolving mix through a seek, mute and unmute during a fade', async () => {
    const { result, unmount, primaryPlayer, texturePlayer } = await openPlayingForestSession();
    const lastLevel = (player: audio.PlayerHandle) =>
      jest.mocked(audio.setVolume).mock.calls.filter(([handle]) => handle === player).at(-1)![1];
    act(() => result.current.setFadeTimer(5));
    jest.mocked(audio.play).mockClear();
    act(() => {
      for (let second = 1; second <= 270; second++) {
        jest.setSystemTime(Date.now() + 1_000);
        playbackListener?.({ currentTime: second + 12, duration: 600, playing: true, didJustFinish: false });
      }
    });
    const bed = lastLevel(primaryPlayer);
    const layer = lastLevel(texturePlayer);
    expect(bed).toBeGreaterThan(0.11);
    expect(bed).toBeLessThan(0.13);
    expect(layer).toBeGreaterThan(0.04);
    expect(layer).toBeLessThan(0.055);
    expect(audio.play).not.toHaveBeenCalledWith(texturePlayer);
    act(() => result.current.seekTo(500));
    act(() => result.current.toggleSound());
    expect(lastLevel(primaryPlayer)).toBe(0);
    expect(lastLevel(texturePlayer)).toBe(0);
    act(() => result.current.toggleSound());
    expect(lastLevel(primaryPlayer)).toBe(bed);
    expect(lastLevel(texturePlayer)).toBe(layer);
    act(() => result.current.setFadeTimer(null));
    expect(lastLevel(primaryPlayer)).toBeCloseTo(bed * 2);
    expect(lastLevel(texturePlayer)).toBeCloseTo(layer * 2);
    unmount();
  });

  it('replaces an existing fade instead of stacking intervals', async () => {
    const { result, unmount, primaryPlayer } = await openPlayingForestSession();

    act(() => {
      result.current.setFadeTimer(5);
    });
    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(result.current.fadeRemainingSec).toBe(297);

    act(() => {
      result.current.setFadeTimer(10);
    });
    expect(result.current.fadeMinutes).toBe(10);
    expect(result.current.fadeRemainingSec).toBe(600);

    act(() => {
      jest.advanceTimersByTime(4_000);
    });
    expect(result.current.fadeRemainingSec).toBe(596);
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0.26);

    unmount();
  });

  it('does not move the sleep deadline by rounding up every time sound is toggled', async () => {
    const { result, unmount } = await openPlayingForestSession();
    act(() => result.current.setFadeTimer(5));
    act(() => jest.advanceTimersByTime(270_500));
    act(() => result.current.toggleSound());
    act(() => jest.advanceTimersByTime(500));
    act(() => result.current.toggleSound());
    act(() => jest.advanceTimersByTime(29_000));
    expect(result.current.status).toBe('paused');
    expect(result.current.fadeRemainingSec).toBeNull();
    unmount();
  });

  it('freezes on pause and resumes from the remaining time', async () => {
    const { result, unmount, primaryPlayer } = await openPlayingForestSession();

    act(() => {
      result.current.setFadeTimer(5);
    });
    act(() => {
      jest.advanceTimersByTime(8_000);
    });
    expect(result.current.fadeRemainingSec).toBe(292);

    const volumeCalls = jest.mocked(audio.setVolume).mock.calls.length;
    act(() => result.current.toggle());
    expect(result.current.status).toBe('paused');

    act(() => {
      jest.advanceTimersByTime(12_000);
    });
    expect(result.current.fadeRemainingSec).toBe(292);
    expect(jest.mocked(audio.setVolume).mock.calls.length).toBe(volumeCalls);

    act(() => result.current.toggle());
    expect(result.current.status).toBe('playing');
    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(result.current.fadeRemainingSec).toBe(289);
    expect(audio.setVolume).toHaveBeenCalledWith(primaryPlayer, 0.26);

    unmount();
  });

  it('cancels a fade without pausing playback, and close/finish do not double-release or double-log', async () => {
    const { result, unmount, primaryPlayer, texturePlayer } = await openPlayingForestSession();

    act(() => {
      result.current.setFadeTimer(5);
    });
    act(() => {
      jest.advanceTimersByTime(2_000);
    });
    expect(result.current.fadeRemainingSec).toBe(298);

    const pauseCalls = jest.mocked(audio.pause).mock.calls.length;
    act(() => {
      result.current.setFadeTimer(null);
    });
    expect(result.current.fadeMinutes).toBeNull();
    expect(result.current.fadeRemainingSec).toBeNull();

    act(() => {
      jest.advanceTimersByTime(8_000);
    });
    expect(result.current.fadeRemainingSec).toBeNull();
    expect(jest.mocked(audio.pause).mock.calls.length).toBe(pauseCalls);
    expect(result.current.status).toBe('playing');

    const {
      result: finished,
      unmount: unmountFinished,
      primaryPlayer: finishedPlayer,
    } = await openPlayingForestSession();
    act(() => {
      finished.current.setFadeTimer(5);
    });
    act(() => {
      playbackListener?.({
        currentTime: 580,
        duration: 600,
        playing: false,
        didJustFinish: true,
      });
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
    expect(audio.release).toHaveBeenCalledWith(finishedPlayer);
    expect(finished.current.status).toBe('idle');
    expect(finished.current.fadeRemainingSec).toBeNull();

    const releaseCalls = jest.mocked(audio.release).mock.calls.length;
    const practiceCalls = mockRecordPractice.mock.calls.length;
    act(() => {
      jest.advanceTimersByTime(3_000);
    });
    expect(jest.mocked(audio.release).mock.calls.length).toBe(releaseCalls);
    expect(mockRecordPractice).toHaveBeenCalledTimes(practiceCalls);

    const {
      result: closed,
      unmount: unmountClosed,
      primaryPlayer: closedPlayer,
    } = await openPlayingForestSession();
    act(() => {
      closed.current.setFadeTimer(5);
    });
    act(() => {
      closed.current.close();
    });
    expect(closed.current.status).toBe('idle');
    expect(closed.current.fadeRemainingSec).toBeNull();
    expect(audio.release).toHaveBeenCalledWith(closedPlayer);

    const releaseAfterClose = jest.mocked(audio.release).mock.calls.length;
    act(() => {
      jest.advanceTimersByTime(4_000);
    });
    expect(jest.mocked(audio.release).mock.calls.length).toBe(releaseAfterClose);
    expect(mockReplace).toHaveBeenCalledTimes(1);

    unmount();
    unmountFinished();
    unmountClosed();
    expect(primaryPlayer).toBeTruthy();
    expect(texturePlayer).toBeTruthy();
  });
});

describe('PlayerContext selective subscriptions and command lifetime', () => {
  beforeEach(() => {
    playbackListener = null;
    jest.clearAllMocks();
  });

  const wrapper = ({ children }: React.PropsWithChildren) => <PlayerProvider>{children}</PlayerProvider>;
  const tick = (position: number) => playbackListener?.({ currentTime: position, duration: 600, playing: true, didJustFinish: false });

  it('keeps saved commands stable and uses the latest position when skipping, pausing and closing', async () => {
    const { result } = renderHook(usePlayer, { wrapper });
    const saved = { skip: result.current.skip, toggle: result.current.toggle, close: result.current.close };
    act(() => result.current.open('sleep-descent'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    act(() => tick(30));
    expect(result.current.skip).toBe(saved.skip);
    expect(result.current.toggle).toBe(saved.toggle);
    act(() => saved.skip(15));
    expect(audio.seekTo).toHaveBeenLastCalledWith(expect.anything(), 45);
    act(() => tick(46));
    act(() => saved.toggle());
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 46, false, expect.any(Object));
    expect(result.current.status).toBe('paused');
    act(() => saved.close());
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 46, false, expect.any(Object));
    expect(result.current.session).toBeNull();
  });

  it('persists outgoing progress and ignores a detached native listener after switching sessions', async () => {
    const { result } = renderHook(usePlayer, { wrapper });
    act(() => result.current.open('sleep-descent'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(1));
    act(() => tick(13));
    const detached = playbackListener;
    mockRecordProgress.mockClear();
    act(() => result.current.open('sleep-descent', 20, 'forest'));
    expect(mockRecordProgress).toHaveBeenCalledWith('sleep-descent', 13, false, expect.any(Object));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(2));
    act(() => detached?.({ currentTime: 599, duration: 600, playing: false, didJustFinish: true }));
    expect(result.current.positionSec).toBe(20);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('invalidates pending opens on unmount and releases listeners and handles', async () => {
    let resolveSource!: (source: string) => void;
    jest.mocked(audio.resolvePlayableSource).mockImplementationOnce(() => new Promise((resolve) => { resolveSource = resolve; }));
    const pending = renderHook(usePlayer, { wrapper });
    act(() => pending.result.current.open('sleep-descent'));
    pending.unmount();
    await act(async () => { resolveSource('fixture'); await Promise.resolve(); });
    expect(audio.createSessionPlayer).not.toHaveBeenCalled();
    const active = renderHook(usePlayer, { wrapper });
    act(() => active.result.current.open('sleep-descent'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalledTimes(1));
    act(() => tick(13));
    const handle = jest.mocked(audio.createSessionPlayer).mock.results[0].value;
    const subscription = jest.mocked(handle.addListener).mock.results[0].value;
    const detached = playbackListener;
    active.unmount();
    expect(subscription.remove).toHaveBeenCalledTimes(1);
    expect(audio.release).toHaveBeenCalledWith(handle);
    expect(mockRecordProgress).toHaveBeenLastCalledWith('sleep-descent', 13, false, expect.any(Object));
    mockReplace.mockClear();
    act(() => detached?.({ currentTime: 600, duration: 600, playing: false, didJustFinish: true }));
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('isolates 120 half-second ticks from command and general-state consumers', async () => {
    const renders = { commands: 0, state: 0, progress: 0, legacy: 0 };
    const timings: Record<string, number[]> = { commands: [], state: [], progress: [], legacy: [] };
    let commands!: ReturnType<typeof usePlayerCommands>;
    const Commands = () => { commands = usePlayerCommands(); renders.commands++; return null; };
    const State = () => { usePlayerState(); renders.state++; return null; };
    const Progress = () => { usePlayerProgress(); renders.progress++; return null; };
    const Legacy = () => { usePlayer(); renders.legacy++; return null; };
    const probes = { commands: Commands, state: State, progress: Progress, legacy: Legacy };
    render(<PlayerProvider>{Object.entries(probes).map(([id, Probe]) => (
      <React.Profiler key={id} id={id} onRender={(_id, _phase, duration) => { timings[id].push(duration); }}><Probe /></React.Profiler>
    ))}</PlayerProvider>);
    act(() => commands.open('sleep-descent'));
    await waitFor(() => expect(audio.createSessionPlayer).toHaveBeenCalled());
    act(() => tick(1));
    const before = { ...renders };
    for (const values of Object.values(timings)) values.length = 0;
    for (let index = 1; index <= 120; index++) act(() => tick(1 + index / 2));
    const delta = Object.fromEntries(Object.entries(renders).map(([key, value]) => [key, value - before[key as keyof typeof renders]]));
    expect(delta).toEqual({ commands: 0, state: 0, progress: 120, legacy: 120 });
    // Timings are diagnostic only: host Jest timings are not an Android frame benchmark.
    if (process.env.TI525_RENDER_BENCHMARK === '1') console.info('TI525 render benchmark', JSON.stringify({ renders: delta, profilerMs: Object.fromEntries(Object.entries(timings).map(([key, values]) => [key, values.reduce((sum, value) => sum + value, 0)])) }));
  });
});
