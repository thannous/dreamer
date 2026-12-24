import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native-legacy';
import React from 'react';
import { BackHandler, useWindowDimensions } from 'react-native';

import JourneyScreen from '@/app/journey';
import HomeTab, { WORLD_INDEX_TOGGLE_TEST_ID } from '@/app/(drawer)/(tabs)/index';
import { ACTIVE_JOURNEY_CTA_TEST_ID } from '@/components/journey/WorldJourneyPicker';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { WORLD_BY_ID } from '@/constants/worlds';
import { LibraryProvider } from '@/context/LibraryContext';
import { OnboardingProvider } from '@/context/OnboardingContext';
import { WorldProvider } from '@/context/WorldContext';
import { en as mockEn } from '@/lib/i18n/en';
import { TID } from '@/lib/testIDs';
import { INITIAL_LIBRARY, INITIAL_ONBOARDING } from '@/lib/types';
import { StorageKey } from '@/services/storageService';

// These cases cover the one-time world purchase flow, which v1 keeps off.
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('@/constants/worldSales', () => ({ WORLD_SALES_ENABLED: true }));

const mockPush = jest.fn();
const mockOpenPaywall = jest.fn();
const mockDimensions = { width: 360, height: 800, scale: 3, fontScale: 1 };
let mockSessionGate:
  | { allowed: true }
  | { allowed: false; reason: 'premium-session' | 'monthly-quota' } = {
  allowed: true,
};
let mockRemainingPlays = 3;
let mockQuotaResetDay = '2026-09-01';
let mockIsPlus = false;
let mockSubscriptionsEnabled = true;
let mockOwnedWorldIds = new Set(['constellation', 'dawn', 'forest']);
let mockOwnershipStatus: 'loading' | 'ready' | 'error' = 'ready';
let mockOffersStatus: 'loading' | 'ready' | 'error' = 'ready';
let mockOffersAvailable = true;

let mockIsFocused = true;
let mockJourneySuggestion: string | undefined;

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ worldId: 'constellation', suggestion: mockJourneySuggestion }),
  useIsFocused: () => mockIsFocused,
}));

jest.mock('@/context/WorldPurchaseContext', () => ({
  useWorldPurchases: () => ({
    loaded: true,
    ownershipStatus: mockOwnershipStatus,
    offersStatus: mockOffersStatus,
    worldAccess: (worldId: string) =>
      ['constellation', 'dawn', 'forest'].includes(worldId)
        ? 'free'
        : mockOwnershipStatus === 'ready'
          ? mockOwnedWorldIds.has(worldId)
            ? 'owned'
            : 'not-owned'
          : 'unknown',
    isWorldOwned: (worldId: string) => mockOwnedWorldIds.has(worldId),
    offerForWorld: (worldId: string) =>
      mockOffersAvailable && ['tide', 'sanctuary', 'cloud'].includes(worldId)
        ? { worldId, priceLabel: '0,99 €', raw: null }
        : undefined,
    retryOwnership: async () => {},
    retryOffers: async () => {},
    purchaseWorld: async () => false,
    restoreWorlds: async () => [],
  }),
}));

jest.mock('@/context/PlayerContext', () => ({
  usePlayerState: () => ({ status: 'idle', session: null }),
}));

jest.mock('@/context/SubscriptionContext', () => ({
  useSubscription: () => ({
    gateForSession: () => mockSessionGate,
    openPaywall: mockOpenPaywall,
    remainingPlays: mockRemainingPlays,
    quotaResetDay: mockQuotaResetDay,
    isPlus: mockIsPlus,
    subscriptionsEnabled: mockSubscriptionsEnabled,
  }),
}));

jest.mock('@/hooks/useTabBarInset', () => ({
  useTabBarInset: () => 96,
}));

jest.mock('@/hooks/useReducedMotion', () => ({
  useReducedMotion: () => false,
}));

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  default: () => mockDimensions,
  __esModule: true,
}));

jest.mock('uniwind', () => {
  return {
    ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
    Uniwind: { setTheme: jest.fn() },
    useUniwind: () => ({ theme: 'dark' }),
    withUniwind: (Component: React.ComponentType<object>) => Component,
  };
});

/**
 * The six world names are folded behind « Change world » since the home was
 * simplified: open, they pushed the session action under the tab bar on a
 * short phone. Most journeys below are about choosing a world, so the helper
 * opens the index unless a test asks for the home as it first appears.
 */
