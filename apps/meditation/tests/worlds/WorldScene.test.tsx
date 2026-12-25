import { Image } from 'expo-image';

import { StatusBar } from 'expo-status-bar';
import { useVideoPlayer, type VideoPlayer } from 'expo-video';
import { act, render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';
import { AccessibilityInfo, AppState, type AppStateStatus, Text as RNText, StyleSheet } from 'react-native';

import { VideoBackground } from '@/components/atmosphere/VideoBackground';
import { WorldScene } from '@/components/worlds/WorldScene';
import { Duration } from '@/constants/motion';

import { Themes } from '@/constants/theme';
import { WORLD_BY_ID } from '@/constants/worlds';

let mockIsFocused = true;
let mockReducedMotion = false;
let mockVideoBackgrounds = true;
let mockSettingsLoaded = true;
const initialAppState = AppState.currentState;
// The app-wide breath; 0.5 is where a paused scene holds it.
let mockBreathProgress = 0.5;

jest.mock('expo-router', () => ({
  useIsFocused: () => mockIsFocused,
}));

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('expo-video', () => ({ VideoView: 'VideoView', useVideoPlayer: jest.fn() }));

jest.mock('@/context/SettingsContext', () => ({
  useSettings: () => ({ videoBackgrounds: mockVideoBackgrounds, loaded: mockSettingsLoaded }),
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => mockReducedMotion,
}));

jest.mock('@/context/BreathContext', () => ({
  useBreath: () => ({
    progress: { get: () => mockBreathProgress, value: mockBreathProgress },
    isStill: false,
    holdAtExhale: () => {},
    playOneCycle: () => {},
    resumeAmbient: () => {},
  }),
}));

jest.mock('uniwind', () => {
  return {
    ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
    Uniwind: { setTheme: jest.fn() },
    useUniwind: () => ({ theme: 'dark' }),
    withUniwind: (Component: React.ComponentType<object>) => Component,
  };
});

describe('WorldScene', () => {
  beforeEach(() => {
    mockIsFocused = true;
    mockReducedMotion = false;
    mockVideoBackgrounds = true;
    mockSettingsLoaded = true;
    mockBreathProgress = 0.5;
    AppState.currentState = 'active';
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  });

  afterEach(() => {
    AppState.currentState = initialAppState;
    jest.restoreAllMocks();
  });

  it('only mounts a silent, inline background while the route is visible', async () => {
    const player = { play: jest.fn(), pause: jest.fn() } as unknown as VideoPlayer;
    jest.mocked(useVideoPlayer).mockImplementation((_source, setup) => {
      setup?.(player);
      return player;
    });
    let change: ((state: AppStateStatus) => void) | undefined;
    const remove = jest.fn();
    jest.spyOn(AppState, 'addEventListener').mockImplementation((name, callback) => {
      if (name === 'change') change = callback;
      return { remove };
    });
    const scene = () => (
      <WorldScene world={WORLD_BY_ID.constellation} artwork="journey" video="home">
        <RNText>Rituel</RNText>
      </WorldScene>
    );
    mockSettingsLoaded = false;
    const view = render(scene());
    expect(useVideoPlayer).not.toHaveBeenCalled();
    mockSettingsLoaded = true;
    view.rerender(scene());
    await waitFor(() => expect(player.play).toHaveBeenCalledTimes(1));
    const decoration = view.root.findByProps({ testID: 'background.video.home' });
    expect(StyleSheet.flatten(decoration.props.style)).toMatchObject({ opacity: 1, pointerEvents: 'none' });
    expect(StyleSheet.flatten(view.root.findAllByType(Image)[0].props.style).opacity).toBe(0.87);
    expect(decoration.props.importantForAccessibility).toBe('no-hide-descendants');
    expect(view.root.findByProps({ surfaceType: 'textureView' }).props).toMatchObject({
      player, nativeControls: false, playsInline: true, allowsPictureInPicture: false,
    });
    expect(player).toMatchObject({
      loop: true, muted: true, audioMixingMode: 'mixWithOthers', keepScreenOnWhilePlaying: false,
      showNowPlayingNotification: false, staysActiveInBackground: false,
    });
    act(() => change?.('inactive'));
    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(view.root.findAllByProps({ surfaceType: 'textureView' })).toHaveLength(0);
    act(() => change?.('background'));
    expect(player.play).toHaveBeenCalledTimes(1);
    act(() => change?.('active'));
    await waitFor(() => expect(player.play).toHaveBeenCalledTimes(2));
    mockIsFocused = false;
    view.rerender(scene());
    expect(player.pause).toHaveBeenCalledTimes(2);
    expect(view.root.findAllByProps({ surfaceType: 'textureView' })).toHaveLength(0);
    view.unmount();
    expect(remove).toHaveBeenCalled();
  });

  it('parks decorative motion and leaves the breathing guide visible when video is disabled', () => {
    mockVideoBackgrounds = false;
    mockBreathProgress = 1;
    const view = render(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="trainer" video="breathe">
        <RNText>Respirez</RNText>
      </WorldScene>
    );
    const artwork = view.root.findByProps({ testID: 'world-scene-motion.orbit' });
    expect(StyleSheet.flatten(artwork.props.style).transform).toContainEqual({ rotate: '0deg' });
    expect(view.UNSAFE_getByType(Image).props.transition).toBe(0);
    expect(screen.getByText('Respirez')).toBeTruthy();
    expect(useVideoPlayer).not.toHaveBeenCalled();
    mockVideoBackgrounds = true;
    view.rerender(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="trainer" video="breathe" breathMotion={false}>
        <RNText>Respirez</RNText>
      </WorldScene>
    );
    expect(AccessibilityInfo.isReduceMotionEnabled).not.toHaveBeenCalled();
    expect(useVideoPlayer).not.toHaveBeenCalled();
  });

  it('does not allocate a decoder before the OS resolves the initial reduced-motion preference', async () => {
    jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockResolvedValue(true);
    const view = render(<VideoBackground name="sleep" />);
    await act(async () => { await Promise.resolve(); });
    expect(AccessibilityInfo.isReduceMotionEnabled).toHaveBeenCalled();
    expect(useVideoPlayer).not.toHaveBeenCalled();
    mockReducedMotion = true;
    view.rerender(<VideoBackground name="player" />);
    expect(useVideoPlayer).not.toHaveBeenCalled();
  });

  it('uses the requested artwork role and updates it when the role changes', () => {
    const world = WORLD_BY_ID.constellation;
    const view = render(
      <WorldScene world={world} artwork="journey">
        <RNText>Contenu du rituel</RNText>
      </WorldScene>
    );

    expect(view.UNSAFE_getByType(Image).props.source).toBe(world.artwork.journey);
    expect(view.UNSAFE_getByType(Image).props.recyclingKey).toBe('constellation-journey');

    view.rerender(
      <WorldScene world={world} artwork="trainer">
        <RNText>Contenu du rituel</RNText>
      </WorldScene>
    );

    expect(view.UNSAFE_getByType(Image).props.source).toBe(world.artwork.trainer);
    expect(view.UNSAFE_getByType(Image).props.recyclingKey).toBe('constellation-trainer');

    view.rerender(
      <WorldScene world={WORLD_BY_ID.forest} artwork="journey">
        <RNText>Contenu du rituel</RNText>
      </WorldScene>
    );

    expect(view.UNSAFE_getByType(Image).props.source).toBe(
      WORLD_BY_ID.forest.artwork.journey
    );
    expect(view.UNSAFE_getByType(Image).props.recyclingKey).toBe('forest-journey');
  });

  it('keeps visual atmosphere decorative while leaving route content readable', () => {
    const view = render(
      <WorldScene world={WORLD_BY_ID.dawn} artwork="completion">
        <RNText accessibilityRole="header">Rituel terminé</RNText>
      </WorldScene>
    );

    expect(screen.getByRole('header', { name: 'Rituel terminé' })).toBeTruthy();
    expect(view.UNSAFE_getByType(Image).props.accessible).toBe(false);

    const hiddenVisualLayers = view.root.findAll(
      (node) => node.props.importantForAccessibility === 'no-hide-descendants'
    );
    expect(hiddenVisualLayers.length).toBeGreaterThanOrEqual(3);
  });

  it('opens a guided player on the session painting, over solid paper', () => {
    const view = render(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="trainer" painting={42} paintingTestID="player.artwork">
        <RNText>Constellation</RNText>
      </WorldScene>
    );
    expect(view.root.findAllByProps({ testID: 'player.artwork.image' })[0].props.source).toBe(42);
    expect(StyleSheet.flatten(
      view.getByTestId('player.artwork', { includeHiddenElements: true }).props.style
    ).backgroundColor)
      .toBe(Themes.dark.background);
  });

  it('plays no video under the session painting, where nobody would see it', async () => {
    const player = { play: jest.fn(), pause: jest.fn() } as unknown as VideoPlayer;
    jest.mocked(useVideoPlayer).mockReturnValue(player);
    const scene = (painting?: number) => (
      <WorldScene world={WORLD_BY_ID.constellation} artwork="trainer" video="player" painting={painting}>
        <RNText>Constellation</RNText>
      </WorldScene>
    );
    const view = render(scene(42));
    await act(async () => { await Promise.resolve(); });
    expect(useVideoPlayer).not.toHaveBeenCalled();
    view.rerender(scene());
    await waitFor(() => expect(player.play).toHaveBeenCalled());
  });

  it('mounts the immersive canvas only when a route explicitly opts in', () => {
    const view = render(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="journey">
        <RNText>Constellation</RNText>
      </WorldScene>
    );

    expect(view.queryByTestId('world-scene-immersive.constellation')).toBeNull();

    view.rerender(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="journey" immersive>
        <RNText>Constellation</RNText>
      </WorldScene>
    );

    expect(
      view.root.findByProps({ testID: 'world-scene-immersive.constellation' })
    ).toBeTruthy();
  });

  it('cross-dissolves world artwork and removes motion when reduced motion is enabled', () => {
    // Full inhale: a moving scene tilts its orbit, a still one holds it level.
    mockBreathProgress = 1;
    const orbitStyle = (view: ReturnType<typeof render>) =>
      StyleSheet.flatten(view.root.findByProps({ testID: 'world-scene-motion.orbit' }).props.style);
    const view = render(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="journey">
        <RNText>Monde</RNText>
      </WorldScene>
    );

    expect(view.UNSAFE_getByType(Image).props.transition).toBe(Duration.slow);
    expect(orbitStyle(view).transform).toContainEqual({ rotate: '-0.16deg' });

    mockReducedMotion = true;
    view.rerender(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="journey">
        <RNText>Monde</RNText>
      </WorldScene>
    );

    expect(view.UNSAFE_getByType(Image).props.transition).toBe(0);
    expect(orbitStyle(view).transform).toContainEqual({ rotate: '0deg' });
  });

  it('owns the status bar only while focused and follows the world appearance', () => {
    const view = render(
      <WorldScene world={WORLD_BY_ID.constellation} artwork="journey">
        <RNText>Monde nocturne</RNText>
      </WorldScene>
    );

    expect(view.UNSAFE_getByType(StatusBar).props.style).toBe('light');

    view.rerender(
      <WorldScene world={WORLD_BY_ID.dawn} artwork="journey">
        <RNText>Monde lumineux</RNText>
      </WorldScene>
    );
    expect(view.UNSAFE_getByType(StatusBar).props.style).toBe('dark');

    mockIsFocused = false;
    view.rerender(
      <WorldScene world={WORLD_BY_ID.dawn} artwork="journey">
        <RNText>Monde hors focus</RNText>
      </WorldScene>
    );
    expect(view.UNSAFE_queryByType(StatusBar)).toBeNull();
  });
});
