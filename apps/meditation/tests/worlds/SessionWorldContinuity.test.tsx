/* eslint-disable @typescript-eslint/no-require-imports -- Jest hoists module factories above imports. */
import { act, fireEvent, render, screen } from '@testing-library/react-native-legacy';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import SessionDetail from '@/app/session/[id]';
import PlayerScreen from '@/app/player/[id]';
import { SessionCard } from '@/components/session/SessionCard';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { SESSION_BY_ID } from '@/content/sessions';
import { WORLD_BY_ID as mockWorldById, type MeditationWorld, type WorldId } from '@/constants/worlds';
import { TID } from '@/lib/testIDs';

// These cases cover the one-time world purchase flow, which v1 keeps off.
jest.mock('@/constants/worldSales', () => ({ WORLD_SALES_ENABLED: true }));

const mockPush = jest.fn();
const mockOpenPaywall = jest.fn();
const mockToggleFavorite = jest.fn();
const mockPlayerOpen = jest.fn();
const mockPlayerToggle = jest.fn();
let mockWorldId: WorldId = 'constellation';
let mockOpenWorldId: WorldId = 'constellation';
let mockScreenReader = false;
let mockPlayerStatus: 'idle' | 'paused' | 'playing' | 'unavailable' = 'paused';
let mockRouteSessionId = 'sleep-descent';
let mockOpenSession = false;
let mockIntent: 'resume' | 'start' | undefined;
let mockPosition = 0;
let mockDuration = 600;
let mockTimer: number | null = null;
let mockRouteWorldId: WorldId | undefined;
let mockOwnedWorldIds: WorldId[] = [];
let mockSessionGate:
  | { allowed: true }
  | { allowed: false; reason: 'premium-session' | 'monthly-quota' } = {
  allowed: true,
};
let mockRemainingPlays = 3;
let mockQuotaResetDay = '2026-09-01';
let mockIsPlus = false;
let mockSubscriptionsEnabled = true;

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: mockRouteSessionId, worldId: mockRouteWorldId, intent: mockIntent }),
  useRouter: () => ({ push: mockPush, canGoBack: () => true, back: jest.fn() }),
}));

jest.mock('@/context/WorldContext', () => ({
  useWorld: () => ({
    loaded: true,
    worldId: mockWorldId,
    world: mockWorldById[mockWorldId],
    setWorld: jest.fn(),
  }),
}));

let mockWorldPurchasesLoaded = true;

jest.mock('@/context/WorldPurchaseContext', () => ({
  useWorldPurchases: () => ({
    loaded: mockWorldPurchasesLoaded,
    isWorldOwned: (worldId: WorldId) =>
      mockWorldById[worldId].access === 'free' || mockOwnedWorldIds.includes(worldId),
  }),
}));

jest.mock('@/components/worlds/WorldScene', () => ({
  WorldScene: ({ world, artwork, painting, shot, children }: React.PropsWithChildren<{
    painting?: unknown;
    shot?: string;
    world: MeditationWorld;
    artwork: 'journey' | 'trainer' | 'completion';
  }>) => {
    const React = require('react');
    const { View } = require('react-native');
    return React.createElement(
      View,
      {
        testID: 'world-scene',
        accessibilityLabel: `world:${world.id};artwork:${artwork}`,
        worldId: world.id,
        artwork,
        painting,
        shot,
      },
      children
    );
  },
}));

jest.mock('@/components/page', () => {
  const React = require('react');
  const { Text, View } = require('react-native');
  return {
    PaintedRow: ({ title, titleTestID, meta, metaTestID, children, ...props }: React.PropsWithChildren<{
      title: string; titleTestID?: string; meta?: string; metaTestID?: string;
    }>) => (
      <View accessible accessibilityRole="button" {...props}>
        <Text testID={titleTestID}>{title}</Text>
        <Text testID={metaTestID}>{meta}</Text>
        {children}
      </View>
    ),
    PaintedPage: ({ world, painting, title, overline, testID, action, footer, children }: React.PropsWithChildren<{
      world: MeditationWorld; painting?: unknown; title: string; overline?: string; testID?: string;
      action?: React.ReactNode; footer?: React.ReactNode;
    }>) => React.createElement(
      View,
      { testID: 'world-scene', worldId: world.id, painting },
      <View testID={testID}><Text>{overline}</Text><Text>{title}</Text>{action}{children}{footer}</View>
    ),
  };
});