function renderHome({ openWorldIndex = true }: { openWorldIndex?: boolean } = {}) {
  const view = render(<HomeTab />, {
    wrapper: ({ children }) => (
      <OnboardingProvider>
        <WorldProvider>
          <LibraryProvider>{children}</LibraryProvider>
        </WorldProvider>
      </OnboardingProvider>
    ),
  });
  if (openWorldIndex) fireEvent.press(screen.getByTestId(WORLD_INDEX_TOGGLE_TEST_ID));
  return view;
}

/** The painting that opens the home: the practice it offers, or the place one enters. */
const homePainting = (view: ReturnType<typeof renderHome>, testID = 'home.journey.ritual-artwork.image') =>
  view.root.findAllByProps({ testID })[0]?.props.source;

describe('immersive home journey', () => {
  it('keeps a personal suggestion outside the three editorial steps without duplicating a chapter', async () => {
    const view = renderHome({ openWorldIndex: false });
    await act(async () => { await Promise.resolve(); });
    mockJourneySuggestion = 'focus-one-thing';
    view.rerender(<JourneyScreen />);
    expect(screen.getAllByTestId(/^journey\.step\./)).toHaveLength(3);
    expect(within(screen.getByTestId('journey.invitation')).getByText(mockEn['journey.suggestion'])).toBeTruthy();
    fireEvent.press(screen.getByTestId('journey.invitation'));
    expect(mockPush).toHaveBeenCalledWith('/session/focus-one-thing?worldId=constellation');

    mockJourneySuggestion = 'sleep-descent';
    view.rerender(<JourneyScreen />);
    expect(screen.queryByTestId('journey.invitation')).toBeNull();
    expect(within(screen.getByTestId('journey.step.sleep-descent')).getByText(mockEn['journey.suggestion'])).toBeTruthy();
    expect(screen.getAllByText(mockEn['journey.suggestion'])).toHaveLength(1);
  });

  it('closes the open world list on Android Back, then leaves Back alone', async () => {
    const remove = jest.fn();
    const listen = jest.spyOn(BackHandler, 'addEventListener').mockReturnValue({ remove });
    renderHome();
    await act(async () => { await Promise.resolve(); });
    expect(screen.getAllByRole('radio')).toHaveLength(6);

    const [event, onBack] = listen.mock.calls.at(-1)!;
    expect(event).toBe('hardwareBackPress');
    let handled: boolean | null | undefined;
    act(() => { handled = onBack({} as Parameters<typeof onBack>[0]); });
    expect(handled).toBe(true);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(remove).toHaveBeenCalledTimes(listen.mock.calls.length);
    listen.mockRestore();
  });

  it('opens on the practice, with the six worlds folded behind one row', async () => {
    renderHome({ openWorldIndex: false });

    await act(async () => {
      await Promise.resolve();
    });

    const toggle = screen.getByTestId(WORLD_INDEX_TOGGLE_TEST_ID);
    expect(toggle.props.accessibilityLabel).toContain('Change world');
    expect(toggle.props.accessibilityState).toMatchObject({ expanded: false });
    // Counterexample of the old home: no radio is on screen before the row is pressed.
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toBeTruthy();

    fireEvent.press(toggle);

    expect(screen.getAllByRole('radio')).toHaveLength(6);
    expect(screen.getByTestId(WORLD_INDEX_TOGGLE_TEST_ID).props.accessibilityState).toMatchObject({
      expanded: true,
    });

    fireEvent.press(screen.getByTestId(WORLD_INDEX_TOGGLE_TEST_ID));

    expect(screen.queryAllByRole('radio')).toHaveLength(0);
  });

  beforeEach(async () => {
    await AsyncStorage.clear();
    mockDimensions.width = 360;
    mockDimensions.height = 800;
    mockDimensions.fontScale = 1;
    mockIsFocused = true;
    mockJourneySuggestion = undefined;
    mockPush.mockClear();
    mockOpenPaywall.mockClear();
    mockSessionGate = { allowed: true };
    mockRemainingPlays = 3;
    mockQuotaResetDay = '2026-09-01';
    mockIsPlus = false;
    mockSubscriptionsEnabled = true;
    mockOwnedWorldIds = new Set(['constellation', 'dawn', 'forest']);
    mockOwnershipStatus = 'ready';
    mockOffersStatus = 'ready';
    mockOffersAvailable = true;
  });

  it.each(['loading', 'error'] as const)(
    'preserves a stored purchased world after hydration while ownership is %s',
    async (ownershipStatus) => {
      mockOwnershipStatus = ownershipStatus;
      await AsyncStorage.setItem(StorageKey.world, JSON.stringify('tide'));
      const getItemMock = jest.mocked(AsyncStorage.getItem);
      const getItem = getItemMock.getMockImplementation()!;
      let finishWorldRead!: (value: string | null) => void;
      const worldRead = new Promise<string | null>((resolve) => {
        finishWorldRead = resolve;
      });
      getItemMock.mockImplementation((key) =>
        key === StorageKey.world ? worldRead : getItem(key)
      );

      try {
        renderHome();
        expect(screen.getByRole('radio', { name: 'Constellation' }).props.accessibilityState)
          .toMatchObject({ checked: true });

        // Finish the real provider's storage hydration inside React's async act.
        // A wall-clock polling deadline must not race the first render on busy CI.
        await act(async () => {
          finishWorldRead(await getItem(StorageKey.world));
        });

        expect(screen.getByRole('radio', { name: 'Deep tide' }).props.accessibilityState)
          .toMatchObject({ checked: true });
        expect(await getItem(StorageKey.world)).toBe(JSON.stringify('tide'));
        expect(screen.queryByText(/One-time purchase/)).toBeNull();
        expect(screen.queryByTestId('home.journey.up-next')).toBeNull();
        expect(screen.queryByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toBeNull();
      } finally {
        getItemMock.mockImplementation(getItem);
      }
    }
  );

  it('preserves the screen automation anchor and opens the single recommended ritual', async () => {
    const view = renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId(TID.Screen.Home)).toBeTruthy();
    expect(screen.getByTestId('home.journey.ritual')).toBeTruthy();
    // Constellation is a place: it fills the home, and no session painting covers it.
    expect(homePainting(view, 'place.painting')).toBe(WORLD_BY_ID.constellation.artwork.journey);
    expect(homePainting(view)).toBeUndefined();
    expect(screen.getByTestId('home.place.name')).toHaveTextContent('By the lake');
    expect(screen.getByTestId('home.journey.ritual-title')).toHaveTextContent('Bringing the breath down');

    const primaryAction = screen.getByRole('button', { name: /^Begin[.]/i });
    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toBe(primaryAction);
    expect(primaryAction).toHaveTextContent(/^Begin$/);
    expect(primaryAction).not.toHaveTextContent(/^Begin[.]/i);
    expect(
      within(screen.getByTestId('home.world-switcher.constellation')).queryByTestId(
        ACTIVE_JOURNEY_CTA_TEST_ID
      )
    ).toBeNull();
    expect(
      within(screen.getByTestId('home.world-switcher.constellation')).queryAllByRole('button')
    ).toHaveLength(0);

    fireEvent.press(primaryAction);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?worldId=constellation&intent=resume');
    fireEvent.press(screen.getByTestId('home.journey.details'));
    expect(mockPush).toHaveBeenLastCalledWith('/session/sleep-descent?worldId=constellation');
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.getByTestId('home.journey.upcoming.dream-threshold.access')).toHaveTextContent('Plus');
    expect(screen.getByTestId('home.journey.upcoming.dream-lucid.access')).toHaveTextContent('Plus');
  });

  it('shows six worlds and lets the listener persist the third free world', async () => {
    renderHome();

    const constellation = await screen.findByRole('radio', { name: 'Constellation' });
    const forest = screen.getByRole('radio', { name: 'Inner forest' });

    expect(screen.getAllByRole('radio')).toHaveLength(6);
    expect(constellation.props.accessibilityState).toMatchObject({ checked: true });
    expect(forest.props.accessibilityState).toMatchObject({ checked: false });
    expect(screen.getByTestId('home.world-switcher.current.constellation')).toBeTruthy();

    await act(async () => {
      await Promise.resolve();
    });

    fireEvent.press(forest);

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Inner forest' }).props.accessibilityState).toMatchObject({
        checked: true,
      })
    );
    expect(screen.getByTestId('home.world-switcher.current.forest')).toBeTruthy();
    await waitFor(() =>
      expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toBeTruthy()
    );
    expect(screen.getByTestId(TID.Screen.Home)).toBeTruthy();
    await waitFor(async () => {
      expect(await AsyncStorage.getItem(StorageKey.world)).toBe(JSON.stringify('forest'));
    });
    expect(
      within(screen.getByTestId('home.world-switcher.constellation')).queryByTestId(
        ACTIVE_JOURNEY_CTA_TEST_ID
      )
    ).toBeNull();
  });

  it('replaces the ritual, options, and full-screen artwork when the world changes', async () => {
    const view = renderHome();

    const forest = await screen.findByRole('radio', { name: 'Inner forest' });
    expect(screen.getByTestId('home.journey.upcoming.dream-threshold')).toBeTruthy();
    expect(homePainting(view, 'place.painting')).toBe(WORLD_BY_ID.constellation.artwork.journey);

    fireEvent.press(forest);

    await waitFor(() =>
      expect(screen.getByTestId('home.journey.upcoming.anxiety-wave')).toBeTruthy()
    );
    expect(screen.queryByTestId('home.journey.upcoming.dream-threshold')).toBeNull();
    expect(homePainting(view)).toBe(getSessionArtwork('anxiety-ground', 'dark'));
    expect(homePainting(view, 'place.painting')).toBeUndefined();
    expect(screen.queryByTestId('home.place.name')).toBeNull();
    expect(screen.getByTestId('home.journey.upcoming-artwork.anxiety-wave', { includeHiddenElements: true })).toBeTruthy();

    fireEvent.press(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID));
    expect(mockPush).toHaveBeenCalledWith('/player/anxiety-ground?worldId=forest&intent=resume');
  });

  it('offers the most recent unfinished session before the daily recommendation', async () => {
    await AsyncStorage.setItem(
      StorageKey.favorites,
      JSON.stringify({
        ...INITIAL_LIBRARY,
        progress: {
          'sleep-descent': {
            positionSec: 180,
            completedCount: 0,
            lastPlayedISO: '2026-08-20T20:00:00.000Z',
          },
        },
      })
    );

    await AsyncStorage.setItem(
      StorageKey.onboarding,
      JSON.stringify({
        ...INITIAL_ONBOARDING,
        completed: true,
        goals: ['sleep'],
        dailyIntentionMin: 5,
      })
    );

    renderHome();

    const resume = await screen.findByRole('button', { name: /^Resume[.]/i });
    expect(resume).toHaveTextContent(/^Resume$/);
    expect(resume).not.toHaveTextContent(/^Resume[.]/i);
    expect(screen.queryByTestId('home.journey.reason')).toBeNull();
    expect(screen.queryByTestId('world.path.progress')).toBeTruthy();
    fireEvent.press(resume);

    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?worldId=constellation&intent=resume');
  });

  it('checks Plus before resuming a gated practice', async () => {
    await AsyncStorage.setItem(
      StorageKey.favorites,
      JSON.stringify({
        ...INITIAL_LIBRARY,
        progress: {
          'dream-threshold': {
            positionSec: 240,
            completedCount: 0,
            lastPlayedISO: '2026-08-22T20:00:00.000Z',
          },
        },
      })
    );
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    renderHome();
    const resume = await screen.findByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(resume).toHaveTextContent('See Plus options');
    fireEvent.press(resume);

    expect(mockOpenPaywall).toHaveBeenCalledWith('premium-session');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('shows at most three upcoming practices and opens one from the rail', async () => {
    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    const upcoming = screen.getAllByTestId(/^home\.journey\.upcoming\.[^.]+$/);
    expect(upcoming.length).toBeGreaterThan(0);
    expect(upcoming.length).toBeLessThanOrEqual(3);

    fireEvent.press(upcoming[0]);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush.mock.calls[0][0]).toMatch(/^\/session\/.*\?worldId=constellation$/);
    expect(mockPush.mock.calls[0][0]).not.toMatch(/player/);
  });

  it('keeps the journey readable when Dynamic Type is large on a short viewport', async () => {
    mockDimensions.height = 640;
    mockDimensions.fontScale = 2;

    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId(TID.Screen.Home)).toBeTruthy();
    const cta = screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent(/^Begin$/);
    expect(cta).not.toHaveTextContent(/^Begin[.]/i);
    expect(screen.getByRole('button', { name: /^Begin[.]/i })).toBe(cta);
    const hero = within(screen.getByTestId('home.world.hero'));
    const worldName = hero.getByTestId('home.world.name');
    expect(worldName.props.numberOfLines).toBeUndefined();
    expect(worldName.props.adjustsFontSizeToFit).toBeUndefined();
    expect(hero.queryByText('Enter the night')).toBeNull();
    expect(hero.queryByText('Before sleep')).toBeNull();
    expect(screen.getByTestId('home.world-switcher.tide.locked')).toBeTruthy();
    expect(screen.queryByTestId('home.world-switcher.tide.owned')).toBeNull();
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    // A world-led ritual omits the redundant recommendation paragraph.
    expect(screen.queryByTestId('home.journey.reason')).toBeNull();
    const ritualTitle = screen.getByTestId('home.journey.ritual-title');
    expect(ritualTitle).toHaveTextContent('Bringing the breath down');
    expect(ritualTitle.props.numberOfLines).toBeUndefined();
    expect(ritualTitle.props.adjustsFontSizeToFit).toBeUndefined();
    expect(ritualTitle.props.allowFontScaling).not.toBe(false);
    const upcomingTitle = screen.getByTestId('home.journey.upcoming.dream-threshold.title');
    expect(upcomingTitle).toHaveTextContent('The threshold');
    expect(upcomingTitle.props.numberOfLines).toBeUndefined();
    expect(upcomingTitle.props.adjustsFontSizeToFit).toBeUndefined();
    expect(upcomingTitle.props.allowFontScaling).not.toBe(false);
    expect(screen.getAllByTestId(/^home\.journey\.upcoming\.[^.]+$/).length).toBeLessThanOrEqual(3);
    expect(useWindowDimensions().fontScale).toBe(2);
  });

  it('names the hydrated world in the hero, then follows a new choice', async () => {
    await AsyncStorage.setItem(StorageKey.world, JSON.stringify('forest'));

    renderHome();

    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'Inner forest' }).props.accessibilityState
      ).toMatchObject({ checked: true })
    );
    expect(screen.getByTestId('home.world.name')).toHaveTextContent('Inner forest');

    fireEvent.press(screen.getByRole('radio', { name: 'Inner dawn' }));

    await waitFor(() =>
      expect(
        screen.getByRole('radio', { name: 'Inner dawn' }).props.accessibilityState
      ).toMatchObject({ checked: true })
    );
    expect(screen.getByTestId('home.world.name')).toHaveTextContent('Inner dawn');
  });

  it('keeps world choice semantic and the session action outside the radio card', async () => {
    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    const active = within(screen.getByTestId('home.world-switcher.constellation'));
    const cta = screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    const accessibilityLabel = cta.props.accessibilityLabel as string;
    const [, hiddenSessionTitle, metadata] = accessibilityLabel.split('. ');

    expect(hiddenSessionTitle).toBeTruthy();
    expect(active.queryByText(hiddenSessionTitle)).toBeNull();
    expect(active.queryByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toBeNull();
    const hero = within(screen.getByTestId('home.world.hero'));
    expect(active.queryByText('Enter the night')).toBeNull();
    expect(hero.queryByText('Enter the night')).toBeNull();
    expect(hero.queryByText('Before sleep')).toBeNull();
    expect(cta).toHaveTextContent(/^Begin$/);
    expect(accessibilityLabel).toMatch(/^Begin\./);
    expect(active.queryByText('Plus')).toBeNull();
    expect(active.queryByText('Premium')).toBeNull();
    expect(metadata).toMatch(/min/);
    const worldName = active.getByTestId('home.world-switcher.constellation.name');
    expect(worldName).toHaveTextContent('Constellation');
    expect(worldName.props.numberOfLines).toBeUndefined();
    expect(worldName.props.adjustsFontSizeToFit).toBeUndefined();
    expect(worldName.props.allowFontScaling).not.toBe(false);
  });

  it('previews a one-time purchase world from the selected card', async () => {
    renderHome();

    const tide = await screen.findByRole('radio', { name: 'Deep tide' });
    expect(tide.props.accessibilityHint).toMatch(/One-time purchase/);
    expect(tide.props.accessibilityHint).toMatch(/0,99/);
    expect(screen.getByTestId('home.world-switcher.tide.locked')).toHaveTextContent('0,99 €');
    expect(screen.queryByTestId('home.world-switcher.tide.owned')).toBeNull();
    expect(within(screen.getByTestId('home.world-switcher.tide')).queryByText('This world is yours')).toBeNull();

    fireEvent.press(tide);

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Deep tide' }).props.accessibilityState).toMatchObject({
        checked: false,
      })
    );
    expect(
      screen.getByRole('radio', { name: 'Constellation' }).props.accessibilityState
    ).toMatchObject({ checked: true });

    const purchaseCard = within(screen.getByTestId('home.world-switcher.tide'));
    expect(purchaseCard.queryByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toBeNull();
    const discover = screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(discover).toHaveTextContent('Discover');
    expect(screen.queryByTestId('home.journey.up-next')).toBeNull();
    expect(await AsyncStorage.getItem(StorageKey.world)).not.toBe(JSON.stringify('tide'));

    fireEvent.press(discover);

    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/world/tide');
  });

  it('shows catalog recovery without inventing a price', async () => {
    mockOffersAvailable = false;
    mockOffersStatus = 'error';
    renderHome();

    const tide = await screen.findByRole('radio', { name: 'Deep tide' });
    expect(tide.props.accessibilityHint).toContain(mockEn['world.purchase.offer.unavailable']);
    expect(within(screen.getByTestId('home.world-switcher.tide')).queryByText(/0,99/)).toBeNull();
    expect(
      within(screen.getByTestId('home.world-switcher.tide')).queryByText(mockEn['world.purchase.offer.unavailable']),
    ).toBeNull();

    fireEvent.press(tide);

    const recovery = await screen.findByTestId('home.world-offer-recovery');
    expect(within(recovery).getByText(mockEn['world.purchase.offer.unavailable'])).toBeTruthy();
    expect(recovery).not.toHaveTextContent(/0,99/);
  });

  it('clears a locked preview when leaving home without persisting it', async () => {
    const view = renderHome();

    const tide = await screen.findByRole('radio', { name: 'Deep tide' });
    fireEvent.press(tide);

    await waitFor(() => expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toHaveTextContent('Discover'));
    expect(await AsyncStorage.getItem(StorageKey.world)).not.toBe(JSON.stringify('tide'));

    mockIsFocused = false;
    view.rerender(<HomeTab />);

    // Leaving the home also folds the index, so the hero names the world
    // the listener is back in; the radios are no longer on screen to ask.
    await waitFor(() =>
      expect(screen.getByTestId('home.world.name')).toHaveTextContent('Constellation')
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toHaveTextContent(/^Begin$/);
    expect(await AsyncStorage.getItem(StorageKey.world)).not.toBe(JSON.stringify('tide'));
  });

  it('does not show Plus for curated practices in an owned one-time world', async () => {
    mockOwnedWorldIds.add('tide');
    renderHome();

    const tide = await screen.findByRole('radio', { name: 'Deep tide' });
    expect(screen.queryByTestId('home.world-switcher.tide.locked')).toBeNull();
    expect(screen.queryByTestId('home.world.owned')).toBeNull();
    expect(tide.props.accessibilityHint).toMatch(/This world is yours/);
    expect(tide.props.accessibilityHint).not.toMatch(/One-time purchase/);
    fireEvent.press(tide);

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Deep tide' }).props.accessibilityState).toMatchObject({
        checked: true,
      })
    );
    expect(screen.getByTestId('home.world.owned')).toHaveTextContent('This world is yours');
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toHaveTextContent(/^Begin$/);
    expect(screen.getAllByTestId(/^home\.journey\.upcoming\.[^.]+$/).length).toBeGreaterThan(0);
    expect(screen.getByTestId('home.journey.upcoming.stress-unclench.access')).toHaveTextContent('Free');
    expect(screen.getByTestId('home.journey.upcoming.stress-storm.access')).toHaveTextContent('Free');
  });

  it('does not show an exhausted monthly quota for a practice included in an owned world', async () => {
    mockOwnedWorldIds.add('tide');
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };
    mockRemainingPlays = 0;
    renderHome();

    fireEvent.press(await screen.findByRole('radio', { name: 'Deep tide' }));

    await waitFor(() =>
      expect(screen.getByRole('radio', { name: 'Deep tide' }).props.accessibilityState).toMatchObject({
        checked: true,
      })
    );

    expect(screen.queryByTestId('home.journey.quota')).toBeNull();
    expect(screen.queryByTestId('home.journey.quota-reset')).toBeNull();
    expect(screen.queryByTestId('home.journey.quota-alternative')).toBeNull();
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();

    const cta = screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent(/^Begin$/);
    fireEvent.press(cta);

    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith(expect.stringMatching(/^\/player\/.+\?worldId=tide&intent=resume$/));
  });

  it('shows remaining free sessions before the home CTA', async () => {
    mockRemainingPlays = 2;
    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId('home.journey.quota')).toHaveTextContent(
      /2 free sessions left this month/
    );
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.getByTestId('home.journey.quota-reset')).toHaveTextContent(
      /Resets on 1 September 2026/
    );
    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toHaveTextContent(/^Begin$/);
    expect(screen.getByTestId('home.journey.quota')).not.toHaveTextContent('2026-09-01');
  });

  it('opens the paywall with a Plus CTA instead of pretending to begin a gated ritual', async () => {
    await AsyncStorage.setItem(
      StorageKey.favorites,
      JSON.stringify({
        ...INITIAL_LIBRARY,
        progress: {
          'sleep-descent': {
            positionSec: 600,
            completedCount: 1,
            lastPlayedISO: '2026-08-20T20:00:00.000Z',
          },
        },
      })
    );
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    renderHome();

    const cta = await screen.findByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent('See Plus options');
    expect(screen.getByTestId('home.journey.ritual-access')).toHaveTextContent('Plus');
    expect(screen.getByTestId('home.journey.ritual-access')).not.toHaveTextContent('Free');
    expect(within(screen.getByTestId('home.journey.ritual')).getByText('Plus')).toBeTruthy();

    fireEvent.press(cta);

    expect(mockOpenPaywall).toHaveBeenCalledWith('premium-session');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('keeps a playable Begin CTA when Plus is active', async () => {
    mockIsPlus = true;
    mockRemainingPlays = Number.POSITIVE_INFINITY;
    mockSessionGate = { allowed: true };

    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toHaveTextContent(/^Begin$/);
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.queryByTestId('home.journey.quota')).toBeNull();
    fireEvent.press(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID));
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?worldId=constellation&intent=resume');
    expect(mockOpenPaywall).not.toHaveBeenCalled();
  });

  it('replaces replay with an honest exhausted-quota action and a breathe alternative', async () => {
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };
    mockRemainingPlays = 0;

    renderHome();

    const cta = await screen.findByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent('See Plus options');
    expect(screen.getByTestId('home.journey.ritual-access')).toHaveTextContent('Quota used');
    expect(screen.getByTestId('home.journey.ritual-access')).not.toHaveTextContent('Free');
    expect(cta.props.accessibilityLabel).toMatch(/Quota used/);
    expect(cta.props.accessibilityLabel).not.toMatch(/Free/);
    expect(cta.props.accessibilityLabel).not.toMatch(/Gratuit/);
    expect(screen.getByTestId('home.journey.quota')).toHaveTextContent(
      /No free sessions left this month/
    );
    expect(screen.getByTestId('home.journey.quota-reset')).toHaveTextContent(
      /Resets on 1 September 2026/
    );

    fireEvent.press(cta);
    expect(mockOpenPaywall).toHaveBeenCalledWith('monthly-quota');
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('home.journey.quota-alternative'));
    expect(mockPush).toHaveBeenCalledWith('/breathe');
  });

  it('changes the recommendation with the chosen goal without adding an explanation', async () => {
    await AsyncStorage.setItem(
      StorageKey.onboarding,
      JSON.stringify({
        ...INITIAL_ONBOARDING,
        completed: true,
        goals: ['sleep'],
        dailyIntentionMin: 10,
      })
    );

    const first = renderHome();
    await screen.findByTestId(TID.Screen.Home);
    expect(screen.queryByTestId('home.journey.reason')).toBeNull();
    const sleepTitle = screen.getByTestId('home.journey.ritual-title').props.children;
    expect(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID)).toHaveTextContent(/^Begin$/);
    first.unmount();

    await AsyncStorage.setItem(
      StorageKey.onboarding,
      JSON.stringify({
        ...INITIAL_ONBOARDING,
        completed: true,
        goals: ['anxiety'],
        dailyIntentionMin: 5,
      })
    );
    renderHome();
    await screen.findByTestId(TID.Screen.Home);
    expect(screen.queryByTestId('home.journey.reason')).toBeNull();
    expect(screen.getByTestId('home.journey.ritual-title')).not.toHaveTextContent(sleepTitle);
  });

  it('recommends a 5-minute catalogue practice when the world path is too long', async () => {
    await AsyncStorage.setItem(
      StorageKey.onboarding,
      JSON.stringify({
        ...INITIAL_ONBOARDING,
        completed: true,
        goals: ['sleep'],
        dailyIntentionMin: 5,
      })
    );

    renderHome();
    await screen.findByTestId(TID.Screen.Home);
    expect(screen.queryByTestId('home.journey.reason')).toBeNull();
    expect(screen.getByTestId('home.journey.ritual-title')).toHaveTextContent('Falling asleep in five');
    expect(screen.getByTestId('home.journey.ritual-overline')).toHaveTextContent('5 min · Sleep');
    expect(screen.getByTestId('btn.journey.open')).toHaveTextContent('View journey');
    expect(screen.getAllByTestId(/^home\.journey\.upcoming\.[^.]+$/).length).toBeGreaterThan(0);
    fireEvent.press(screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID));
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-quick-fall?worldId=constellation&intent=resume');
  });

  it('keeps a gated access fallback instead of pretending a premium path is playable', async () => {
    await AsyncStorage.setItem(
      StorageKey.onboarding,
      JSON.stringify({
        ...INITIAL_ONBOARDING,
        completed: true,
        goals: ['dream-prep'],
        dailyIntentionMin: 20,
      })
    );
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    renderHome();
    const cta = await screen.findByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent('See Plus options');
    fireEvent.press(cta);
    expect(mockOpenPaywall).toHaveBeenCalledWith('premium-session');
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('never uses a Begin CTA when the recommended ritual is gated, and still offers an immediate breathe alternative', async () => {
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    renderHome();

    const cta = await screen.findByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent('See Plus options');
    expect(cta).not.toHaveTextContent(/^Begin$/);
    expect(screen.getByTestId('home.journey.quota-alternative')).toHaveTextContent('Or just breathe');

    fireEvent.press(cta);
    expect(mockOpenPaywall).toHaveBeenCalledWith('premium-session');
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('home.journey.quota-alternative'));
    expect(mockPush).toHaveBeenCalledWith('/breathe');
  });

  it('keeps Begin on a remaining free quota and never opens the paywall from that CTA', async () => {
    mockRemainingPlays = 1;
    mockSessionGate = { allowed: true };

    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    const cta = screen.getByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent(/^Begin$/);
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.getByTestId('home.journey.quota')).toHaveTextContent(/1 free session left this month/);
    fireEvent.press(cta);
    expect(mockPush).toHaveBeenCalledWith('/player/sleep-descent?worldId=constellation&intent=resume');
    expect(mockOpenPaywall).not.toHaveBeenCalled();
  });

  it('presents a premium ritual as freely playable while subscriptions are disabled', async () => {
    await AsyncStorage.setItem(
      StorageKey.onboarding,
      JSON.stringify({
        ...INITIAL_ONBOARDING,
        completed: true,
        goals: ['dream-prep'],
        dailyIntentionMin: 20,
      })
    );
    mockSubscriptionsEnabled = false;
    mockIsPlus = true;
    mockRemainingPlays = 0;
    mockSessionGate = { allowed: false, reason: 'premium-session' };

    renderHome();

    const cta = await screen.findByTestId(ACTIVE_JOURNEY_CTA_TEST_ID);
    expect(cta).toHaveTextContent(/^Begin$/);
    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.queryByText('Plus')).toBeNull();
    expect(screen.queryByTestId('home.journey.quota')).toBeNull();
    expect(screen.queryByTestId('home.journey.quota-alternative')).toBeNull();

    fireEvent.press(cta);
    expect(mockOpenPaywall).not.toHaveBeenCalled();
    expect(mockPush).toHaveBeenCalledWith(expect.stringMatching(/^\/player\/.+\?worldId=constellation&intent=resume$/));
  });

  // Was « shows … as free »: with nothing sold as Plus, « Free » on every
  // card told nothing apart, so the cards now carry no access word at all,
  // like the ritual shelf above them.
  it('shows no access word on upcoming premium practices while subscriptions are disabled', async () => {
    mockSubscriptionsEnabled = false;
    mockIsPlus = true;
    mockRemainingPlays = 0;
    mockSessionGate = { allowed: false, reason: 'monthly-quota' };

    renderHome();

    await act(async () => {
      await Promise.resolve();
    });

    expect(screen.queryByTestId('home.journey.ritual-access')).toBeNull();
    expect(screen.queryByTestId('home.journey.upcoming.dream-threshold.access')).toBeNull();
    expect(screen.queryByTestId('home.journey.upcoming.dream-lucid.access')).toBeNull();
    expect(screen.queryByText('Free')).toBeNull();
    expect(screen.queryByText('Plus')).toBeNull();
    expect(
      screen.getByTestId('home.journey.upcoming.dream-threshold').props.accessibilityLabel
    ).not.toMatch(/Free|Plus/);
    expect(screen.queryByText('No free sessions left this month')).toBeNull();
    expect(screen.queryByTestId('home.journey.quota')).toBeNull();

    fireEvent.press(screen.getByTestId('home.journey.upcoming.dream-threshold'));
    expect(mockPush).toHaveBeenCalledWith('/session/dream-threshold?worldId=constellation');
    expect(mockOpenPaywall).not.toHaveBeenCalled();
  });

});
