/* @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.doMock('@/shared/ui/DreamerBackground', () => ({
  DreamerArtworkWindow: () => null,
  DreamerBackground: () => null,
}));

afterEach(() => {
  cleanup();
  mockWindowWidth = 390;
  mockHasDreams = true;
  mockPreview = false;
  mockRouteParams = {};
  mockPersistenceState = { status: 'ready', target: 'device' };
  mockRetryPersistence.mockClear();
});

let mockWindowWidth = 390;
let mockHasDreams = true;
let mockPreview = false;
let mockRouteParams: Record<string, string> = {};
let mockPersistenceState: { status: 'ready' | 'loading'; target: 'device' } | { status: 'error'; operation: 'read'; target: 'device' } = {
  status: 'ready',
  target: 'device',
};
const mockRetryPersistence = jest.fn(async () => undefined);

// This route test exercises filter controls, not authentication or media I/O.
// Keep their SDK initialization out of the isolated UI environment.
jest.doMock('@/shared/auth/AuthContext', () => ({ AuthContext: React.createContext(null) }));
jest.doMock('@/apps/dreamer/features/journal/media/dreamMediaService', () => ({
  resolveDreamMedia: async () => ({ imageUrl: '', thumbnailUrl: undefined }),
}));
jest.doMock('@/apps/dreamer/features/journal/media/diskCache', () => ({
  resolveWithDiskCache: async () => ({ imageUrl: '', thumbnailUrl: undefined }),
}));
jest.doMock('@/apps/dreamer/features/journal/remote/supabaseDreamService', () => ({
  fetchDreamListPage: jest.fn(),
}));

jest.doMock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreams: () => ({
    dreams: mockHasDreams ? [{ id: 1700000000000, title: 'Dream', transcript: 'A dream', dreamType: 'Symbolic Dream', chatHistory: [], isAnalyzed: false }] : [],
    localFirstPage: mockPreview ? { dreams: [{ id: 24, title: 'Preview entry' }], ready: async () => true } : null,
    persistenceState: mockPersistenceState,
    retryPersistence: mockRetryPersistence,
  }),
}));

jest.doMock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accent: '#6f62b5',
      accentText: '#6f62b5',
      backgroundCard: '#221b3b',
      backgroundSecondary: '#2f274f',
      overlay: 'rgba(0, 0, 0, 0.5)',
      textPrimary: '#fff',
      textSecondary: '#c7c2d7',
      timeline: '#3a3357',
    },
    shadows: { xl: {}, lg: {}, md: {}, sm: {} },
  }),
}));

jest.doMock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

jest.doMock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({
  useClearWebFocus: () => {},
}));

jest.doMock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({
    formatShortDate: () => '2024-01-01',
    formatDate: () => 'January 2024',
  }),
}));

jest.doMock('@/apps/dreamer/features/journal/useJournalLayoutPreference', () => ({
  useJournalLayoutPreference: () => ({ loaded: true, preference: 'cards', setPreference: jest.fn() }),
}));

jest.doMock('@/apps/dreamer/features/journal/ui/JournalCompactRow', () => ({ JournalCompactRow: () => null }));

jest.doMock('@/shared/design/theme', () => ({
  Fonts: {
    fraunces: { semiBold: 'Fraunces-SemiBold', medium: 'Fraunces-Medium' },
    outfit: {
      regular: 'Outfit-Regular',
      medium: 'Outfit-Medium',
      bold: 'Outfit-Bold',
    },
  },
}));

jest.doMock('@/apps/dreamer/core/ui/moti', () => ({
  MotiView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  MotiText: ({ children }: { children?: React.ReactNode }) => <span>{children}</span>,
}));

jest.doMock('@/shared/platform/accessibility', () => ({
  blurActiveElement: () => {},
}));

jest.doMock('@/apps/dreamer/features/journal/filters', () => ({
  createNarrowingFilter: () => (dreams: any[]) => dreams,
  getUniqueThemes: jest.fn(() => ['mystical']),
  getUniqueDreamTypes: jest.fn(() => []),
  sortDreamsByDate: (dreams: any[]) => dreams,
}));

jest.doMock('@/apps/dreamer/core/dream/labels', () => ({
  getDreamThemeLabel: () => 'Mystique',
  getDreamTypeLabel: (dreamType: string) => dreamType,
}));

jest.doMock('@/apps/dreamer/features/journal/usage', () => ({
  isDreamAnalyzed: () => false,
}));

jest.doMock('@/apps/dreamer/core/dream/images', () => ({
  getDreamThumbnailUri: () => null,
  preloadImage: () => Promise.resolve(),
}));

jest.doMock('@/apps/dreamer/features/journal/ui/FilterBar', () => ({
  FilterBar: function MockFilterBar({
    items,
    onClear,
    clearTestID,
  }: {
    items: { id: string; active?: boolean; onPress: () => void; testID?: string }[];
    onClear: () => void;
    clearTestID?: string;
  }) {
    const hasActive = items.some((item) => item.id !== 'all' && item.active);
    return (
      <div>
        {items.map((item) => (
          <button key={item.id} data-testid={item.testID} onClick={item.onPress}>
            {item.id}
          </button>
        ))}
        {hasActive ? (
          <button data-testid={clearTestID} onClick={onClear}>
            clear
          </button>
        ) : null}
      </div>
    );
  },
}));

jest.doMock('@/apps/dreamer/core/ui/SearchBar', () => {
  const { searchBarLayout } = jest.requireActual('@/apps/dreamer/core/ui/SearchBar') as {
    searchBarLayout: (fontScale: number) => { minHeight: number };
  };
  return {
    searchBarLayout,
    SearchBar: ({
      testID,
      inputTestID,
      value,
      onChangeText,
    }: {
      testID?: string;
      inputTestID?: string;
      value: string;
      onChangeText: (text: string) => void;
    }) => (
      <div data-testid={testID ?? 'search-bar'}>
        <input
          data-testid={inputTestID ?? 'input.searchDreams'}
          value={value}
          onChange={(event) => onChangeText(event.target.value)}
        />
      </div>
    ),
  };
});

jest.doMock('@/shared/ui/AtmosphericBackground', () => ({
  AtmosphericBackground: () => <div data-testid="atmospheric-background" />,
}));

jest.doMock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({
  HeaderSignInLink: ({ onPress }: { onPress: () => void }) => <button onClick={onPress}>nav.sign_in</button>,
}));
jest.doMock('@/apps/dreamer/core/ui/PageHeader', () => ({
  PageHeaderContent: () => <div data-testid="page-header-content" />,
}));

jest.doMock('@/apps/dreamer/features/journal/ui/DateRangePicker', () => ({
  DateRangePicker: () => <div />,
}));

jest.doMock('@/apps/dreamer/features/journal/ui/DreamCard', () => ({
  DreamCard: () => <div />,
}));

jest.doMock('@/apps/dreamer/features/settings/GuestAccountRow', () => ({
  GuestAccountRow: () => <div />,
}));

jest.doMock('@shopify/flash-list', () => ({
  FlashList: ({
    ListHeaderComponent,
    ListEmptyComponent,
    data,
  }: {
    ListHeaderComponent?: React.ReactNode;
    ListEmptyComponent?: React.ComponentType;
    data?: { title: string }[];
  }) => <>{ListHeaderComponent}{data?.map(row => <span key={row.title}>{row.title}</span>)}{data?.length === 0 && ListEmptyComponent ? <ListEmptyComponent /> : null}</>,
}));

const mockPush = jest.fn();

jest.doMock('expo-router', () => ({
  router: { push: mockPush, setParams: jest.fn() },
  useFocusEffect: () => {},
  useNavigation: () => ({ setOptions: jest.fn() }),
  usePathname: () => '/journal',
  useLocalSearchParams: () => mockRouteParams,
}));

jest.doMock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, any>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      onScrollBeginDrag,
      onScrollEndDrag,
      onMomentumScrollBegin,
      onMomentumScrollEnd,
      contentContainerStyle,
      contentInsetAdjustmentBehavior,
      showsVerticalScrollIndicator,
      showsHorizontalScrollIndicator,
      horizontal,
      numberOfLines,
      adjustsFontSizeToFit,
      minimumFontScale,
      hitSlop,
      style,
      className,
      ...rest
    } = props;
    return {
      ...rest,
      ...(className ? { className } : {}),
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: any;
    }) => React.createElement(tag, toDomProps(props), children);
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    __esModule: true,
    ScrollView: createElement('div'),
    KeyboardAvoidingView: createElement('div'),
    Pressable: createElement('button'),
    Text: createElement('span'),
    View: createElement('div'),
    Keyboard: {
      // Intentionally omit isVisible: RN Web 0.21 does not implement it.
      addListener: () => ({ remove: () => {} }),
    },
    Platform: {
      OS: 'web',
      select: (values: Record<string, any>) => values?.web ?? values?.default,
    },
    StyleSheet: {
      create: <T extends Record<string, any>>(styles: T) => styles,
      absoluteFill: {},
      absoluteFillObject: {},
      hairlineWidth: 1,
    },
    useWindowDimensions: () => ({ width: mockWindowWidth, height: 844, scale: 1, fontScale: 1 }),
  };
});

jest.doMock('expo-haptics', () => ({
  impactAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
}));

jest.doMock('@/shared/ui/BottomSheet', () => ({
  BottomSheet: ({ children, visible, testID }: { children: React.ReactNode; visible: boolean; testID?: string }) => (
    visible ? <div data-testid={testID}>{children}</div> : null
  ),
}));

jest.doMock('@/apps/dreamer/features/journal/ui/EmptyState', () => ({
  EmptyState: () => <div data-testid="empty-state" />,
}));

jest.doMock('react-native-reanimated', () => {
  const View = function MockReanimatedView({
    children,
    style,
    entering,
    ...props
  }: {
    children?: React.ReactNode;
    style?: any;
    entering?: any;
    [key: string]: any;
  }) {
    return <div {...props}>{children}</div>;
  };
  const createAnimatedComponent = (Component: any) => {
    const AnimatedComponent = function MockAnimatedComponent({
      style,
      entering,
      ...props
    }: any) {
      return <Component {...props} />;
    };
    AnimatedComponent.displayName = 'ReanimatedAnimatedComponent';
    return AnimatedComponent;
  };
  const springifyChain = { damping: () => springifyChain };
  const enteringChain: any = {
    delay: () => enteringChain,
    duration: () => enteringChain,
    springify: () => springifyChain,
    withInitialValues: () => enteringChain,
    easing: () => enteringChain,
  };
  return {
    // Without `__esModule`, Babel's interop makes `default` the whole module object, so
    // `Animated.createAnimatedComponent` resolves to undefined. Flag it explicitly and
    // give the default export the full animated-component surface.
    __esModule: true,
    default: {
      View,
      Text: View,
      ScrollView: View,
      FlatList: View,
      createAnimatedComponent,
    },
    createAnimatedComponent,
    FadeInDown: enteringChain,
    SlideInDown: { springify: () => ({ damping: () => ({}) }) },
    useAnimatedStyle: () => ({}),
    useSharedValue: (val: any) => ({ value: val, get: () => val, set: () => {} }),
    useAnimatedScrollHandler: (handlers: any) => (event: any) => handlers.onScroll(event.nativeEvent ?? event),
    withTiming: (val: any) => val,
    withSpring: (val: any) => val,
    withDelay: (_d: number, val: any) => val,
    interpolate: () => 1,
    Extrapolation: { CLAMP: 'clamp' },
    runOnJS: (fn: any) => fn,
    cancelAnimation: () => {},
    Easing: {
      out: () => {},
      in: () => {},
      cubic: {},
      bezier: (..._points: number[]) => (value: any) => value,
    },
    // Reanimated CSS easing helpers, used by `@/shared/ui/motion`. They only need to be
    // inert values that survive being spread into a style object.
    cubicBezier: (...points: number[]) => `cubic-bezier(${points.join(', ')})`,
    linear: (...points: any[]) => `linear(${points.join(', ')})`,
    steps: (count: number) => `steps(${count})`,
    useReducedMotion: () => false,
    FadeIn: enteringChain,
    FadeOut: enteringChain,
    FadeInUp: enteringChain,
    LinearTransition: enteringChain,
  };
});

jest.doMock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0, top: 0, left: 0, right: 0 }),
  SafeAreaView: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
}));

jest.doMock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.doMock('@/apps/dreamer/features/journal/ui/JournalFirstPage', () => ({ JournalFirstPage: () => <div data-testid="journal-first-page" /> }));
// Sharing a card is covered with the screens that open it, not here.
jest.doMock('@/apps/dreamer/features/journal/share/DreamShareComposer', () => ({ DreamShareComposer: () => null }));

const { default: JournalListScreen } = require('@/app/(tabs)/journal');

describe('Journal advanced filter sheet', () => {
  it('shows the guest preview only until a symbol link requests a filtered journal', () => {
    mockHasDreams = false;
    mockPreview = true;
    mockPersistenceState = { status: 'loading', target: 'device' };
    const view = render(<JournalListScreen />);
    expect(screen.getByText('Preview entry')).toBeTruthy();
    mockRouteParams = { filter: 'test-symbol', symbol: 'd:water' };
    view.rerender(<JournalListScreen />);
    expect(screen.queryByText('Preview entry')).toBeNull();
  });

  it('waits for a successful read before presenting a first-use empty journal', () => {
    mockHasDreams = false;
    mockPersistenceState = { status: 'loading', target: 'device' };
    const view = render(<JournalListScreen />);
    expect(screen.queryByTestId('empty-state')).toBeNull();
    expect(screen.queryByTestId('journal-first-page')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();

    mockPersistenceState = { status: 'ready', target: 'device' };
    view.rerender(<JournalListScreen />);
    expect(screen.getByTestId('journal-first-page')).toBeTruthy();
  });

  it('hides first-use empty state after a failed read and wires retry', () => {
    mockHasDreams = false;
    mockPersistenceState = { status: 'error', operation: 'read', target: 'device' };

    render(<JournalListScreen />);

    expect(screen.queryByTestId('empty-state')).toBeNull();
    expect(screen.queryByTestId('journal-first-page')).toBeNull();
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'journal.persistence.retry' }));
    expect(mockRetryPersistence).toHaveBeenCalledTimes(1);
  });

  it('shows a checkmark for the selected theme', () => {
    render(<JournalListScreen />);

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    fireEvent.click(screen.getByText('Mystique'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));

    fireEvent.click(screen.getByTestId('btn.filterMore'));

    const checkmarks = screen.getAllByTestId('icon-checkmark');
    expect(checkmarks).toHaveLength(1);
    expect(screen.getByText('Mystique').closest('button')?.contains(checkmarks[0])).toBe(true);
  });

  it('[E] Given a theme is selected When selecting it again Then it clears the selection', () => {
    render(<JournalListScreen />);

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    fireEvent.click(screen.getByText('Mystique'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    fireEvent.click(screen.getByText('Mystique'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    expect(screen.queryAllByTestId('icon-checkmark')).toHaveLength(0);
  });

  it('keeps exactly three quick filters and a separate advanced action', () => {
    render(<JournalListScreen />);

    expect(screen.getByTestId('btn.filterAll')).toBeTruthy();
    expect(screen.getByTestId('btn.filterFavorites')).toBeTruthy();
    expect(screen.getByTestId('btn.filterToDeepen')).toBeTruthy();
    expect(screen.getByTestId('btn.filterMore')).toBeTruthy();
    expect(screen.queryByTestId('btn.filterAnalyzed')).toBeNull();
    expect(screen.queryByTestId('btn.filterExplored')).toBeNull();
  });

  it('exposes settings from the journal header without a fifth tab', () => {
    mockPush.mockReset();
    render(<JournalListScreen />);

    const settings = screen.getByTestId('btn.header.journal.settings');
    expect(settings.getAttribute('aria-label')).toBe('nav.settings');
    fireEvent.click(settings);
    expect(mockPush).toHaveBeenCalledWith('/settings');
    expect(screen.queryByTestId('tab.settings')).toBeNull();
  });

  it('keeps the journal title, settings and search together with 44 dp settings and filter actions', () => {
    render(<JournalListScreen />);
    const controls = screen.getByTestId('journal-search-controls');
    const settings = screen.getByTestId('btn.header.journal.settings');
    expect(controls.contains(screen.getByText('nav.journal'))).toBe(true);
    expect(controls.contains(screen.getByTestId('input.searchDreams'))).toBe(true);
    expect(controls.contains(settings)).toBe(true);
    for (const action of [settings, screen.getByTestId('btn.filterMore')]) {
      expect(action.className).toContain('min-h-[44px]');
      expect(action.className).toContain('min-w-[44px]');
    }
  });


  it('resets advanced filters when Tous is pressed', () => {
    render(<JournalListScreen />);

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    fireEvent.click(screen.getByText('Mystique'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));
    fireEvent.click(screen.getByTestId('btn.filterMore'));
    expect(screen.getAllByTestId('icon-checkmark').length).toBeGreaterThan(0);

    fireEvent.click(screen.getByTestId('btn.advancedFilters.cancel'));
    fireEvent.click(screen.getByTestId('btn.filterAll'));
    fireEvent.click(screen.getByTestId('btn.filterMore'));
    expect(screen.queryAllByTestId('icon-checkmark')).toHaveLength(0);
  });

  it('keeps search and three quick filters visible at 320dp without Atlas chrome', () => {
    mockWindowWidth = 320;
    render(<JournalListScreen />);

    expect(screen.getByTestId('btn.filterAll')).toBeTruthy();
    expect(screen.getByTestId('btn.filterFavorites')).toBeTruthy();
    expect(screen.getByTestId('btn.filterToDeepen')).toBeTruthy();
    expect(screen.getByTestId('component.searchBar')).toBeTruthy();
    expect(screen.getByTestId('btn.filterMore')).toBeTruthy();
    expect(screen.queryByTestId('btn.filterSearch')).toBeNull();
    expect(screen.queryByText('journal.atlas.search')).toBeNull();
  });

  it('surfaces an active advanced filter chip that Tous can reset', () => {
    render(<JournalListScreen />);

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    fireEvent.click(screen.getByText('Mystique'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));

    expect(screen.getByTestId('btn.filterTheme')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn.filterAll'));
    expect(screen.queryByTestId('btn.filterTheme')).toBeNull();
  });

  it('keeps recurrence combinable with a dream type and resets both in one action', () => {
    const { getUniqueDreamTypes } = require('@/apps/dreamer/features/journal/filters');
    getUniqueDreamTypes.mockReturnValue(['Symbolic Dream', 'Recurring Dream']);
    render(<JournalListScreen />);

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    fireEvent.click(screen.getByText('Symbolic Dream'));
    fireEvent.click(screen.getByText('journal.filter.recurring'));
    fireEvent.click(screen.getByText('journal.filter_sheet.sort.oldest'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));

    expect(screen.getByTestId('btn.filterRecurring')).toBeTruthy();
    fireEvent.click(screen.getByTestId('btn.clearFilters'));
    expect(screen.queryByTestId('btn.filterRecurring')).toBeNull();
    expect(screen.queryByTestId('btn.filterSearch')).toBeNull();

    fireEvent.click(screen.getByTestId('btn.filterMore'));
    expect(screen.queryAllByTestId('icon-checkmark')).toHaveLength(0);
  });

  it('keeps the query only in the search field and lets Tous reset it', () => {
    render(<JournalListScreen />);

    fireEvent.change(screen.getByTestId('input.searchDreams'), { target: { value: 'harbor' } });
    expect((screen.getByTestId('input.searchDreams') as HTMLInputElement).value).toBe('harbor');
    expect(screen.queryByTestId('btn.filterSearch')).toBeNull();
    fireEvent.click(screen.getByTestId('btn.filterAll'));
    expect((screen.getByTestId('input.searchDreams') as HTMLInputElement).value).toBe('');
  });
});