jest.mock('@/components/atmosphere/Screen', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { Screen: ({ children }: React.PropsWithChildren) => React.createElement(View, null, children) };
});

jest.mock('@/components/atmosphere/EmptyIllustration', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { EmptyIllustration: () => React.createElement(View, { testID: 'empty-illustration' }) };
});

jest.mock('@/components/session/BenefitList', () => {
  const React = require('react');
  const { View } = require('react-native');
  return { BenefitList: () => React.createElement(View, { testID: 'benefit-list' }) };
});

jest.mock('@/components/session/SessionArtwork', () => {
  const React = require('react');
  const { View } = require('react-native');
  return {
    SessionArtwork: ({ children }: React.PropsWithChildren) =>
      React.createElement(View, { testID: 'generic-session-artwork' }, children),
  };
});

jest.mock('@/components/ui', () => {
  const React = require('react');
  const { Pressable, Text: RNText, View } = require('react-native');
  const UI = ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) => (
    <View {...props}>{children}</View>
  );
  const Text = ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) => (
    <RNText {...props}>{children}</RNText>
  );
  const Button = ({
    label,
    loading,
    disabled,
    ...props
  }: {
    label: string;
    testID?: string;
    loading?: boolean;
    disabled?: boolean;
    onPress?: () => void;
  }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      disabled={!!(disabled || loading)}
      {...props}>
      <RNText>{label}</RNText>
    </Pressable>
  );
  const BackLink = ({ label, ...props }: { label: string; testID?: string }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} {...props}>
      <RNText>{label}</RNText>
    </Pressable>
  );
  const Chip = ({ label, selected, onPress, ...props }: {
    label: string;
    selected?: boolean;
    onPress?: () => void;
  }) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      {...props}>
      <RNText>{label}</RNText>
    </Pressable>
  );
  const IconSymbol = ({ name }: { name: string }) => <RNText>{name}</RNText>;
  const Fading = ({ away, children }: React.PropsWithChildren<{ away: boolean }>) => (
    <View aria-hidden={away} accessibilityElementsHidden={away}>{children}</View>
  );
  return { BackLink, Button, Card: UI, Chip, Fading, IconSymbol, RoundButton: Pressable, Text };
});

jest.mock('@/components/studio/MixEditor', () => ({ MixEditor: () => null }));

jest.mock('@/hooks/useScreenReader', () => ({ useScreenReader: () => mockScreenReader }));

jest.mock('@/hooks/usePressMotion', () => ({
  usePressMotion: () => ({
    style: undefined,
    handlePressIn: jest.fn(),
    handlePressOut: jest.fn(),
  }),
}));

jest.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accentText: '#f2c078',
      textOnAccent: '#17120d',
    },
  }),
}));

jest.mock('@/context/LanguageContext', () => ({
  useTranslation: () => ({
    language: 'en',
    t: (key: string, values?: Record<string, string | number>) => {
      const copy: Record<string, string> = {
        'common.back': 'Back',
        'common.minutes': `${values?.count ?? 0} min`,
        'common.plus': 'Plus',
        'common.free': 'Free',
        'session.sleep-descent.title': 'Bringing the breath down',
        'session.sleep-descent.benefit.1': 'A long, slow exhale',
        'session.sleep-descent.benefit.2': 'Prepares for sleep',
        'session.sleep-descent.benefit.3': 'Done lying down',
        'session.sleep-body-scan.title': 'The body settling',
        'session.sleep-body-scan.benefit.1': 'Releases tension',
        'session.sleep-body-scan.benefit.2': 'Anchors attention',
        'session.sleep-body-scan.benefit.3': 'A long practice',
        'session.stress-shoulders.title': 'Drop the shoulders',
        'session.stress-storm.title': 'After the storm',
        'category.sleep.name': 'Sleep',
        'category.stress.name': 'Stress',
        'session.play': 'Play',
        'session.resume': 'Resume',
        'session.replay': 'Replay',
        'session.benefits': 'Benefits',
        'session.favorite.add': 'Add to favourites',
        'session.favorite.remove': 'Remove from favourites',
        'session.premium.title': 'Noctalia Plus',
        'session.premium.cta': 'See Noctalia Plus',
        'session.completed': `${values?.count ?? 0} sessions`,
        'paywall.remaining': `${values?.count ?? 0} free sessions left this month`,
        'paywall.remaining.one': '1 free session left this month',
        'paywall.remaining.none': 'No free sessions left this month',
        'paywall.reset': `Resets on ${values?.date ?? ''}`,
        'paywall.options': 'See Plus options',
        'home.breathe.title': 'Or just breathe',
        'player.close': 'Close',
        'player.play': 'Play',
        'player.pause': 'Pause',
        'player.back15': 'Back 15 seconds',
        'player.forward15': 'Forward 15 seconds',
        'player.scrub': 'Playback position',
        'player.reveal': 'Show controls',
        'player.timer.none': 'No timer',
        'player.timer.minutes': `In ${values?.count} min`,
        'player.timer.stopAt': `Stops at ${values?.time}`,
        'player.timer.paused': `Stops in ${values?.time}`,
        'player.ambience.none': 'None',
        'player.unavailable.title': 'Audio unavailable',
        'player.unavailable.subtitle': 'Try again later.',
        'search.empty.title': 'Nothing here',
      };
      return copy[key] ?? key;
    },
  }),
}));

let mockLibraryLoaded = true;
let mockLibraryProgress: Record<string, { positionSec: number; listening?: { id: string; seconds: number } }> = {};

jest.mock('@/context/LibraryContext', () => {
  const useLibrary = () => ({
    favorites: [],
    isFavorite: () => false,
    toggleFavorite: mockToggleFavorite,
    progress: mockLibraryProgress,
    loaded: mockLibraryLoaded,
  });
  return { useLibrary, useLibraryMetadata: useLibrary };
});

jest.mock('@/context/SubscriptionContext', () => ({
  useSubscription: () => ({
    gateForSession: () => mockSessionGate,
    gateForTimer: () => ({ allowed: true }),
    openPaywall: mockOpenPaywall,
    remainingPlays: mockRemainingPlays,
    quotaResetDay: mockQuotaResetDay,
    isPlus: mockIsPlus,
    subscriptionsEnabled: mockSubscriptionsEnabled,
  }),
}));

jest.mock('@/context/PlayerContext', () => {
  const usePlayer = () => ({
    session: mockOpenSession ? { id: mockRouteSessionId } : null,
    worldId: mockOpenSession ? mockOpenWorldId : null,
    status: mockPlayerStatus,
    positionSec: mockPosition,
    durationSec: mockDuration,
    rate: 1,
    ambienceId: 'none',
    fadeMinutes: mockTimer === null ? null : 5,
    fadeRemainingSec: mockTimer,
    open: mockPlayerOpen,
    toggle: mockPlayerToggle,
    seekTo: jest.fn(),
    skip: jest.fn(),
    setRate: jest.fn(),
    setAmbience: jest.fn(),
    setFadeTimer: jest.fn(),
    close: jest.fn(),
  });
  return { usePlayer, usePlayerState: usePlayer, usePlayerCommands: usePlayer, usePlayerProgress: usePlayer };
});

describe('world continuity from journey into practice', () => {
  beforeEach(() => {
    mockWorldId = 'constellation';
    mockPlayerStatus = 'paused';
    mockOpenSession = false;
    mockIntent = undefined;
    mockPosition = 0;
    mockDuration = 600;
    mockTimer = null;
    mockRouteSessionId = 'sleep-descent';
    mockRouteWorldId = undefined;
    mockOwnedWorldIds = [];
    mockSessionGate = { allowed: true };
    mockRemainingPlays = 3;
    mockQuotaResetDay = '2026-09-01';
    mockIsPlus = false;
    mockSubscriptionsEnabled = true;
    mockLibraryLoaded = true;
    mockLibraryProgress = {};
    mockWorldPurchasesLoaded = true;
    mockPush.mockClear();
    mockOpenPaywall.mockClear();
    mockToggleFavorite.mockClear();
    mockPlayerOpen.mockClear();
    mockPlayerToggle.mockClear();
  });

  it('resumes a paused handle once on explicit request, without recreating it', () => {
    mockOpenSession = true;
    mockIntent = 'resume';
    const { rerender } = render(<PlayerScreen />);
    mockPlayerStatus = 'playing';
    rerender(<PlayerScreen />);
    mockPlayerStatus = 'paused';
    rerender(<PlayerScreen />);
    expect(mockPlayerToggle).toHaveBeenCalledTimes(1);
    expect(mockPlayerOpen).not.toHaveBeenCalled();
  });

  it('honours the world of the explicit resume action on the same paused session', () => {
    mockOpenSession = true;
    mockIntent = 'resume';
    mockRouteWorldId = 'dawn';
    mockLibraryProgress = { 'sleep-descent': { positionSec: 83 } };
    render(<PlayerScreen />);
    expect(screen.getByTestId('world-scene').props.worldId).toBe('dawn');
    expect(mockPlayerOpen).toHaveBeenCalledWith('sleep-descent', 'current', 'dawn', undefined);
    expect(mockPlayerToggle).not.toHaveBeenCalled();
  });

  it('opens the paused mini-player without starting playback', () => {
    mockOpenSession = true;
    mockWorldId = 'dawn';
    render(<PlayerScreen />);
    expect(screen.getByTestId('world-scene').props.worldId).toBe('constellation');
    expect(mockPlayerToggle).not.toHaveBeenCalled();
    expect(mockPlayerOpen).not.toHaveBeenCalled();
  });

  it.each(['resume', 'start'] as const)('uses the %s intent to distinguish two zero-position timer opens', (intent) => {
    mockRouteSessionId = 'free-10';
    mockIntent = intent;
    const listening = { id: 'existing', seconds: 200 };
    mockLibraryProgress = { 'free-10': { positionSec: 0, listening } };
    render(<PlayerScreen />);
    expect(mockPlayerOpen).toHaveBeenCalledWith(
      'free-10', 0, 'constellation', intent === 'resume' ? listening : undefined
    );
  });

  it('limits the timer to the remaining track and shows the effective stop time', () => {
    mockOpenSession = true;
    mockPosition = 60;
    const { rerender } = render(<PlayerScreen />);
    fireEvent.press(screen.getByTestId('btn.player.timer'));
    expect(screen.getByText('In 5 min')).toBeTruthy();
    expect(screen.queryByText('In 10 min')).toBeNull();
    mockPosition = 577;
    rerender(<PlayerScreen />);
    expect(screen.queryByTestId('player.timer.options')).toBeNull();
    mockTimer = 270;
    rerender(<PlayerScreen />);
    expect(screen.getByTestId('player.timer.stop')).toHaveTextContent('Stops in 0:23');
    mockPlayerStatus = 'playing';
    rerender(<PlayerScreen />);
    expect(screen.getByTestId('player.timer.stop')).toHaveTextContent(/Stops at \d/);
  });

  it('offers no timer on a session shorter than every choice', () => {
    mockOpenSession = true;
    mockDuration = 300;
    render(<PlayerScreen />);
    expect(screen.getByTestId('btn.player.mix')).toBeTruthy();
    expect(screen.queryByTestId('btn.player.timer')).toBeNull();
  });

  describe('controls during a practice', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      mockOpenSession = true;
      mockPlayerStatus = 'playing';
    });
    afterEach(() => {
      mockOpenWorldId = 'constellation';
      mockScreenReader = false;
      jest.useRealTimers();
    });
    const wait = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
    const reveal = () => screen.queryByTestId(TID.Button.RevealControls);

    it('keeps pause directly available in a world that is not a place', () => {
      mockOpenWorldId = 'dawn';
      render(<PlayerScreen />);
      wait(60_000);
      expect(reveal()).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Pause' }));
      expect(mockPlayerToggle).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId(TID.Button.PlayerClose)).toBeTruthy();
    });

    it('leaves only the lake after five seconds, and any touch brings the controls back', () => {
      render(<PlayerScreen />);
      wait(4900);
      expect(reveal()).toBeNull();
      wait(200);
      expect(screen.queryByRole('button', { name: 'Pause' })).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Show controls' }));
      expect(reveal()).toBeNull();
      fireEvent.press(screen.getByRole('button', { name: 'Pause' }));
      expect(mockPlayerToggle).toHaveBeenCalledTimes(1);
      wait(5100);
      expect(reveal()).toBeTruthy();
    });

    it('leaves the lake alone during a free meditation started from the studio too', () => {
      mockRouteSessionId = 'free-10';
      mockIntent = 'start';
      render(<PlayerScreen />);
      wait(5100);
      expect(reveal()).toBeTruthy();
    });

    it('shows them again to someone who unlocks the phone', () => {
      const subscribe = jest.mocked(AppState.addEventListener);
      subscribe.mockClear();
      render(<PlayerScreen />);
      wait(5100);
      expect(reveal()).toBeTruthy();
      act(() => subscribe.mock.calls.forEach(([, listener]) => (listener as (state: AppStateStatus) => void)('active')));
      expect(reveal()).toBeNull();
    });

    it('starts the wait again at each touch', () => {
      render(<PlayerScreen />);
      wait(4000);
      fireEvent(screen.getByTestId(TID.Screen.Player), 'startShouldSetResponderCapture');
      wait(4000);
      expect(reveal()).toBeNull();
      wait(1100);
      expect(reveal()).toBeTruthy();
    });

    it('never hides them while paused, while the mix is open or with a screen reader', () => {
      const { rerender, unmount } = render(<PlayerScreen />);
      wait(5100);
      mockPlayerStatus = 'paused';
      rerender(<PlayerScreen />);
      expect(reveal()).toBeNull();
      wait(60_000);
      expect(reveal()).toBeNull();
      mockPlayerStatus = 'playing';
      rerender(<PlayerScreen />);
      fireEvent.press(screen.getByTestId('btn.player.mix'));
      wait(60_000);
      expect(reveal()).toBeNull();
      unmount();
      mockScreenReader = true;
      render(<PlayerScreen />);
      wait(60_000);
      expect(reveal()).toBeNull();
    });
  });

  it('settles the listener by the lake before the practice, once and only at its start', () => {
    mockOpenSession = true;
    const { rerender } = render(<PlayerScreen />);
    const arrival = () => screen.queryByTestId('player.arrival');
    expect(arrival()).toHaveTextContent('place.lake.arrive.1');
    mockPosition = 6;
    rerender(<PlayerScreen />);
    expect(arrival()).toHaveTextContent('place.lake.arrive.2');
    mockPosition = 12;
    rerender(<PlayerScreen />);
    expect(arrival()).toHaveTextContent('place.lake.arrive.3');
    mockPosition = 17;
    rerender(<PlayerScreen />);
    expect(arrival()).toBeNull();
    expect(screen.getByTestId('narration.text')).toBeTruthy();
  });

  it.each<WorldId>(['constellation', 'forest', 'dawn'])(
    'keeps the selected %s world and shows its painting of the session on session detail',
    (worldId) => {
      mockWorldId = worldId;
      render(<SessionDetail />);

      const scene = screen.getByTestId('world-scene');
      expect(scene.props.worldId).toBe(worldId);
      expect(scene.props.painting).toBe(
        getSessionArtwork('sleep-descent', mockWorldById[worldId].appearance)
      );
      expect(screen.getByTestId(TID.Screen.SessionDetail)).toBeTruthy();
      expect(screen.getByTestId(TID.Button.SessionPlay)).toBeTruthy();
      expect(screen.queryByTestId('generic-session-artwork')).toBeNull();
    }
  );

  it('opens the player inside the same world', () => {
    mockWorldId = 'constellation';
    render(<SessionDetail />);

    fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?worldId=constellation&intent=resume');

    render(<PlayerScreen />);
    const scene = screen.getByTestId('world-scene');
    expect(scene.props.worldId).toBe('constellation');
    expect(scene.props.artwork).toBe('trainer');
    expect(scene.props.shot).toBe('session');
    expect(screen.getByTestId(TID.Screen.Player)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PlayerClose)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PlayerToggle)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PlayerBack)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.PlayerForward)).toBeTruthy();
    expect(screen.queryByTestId('generic-session-artwork')).toBeNull();
    expect(mockPlayerOpen).toHaveBeenCalledWith('sleep-descent', 0, 'constellation', undefined);
  });

  it('does not reopen audio after a natural finish while the player route is still mounted', () => {
    mockWorldId = 'constellation';
    mockPlayerStatus = 'paused';
    const { rerender } = render(<PlayerScreen />);
    expect(mockPlayerOpen).toHaveBeenCalledTimes(1);

    mockPlayerStatus = 'idle';
    rerender(<PlayerScreen />);
    expect(mockPlayerOpen).toHaveBeenCalledTimes(1);
  });

  it('waits for library hydration before opening a saved resume position once', () => {
    mockWorldId = 'constellation';
    mockLibraryLoaded = false;
    mockLibraryProgress = {};
    const { rerender } = render(<PlayerScreen />);
    expect(mockPlayerOpen).not.toHaveBeenCalled();
    expect(mockOpenPaywall).not.toHaveBeenCalled();

    mockLibraryLoaded = true;
    mockLibraryProgress = { 'sleep-descent': { positionSec: 187 } };
    rerender(<PlayerScreen />);
    expect(mockPlayerOpen).toHaveBeenCalledTimes(1);
    expect(mockPlayerOpen).toHaveBeenCalledWith('sleep-descent', 187, 'constellation', undefined);

    mockLibraryProgress = { 'sleep-descent': { positionSec: 240 } };
    rerender(<PlayerScreen />);
    expect(mockPlayerOpen).toHaveBeenCalledTimes(1);
  });

  it('preserves controls and the unavailable escape hatch when audio cannot load', () => {
    mockWorldId = 'dawn';
    mockPlayerStatus = 'unavailable';
    render(<PlayerScreen />);

    const scene = screen.getByTestId('world-scene');
    expect(scene.props.worldId).toBe('dawn');
    expect(scene.props.artwork).toBe('trainer');
    expect(screen.getByTestId(TID.Screen.PlayerUnavailable)).toBeTruthy();
    expect(screen.getByTestId('empty-illustration')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.queryByTestId(TID.Button.PlayerToggle)).toBeNull();
  });

  it('names a free meditation once', () => {
    mockRouteSessionId = 'free-10';
    render(<SessionDetail />);
    expect(screen.getByText('session.free-10.title')).toBeTruthy();
    expect(screen.queryByTestId('session.method')).toBeNull();
  });

  it('rejects an unowned paid world supplied by a deep link', () => {
    mockRouteWorldId = 'tide';

    render(<SessionDetail />);

    expect(screen.getByTestId('world-scene').props.worldId).toBe('constellation');
  });

  it('honours an owned paid world supplied by a deep link', () => {
    mockRouteWorldId = 'tide';
    mockOwnedWorldIds = ['tide'];

    render(<SessionDetail />);

    expect(screen.getByTestId('world-scene').props.worldId).toBe('tide');
  });

  it('blocks a direct premium player route before opening audio', () => {
    mockRouteSessionId = 'dream-threshold';
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    render(<PlayerScreen />);

    expect(mockOpenPaywall).toHaveBeenCalledWith('premium-session');
    expect(mockPlayerOpen).not.toHaveBeenCalled();
  });

  it('waits for world purchase hydration before opening an owned world player once', () => {
    mockRouteSessionId = 'stress-storm';
    mockRouteWorldId = 'tide';
    mockOwnedWorldIds = [];
    mockWorldPurchasesLoaded = false;
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    const { rerender } = render(<PlayerScreen />);
    expect(mockPlayerOpen).not.toHaveBeenCalled();
    expect(mockOpenPaywall).not.toHaveBeenCalled();

    mockOwnedWorldIds = ['tide'];
    mockWorldPurchasesLoaded = true;
    rerender(<PlayerScreen />);
    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPlayerOpen).toHaveBeenCalledTimes(1);
    expect(mockPlayerOpen).toHaveBeenCalledWith('stress-storm', 0, 'tide', undefined);

    rerender(<PlayerScreen />);
    expect(mockPlayerOpen).toHaveBeenCalledTimes(1);
  });

  it('waits for world purchase hydration before routing an owned world from session detail', () => {
    mockRouteSessionId = 'stress-storm';
    mockRouteWorldId = 'tide';
    mockOwnedWorldIds = [];
    mockWorldPurchasesLoaded = false;
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };

    const { rerender } = render(<SessionDetail />);
    const cta = screen.getByTestId(TID.Button.SessionPlay);
    expect(cta.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: true, busy: true })
    );
    expect(screen.queryByTestId('session.quota-alternative')).toBeNull();
    fireEvent.press(cta);
    expect(mockPush).not.toHaveBeenCalled();
    expect(mockOpenPaywall).not.toHaveBeenCalled();

    mockOwnedWorldIds = ['tide'];
    mockWorldPurchasesLoaded = true;
    rerender(<SessionDetail />);
    const readyCta = screen.getByTestId(TID.Button.SessionPlay);
    expect(readyCta.props.accessibilityState).toEqual(
      expect.objectContaining({ disabled: false, busy: false })
    );
    fireEvent.press(readyCta);
    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/player/stress-storm?worldId=tide&intent=resume');
  });

  it('treats a non-premium included owned-world session as playable without quota copy', () => {
    mockRouteSessionId = 'stress-shoulders';
    mockRouteWorldId = 'tide';
    mockOwnedWorldIds = ['tide'];
    mockRemainingPlays = 0;
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };

    render(<SessionDetail />);

    expect(screen.getByTestId('session.access')).toHaveTextContent('Free');
    expect(screen.getByTestId('session.access')).not.toHaveTextContent('Plus');
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.queryByTestId('session.quota')).toBeNull();
    expect(screen.queryByTestId('session.quota-reset')).toBeNull();
    expect(screen.queryByTestId('session.quota-alternative')).toBeNull();
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('Play');
    fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/player/stress-shoulders?worldId=tide&intent=resume');
  });

  it.each<{ reason: 'premium-session' | 'monthly-quota' }>([
    { reason: 'premium-session' },
    { reason: 'monthly-quota' },
  ])(
    'treats a premium included owned-world session as Free when gated as $reason',
    ({ reason }) => {
      mockRouteSessionId = 'stress-storm';
      mockRouteWorldId = 'tide';
      mockOwnedWorldIds = ['tide'];
      mockRemainingPlays = 0;
      mockSessionGate = { allowed: false, reason };

      render(<SessionDetail />);

      expect(screen.getByTestId('session.access')).toHaveTextContent('Free');
      expect(screen.getByTestId('session.access')).not.toHaveTextContent('Plus');
      expect(screen.queryByText('Plus')).toBeNull();
      expect(screen.queryByTestId('session.quota')).toBeNull();
      expect(screen.queryByTestId('session.quota-reset')).toBeNull();
      expect(screen.queryByTestId('session.quota-alternative')).toBeNull();
      expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('Play');
      fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
      expect(mockOpenPaywall).not.toHaveBeenCalled();
      expect(mockPush).toHaveBeenCalledWith('/player/stress-storm?worldId=tide&intent=resume');
    }
  );

  it('shows remaining quota on a free session before play', () => {
    mockRemainingPlays = 2;
    render(<SessionDetail />);

    expect(screen.getByTestId('session.access')).toHaveTextContent('Free');
    expect(screen.getByTestId('session.access')).not.toHaveTextContent('Plus');
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.getByTestId('session.quota')).toHaveTextContent(
      /2 free sessions left this month/
    );
    expect(screen.getByTestId('session.quota-reset')).toHaveTextContent('Resets on 1 September 2026');
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('Play');
    expect(screen.getByTestId('session.quota')).not.toHaveTextContent('2026-09-01');
  });

  it('sends a Plus session to the paywall with an honest CTA', () => {
    mockRouteSessionId = 'dream-threshold';
    mockSessionGate = { allowed: false, reason: 'premium-session' };
    render(<SessionDetail />);

    expect(screen.getByTestId('session.access')).toHaveTextContent('Plus');
    expect(screen.getByTestId('session.access')).not.toHaveTextContent('Free');
    expect(screen.queryByText('Free')).toBeNull();
    expect(screen.queryByTestId('session.quota')).toBeNull();
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('See Plus options');
    fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
    expect(mockOpenPaywall).toHaveBeenCalledWith('premium-session');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('removes every Plus cue from a premium session while subscriptions are disabled', () => {
    mockRouteSessionId = 'dream-threshold';
    mockSubscriptionsEnabled = false;
    mockIsPlus = true;
    mockSessionGate = { allowed: true };

    render(<SessionDetail />);

    // Nor a « Free » overline: with subscriptions off it headed every session
    // page with a word that told nothing apart.
    expect(screen.queryByTestId('session.access')).toBeNull();
    expect(screen.queryByText('Free')).toBeNull();
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.queryByText('Noctalia Plus')).toBeNull();
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('Play');
  });

  it('keeps a contradictory blocked Plus gate playable while subscriptions are disabled', () => {
    mockRouteSessionId = 'dream-threshold';
    mockSubscriptionsEnabled = false;
    mockIsPlus = false;
    mockRemainingPlays = 0;
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    render(<SessionDetail />);

    expect(screen.queryByTestId('session.access')).toBeNull();
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.queryByText('Noctalia Plus')).toBeNull();
    expect(screen.queryByTestId('session.quota')).toBeNull();
    expect(screen.queryByTestId('session.quota-alternative')).toBeNull();
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('Play');
    fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/player/dream-threshold?worldId=constellation&intent=resume');
  });

  it('hides exhausted-quota copy on a free session while subscriptions are disabled', () => {
    mockSubscriptionsEnabled = false;
    mockIsPlus = false;
    mockRemainingPlays = 0;
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };

    render(<SessionDetail />);

    expect(screen.queryByTestId('session.access')).toBeNull();
    expect(screen.queryByTestId('session.quota')).toBeNull();
    expect(screen.queryByTestId('session.quota-alternative')).toBeNull();
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('Play');
    fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?worldId=constellation&intent=resume');
  });

  it('does not keep a start action when the monthly quota is spent', () => {
    mockRemainingPlays = 0;
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };
    render(<SessionDetail />);

    expect(screen.getByTestId('session.access')).toHaveTextContent('Free');
    expect(screen.getByTestId('session.access')).not.toHaveTextContent('Plus');
    expect(screen.getByTestId('session.quota')).toHaveTextContent(
      /No free sessions left this month/
    );
    expect(screen.getByTestId('session.quota-reset')).toHaveTextContent('Resets on 1 September 2026');
    expect(screen.getByTestId(TID.Button.SessionPlay)).toHaveTextContent('See Plus options');
    expect(screen.getByTestId(TID.Button.SessionPlay)).not.toHaveTextContent(
      'No free sessions left this month'
    );
    fireEvent.press(screen.getByTestId(TID.Button.SessionPlay));
    expect(mockOpenPaywall).toHaveBeenCalledWith('monthly-quota');
    fireEvent.press(screen.getByTestId('session.quota-alternative'));
    expect(mockPush).toHaveBeenCalledWith('/breathe');
  });

  it('keeps Free and Plus mutually exclusive on session detail', () => {
    mockRemainingPlays = 1;
    const { unmount } = render(<SessionDetail />);

    expect(screen.getByTestId('session.access')).toHaveTextContent('Free');
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.getByTestId('session.quota')).toHaveTextContent(
      /1 free session left this month/
    );
    unmount();

    mockRouteSessionId = 'dream-threshold';
    mockSessionGate = { allowed: false, reason: 'premium-session' };
    render(<SessionDetail />);

    expect(screen.getByTestId('session.access')).toHaveTextContent('Plus');
    expect(screen.queryByText('Free')).toBeNull();
    expect(screen.queryByTestId('session.quota')).toBeNull();
  });

  // Was « expose all three benefits without clipping » as three printed lines.
  // The compact card now prints title, length and method; the benefits are
  // read out in its accessible name and printed on the session page.
  it('keeps a compact session card to title, length and method, with the benefits read out', () => {
    render(<SessionCard session={SESSION_BY_ID['sleep-descent']} testID="continuity.session.free" />);

    expect(screen.getByTestId('continuity.session.free.access')).toHaveTextContent('Free');
    expect(screen.getByTestId('continuity.session.free.access')).not.toHaveTextContent('Plus');
    expect(screen.queryByTestId('continuity.session.free.benefit.1')).toBeNull();
    expect(screen.queryByText('A long, slow exhale')).toBeNull();
    expect(screen.getByTestId('continuity.session.free.method')).toBeTruthy();
    expect(screen.getByTestId('continuity.session.free.title').props.numberOfLines).toBeUndefined();
    expect(screen.getByRole('button').props.accessibilityLabel).toEqual(
      expect.stringContaining('A long, slow exhale. Prepares for sleep. Done lying down. Free')
    );
  });

  it('keeps Plus exclusive of Free on a premium session card', () => {
    render(<SessionCard session={SESSION_BY_ID['sleep-body-scan']} testID="continuity.session.plus" />);

    expect(screen.getByTestId('continuity.session.plus.access')).toHaveTextContent('Plus');
    expect(screen.getByTestId('continuity.session.plus.access')).not.toHaveTextContent('Free');
    expect(screen.getByRole('button').props.accessibilityLabel).toEqual(
      expect.stringContaining('Releases tension. Anchors attention. A long practice. Plus')
    );
  });

});
