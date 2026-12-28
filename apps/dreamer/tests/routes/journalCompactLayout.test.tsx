/* @jest-environment jsdom */

import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { ThemeLayout } from '@/shared/design/journalTheme';
import { getBottomNavigationLayout } from '@/shared/design/layout';
import { TID } from '@/shared/platform/testIDs';
import { searchBarLayout } from '@/apps/dreamer/core/ui/SearchBar';

jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));

jest.mock('@/shared/auth/AuthContext', () => ({ AuthContext: require('react').createContext(null) }));
jest.mock('@/apps/dreamer/features/journal/media/dreamMediaService', () => ({ resolveDreamMedia: async (dream: any) => ({ imageUrl: dream.imageUrl ?? '', thumbnailUrl: dream.thumbnailUrl }) }));
const mockResolveWithDiskCache = jest.fn(async (dream: any, _userId?: string | null, _cacheOnly?: boolean) => ({ imageUrl: dream.imageUrl ?? '', thumbnailUrl: dream.thumbnailUrl }));
jest.mock('@/apps/dreamer/features/journal/media/diskCache', () => ({ resolveWithDiskCache: (dream: any, userId: string | null, cacheOnly: boolean) => mockResolveWithDiskCache(dream, userId, cacheOnly) }));
jest.mock('@/apps/dreamer/features/journal/remote/useRemoteJournalList', () => ({ useRemoteJournalList: () => ({ items: [], loading: false, error: false, complete: true, loadMore: jest.fn() }) }));
jest.mock('@/apps/dreamer/features/journal/ui/RemoteJournalList', () => ({ RemoteJournalList: ({ header, onOpenDream }: any) => <div data-testid="journal-remote-preview">{header}<button onClick={() => onOpenDream({ remoteId: 2501 })}>Open remote preview</button></div> }));

const mockWindow = { width: 390, height: 844, scale: 1, fontScale: 1 };
const mockPush = jest.fn();
type GuestDream = {
  id: number;
  remoteId?: number;
  clientRequestId?: string;
  transcript: string;
  title: string;
  interpretation: string;
  shareableQuote: string;
  imageUrl: string;
  chatHistory: unknown[];
  dreamType: string;
  isAnalyzed: boolean;
};
const mockDreams: GuestDream[] = [];
const guestDream = {
  id: 1_700_000_000_000,
  transcript: 'A blue room',
  title: 'Blue room',
  interpretation: '',
  shareableQuote: '',
  imageUrl: '',
  chatHistory: [],
  dreamType: 'Symbolic Dream',
  isAnalyzed: false,
};
const mockKeyboardListeners = new Map<string, (e?: { endCoordinates?: { height?: number; screenY?: number } }) => void>();
const mockRetryPersistence = jest.fn(async () => undefined);
const mockPersistenceState = { status: 'ready' as const, target: 'device' as const };
const mockLoadRemoteDream = jest.fn();
const mockReloadDreams = jest.fn(async () => undefined);
let mockCompleteness: { status: 'incomplete' | 'loading' } | undefined;
let mockRemotePreviewAllowed = false;
const mockListScrollToOffset = jest.fn();
const mockListScrollToIndex = jest.fn();
const mockKeyboardDismiss = jest.fn();
let mockPlatform = 'android';
let mockListProps: Record<string, any> = {};
let mockHeaderOnLayout: ((event: any) => void) | undefined;

jest.mock('expo-router', () => ({
  router: { push: (...args: unknown[]) => mockPush(...args) },
  // This adapter renders the journal as the focused route, including blur cleanup.
  useFocusEffect: (effect: () => void | (() => void)) => require('react').useEffect(effect, [effect]),
  useLocalSearchParams: () => ({}),
}));
// Model UI-runtime values separately from screen state. Only the animated host
// subscribes; scrolling does not cause the Journal screen to render in this adapter.
jest.mock('react-native-reanimated', () => {
  const React = require('react');
  const base = jest.requireActual('@/tests/react-native-reanimated-stub');
  const listeners = new Set<() => void>();
  const View = (props: any) => {
    const [, update] = React.useReducer((n: number) => n + 1, 0);
    React.useLayoutEffect(() => { listeners.add(update); return () => { listeners.delete(update); }; }, []);
    const parts = Array.isArray(props.style) ? props.style : [props.style];
    const style = Object.assign({}, ...parts.map((part: any) => part?.__factory ? part.__factory() : part));
    return React.createElement(require('react-native').View, { ...props, style });
  };
  return { ...base, __esModule: true, default: { ...base.default, View },
    useSharedValue: (initial: number) => {
      const value = React.useRef(initial);
      return React.useMemo(() => ({ get: () => value.current, set: (next: number) => {
        if (next === value.current) return;
        value.current = next; listeners.forEach(notify => notify());
      } }), []);
    },
    useAnimatedStyle: (factory: () => unknown) => ({ __factory: factory }),
    useAnimatedScrollHandler: (handlers: any) => (event: any) => handlers.onScroll(event.nativeEvent ?? event),
  };
});
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }) }));
let mockInSideColumn = false;
jest.mock('@/apps/dreamer/core/navigation/SideColumnTabBarContext', () => ({ useTabBarInSideColumn: () => mockInSideColumn }));
jest.mock('react-native', () => {
  const React = require('react');
  const element = (tag: string) => function MockNativeElement({ children, testID, onPress, accessibilityLabel }: any) {
    return React.createElement(tag, { 'data-testid': testID, 'aria-label': accessibilityLabel, onClick: onPress }, children);
  };
  return {
    KeyboardAvoidingView: element('div'),
    Platform: { get OS() { return mockPlatform; }, select: (values: any) => values[mockPlatform] ?? values.default },
    Keyboard: {
      // RN Web 0.21 does not implement isVisible. Leave it unset on web so a
      // missing production guard fails this suite instead of being masked.
      get isVisible() {
        return mockPlatform === 'web' ? undefined : () => false;
      },
      addListener: (event: string, callback: (e?: { endCoordinates?: { height?: number; screenY?: number } }) => void) => {
        mockKeyboardListeners.set(event, callback);
        return { remove: () => mockKeyboardListeners.delete(event) };
      },
      dismiss: () => mockKeyboardDismiss(),
    },
    View: function MockView({
      children,
      testID,
      onPress,
      accessibilityLabel,
      style,
      pointerEvents,
      onTouchStart,
      onMoveShouldSetResponderCapture,
      onMoveShouldSetResponder,
      onResponderGrant,
      onResponderMove,
      onResponderRelease,
      onResponderTerminate,
      onLayout,
    }: any) {
      if (testID === 'journal-search-chrome') mockHeaderOnLayout = onLayout;
      // The animated host itself also updates on scroll, independently of the screen.
      if (testID === 'journal-search-controls') mockHeaderRenders += 1;
      const capturingRef = React.useRef(false);
      const toResponderEvent = (event: any) => {
        const native = event?.nativeEvent ?? event;
        return {
          nativeEvent: {
            pageX: event?.clientX ?? native?.clientX ?? native?.pageX ?? 0,
            pageY: event?.clientY ?? native?.clientY ?? native?.pageY ?? 0,
          },
        };
      };
      const handleDown = (event: any) => {
        capturingRef.current = false;
        onTouchStart?.(toResponderEvent(event));
      };
      const handleMove = (event: any) => {
        const responderEvent = toResponderEvent(event);
        if (!capturingRef.current) {
          const shouldCapture = onMoveShouldSetResponderCapture?.(responderEvent)
            || onMoveShouldSetResponder?.(responderEvent);
          if (shouldCapture) {
            capturingRef.current = true;
            onResponderGrant?.(responderEvent);
          }
        }
        if (capturingRef.current) {
          onResponderMove?.(responderEvent);
        }
      };
      const handleUp = (event: any) => {
        if (capturingRef.current) {
          onResponderRelease?.(toResponderEvent(event));
        }
        capturingRef.current = false;
      };
      const handleCancel = (event: any) => {
        if (capturingRef.current) {
          onResponderTerminate?.(toResponderEvent(event));
        }
        capturingRef.current = false;
      };
      const pointerProps = onTouchStart || onMoveShouldSetResponderCapture || onResponderMove
        ? {
            onPointerDown: handleDown,
            onPointerMove: handleMove,
            onPointerUp: handleUp,
            onPointerCancel: handleCancel,
            onMouseDown: handleDown,
            onMouseMove: handleMove,
            onMouseUp: handleUp,
          }
        : {};
      return React.createElement('div', {
        'data-testid': testID,
        'aria-label': accessibilityLabel,
        onClick: onPress,
        'data-style': JSON.stringify(style ?? {}),
        'data-pointer-events': pointerEvents,
        style: pointerEvents ? { pointerEvents } : undefined,
        ...pointerProps,
      }, children);
    },
    Text: element('span'), Pressable: element('button'),
    useWindowDimensions: () => mockWindow,
    StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
  };
});
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreams: () => ({
    dreams: mockDreams,
    completeness: mockCompleteness,
    remotePreviewAllowed: mockRemotePreviewAllowed,
    reloadDreams: mockReloadDreams,
    loadRemoteDreamForPreview: mockLoadRemoteDream,
    persistenceState: mockPersistenceState,
    retryPersistence: mockRetryPersistence,
  }),
}));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({ text: { primary: '#fff' }, action: { primaryText: '#111' } }) }));
jest.mock('@/shared/i18n/useTranslation', () => {
  const t = (key: string) => key;
  return { useTranslation: () => ({ t }) };
});
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => {
  const formatShortDate = () => '';
  // Stable like the real hook's, so month headings follow the dream's month only.
  const formatDate = (value: number) => { const date = new Date(value); return `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}`; };
  return { useLocaleFormatting: () => ({ formatShortDate, formatDate }) };
});
jest.mock('@/apps/dreamer/core/hooks/useClearWebFocus', () => ({ useClearWebFocus: () => {} }));
jest.mock('@/shared/platform/accessibility', () => ({ blurActiveElement: () => {} }));
jest.mock('@/shared/analytics/analytics', () => ({ trackProductEvent: () => Promise.resolve() }));
let mockThumbnailUri: string | null = null;
const mockPreloadImage = jest.fn(async (_uri: string, _cacheKey?: string) => undefined);
jest.mock('@/apps/dreamer/core/dream/images', () => ({
  getDreamThumbnailUri: () => mockThumbnailUri,
  getDreamThumbnailCacheKey: () => undefined,
  preloadImage: (uri: string, cacheKey?: string) => mockPreloadImage(uri, cacheKey),
}));
jest.mock('@/shared/ui/AtmosphericBackground', () => ({ AtmosphericBackground: () => null }));
// Count the controls outside the list, without replacing the actual JournalHeader.
let mockHeaderRenders = 0;
jest.mock('@/apps/dreamer/core/ui/NoctaliaScreenHeader', () => ({ HeaderSignInLink: () => null }));
jest.mock('@/apps/dreamer/core/ui/PageHeader', () => ({ PageHeaderContent: () => <header data-testid="journal-header">Journal</header> }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/features/settings/GuestAccountRow', () => ({ GuestAccountRow: () => <div data-testid="journal-guest-account" /> }));
jest.mock('@/apps/dreamer/features/journal/ui/DreamCard', () => ({
  DreamCard: ({ testID, scrollState, dream, onPress, onShare }: any) => (
    <>
      <button data-testid={testID} data-scroll-state={scrollState} onClick={() => onPress(dream)}>{dream.title}</button>
      <button onClick={() => onShare(dream)}>Share {dream.title}</button>
    </>
  ),
}));
let mockJournalLayout: 'cards' | 'compact' = 'cards';
jest.mock('@/apps/dreamer/features/journal/useJournalLayoutPreference', () => ({
  useJournalLayoutPreference: () => ({ loaded: true, preference: mockJournalLayout, setPreference: jest.fn() }),
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalCompactRow', () => ({
  JournalCompactRow: ({ testID, dream, onPress, sectionLabel }: any) => (
    <>
      {sectionLabel ? <h3 data-testid="journal-compact-month">{sectionLabel}</h3> : null}
      <button data-testid={testID} data-layout="compact" onClick={() => onPress(dream)}>{dream.title}</button>
    </>
  ),
}));
jest.mock('@/apps/dreamer/features/journal/share/DreamShareComposer', () => ({
  DreamShareComposer: ({ dream, visible, onClose }: any) => (
    <div data-testid="share-composer" data-dream={dream.title} data-visible={String(visible)}>
      <button onClick={onClose}>Close the share composer</button>
    </div>
  ),
}));
jest.mock('@/apps/dreamer/features/journal/ui/JournalFirstPage', () => ({ JournalFirstPage: ({ onStartDream, onStartRememberedDream, onSettings }: any) => <div data-testid="journal-first-page"><button onClick={onStartDream}>Start first dream</button><button onClick={onStartRememberedDream}>Old dream</button><button onClick={onSettings}>Settings</button></div> }));
jest.mock('@/apps/dreamer/features/journal/ui/EmptyState', () => ({ EmptyState: () => <div data-testid="journal-empty" /> }));
jest.mock('@/shared/ui/motion', () => ({ PressableScale: ({ children, onPress, testID }: any) => <button data-testid={testID} onClick={onPress}>{children}</button> }));
jest.mock('@/apps/dreamer/features/journal/ui/AdvancedFilterSheet', () => ({
  AdvancedFilterSheet: ({ visible, onClose }: any) => visible ? <button data-testid="advanced-filters" onClick={onClose}>Close</button> : null,
}));
jest.mock('@/apps/dreamer/core/ui/SearchBar', () => {
  const React = require('react');
  const { searchBarLayout: actualSearchBarLayout } = jest.requireActual('@/apps/dreamer/core/ui/SearchBar') as {
    searchBarLayout: (fontScale: number) => { minHeight: number };
  };
  const { useWindowDimensions } = require('react-native') as { useWindowDimensions: () => { fontScale: number } };
  return {
    searchBarLayout: actualSearchBarLayout,
    SearchBar: React.forwardRef(function MockSearchBar({ testID, inputTestID, value, onChangeText }: any, ref: any) {
      const { minHeight } = actualSearchBarLayout(useWindowDimensions().fontScale);
      return (
        <div data-testid={testID} data-min-height={minHeight} style={{ minHeight }}>
          <input
            ref={ref}
            data-testid={inputTestID}
            value={value}
            onChange={(event) => onChangeText(event.target.value)}
            onClick={(event) => event.currentTarget.focus()}
          />
          {value ? (
            <button type="button" data-testid="journal-search-clear" onClick={() => onChangeText('')}>
              Clear
            </button>
          ) : null}
        </div>
      );
    }),
  };
});
jest.mock('@/apps/dreamer/features/journal/ui/FilterBar', () => ({ FilterBar: ({ items }: any) => (
  <div data-testid="journal-filters">{items.map((item: any) => <button key={item.id} data-testid={`filter-${item.id}`} aria-pressed={item.active} onClick={item.onPress}>{item.id}</button>)}</div>
) }));
jest.mock('@shopify/flash-list', () => {
  const React = require('react');
  return { FlashList: React.forwardRef(function MockFlashList(props: any, ref: any) {
    mockListProps = props;
    React.useImperativeHandle(ref, () => ({
      scrollToOffset: (args: { offset: number; animated?: boolean }) => {
        mockListScrollToOffset(args);
        props.onScroll?.({
          nativeEvent: { contentOffset: { y: Math.max(0, args?.offset ?? 0) } },
        });
      },
      scrollToIndex: async (args: { index: number }) => { mockListScrollToIndex(args); },
    }));
    const Empty = props.ListEmptyComponent;
    return <div
      data-testid={props.testID}
      data-native-style={JSON.stringify(props.style ?? {})}
      style={{ overflow: 'auto' }}
      onScroll={(event: React.UIEvent<HTMLDivElement>) => {
        props.onScroll?.({
          nativeEvent: { contentOffset: { y: event.currentTarget.scrollTop } },
        });
      }}
    >
      {props.ListHeaderComponent}
      {props.data.length === 0
        ? (typeof Empty === 'function' ? <Empty /> : Empty)
        : props.data.map((item: { id: number }, index: number) => (
          <React.Fragment key={props.keyExtractor?.(item, index) ?? item.id}>
            {props.renderItem({ item, index })}
          </React.Fragment>
        ))}
      {props.ListFooterComponent}
    </div>;
  }) };
});

const { default: JournalScreen } = require('@/app/(tabs)/journal');

const MOCK_INSETS = { top: 24, bottom: 24 };

function flattenStyle(style: unknown): Record<string, number> {
  if (!style) return {};
  if (Array.isArray(style)) {
    return style.reduce<Record<string, number>>((acc, item) => ({ ...acc, ...flattenStyle(item) }), {});
  }
  return { ...(style as Record<string, number>) };
}

// RN hit testing, not CSS: `none` skips the view and its descendants, `box-none`
// skips only the view, and `box-only` captures the view while blocking children.
function isRnTouchable(node: Element): boolean {
  const self = node.getAttribute('data-pointer-events');
  if (self === 'none' || self === 'box-none') return false;

  let ancestor = node.parentElement;
  while (ancestor) {
    const pe = ancestor.getAttribute('data-pointer-events');
    if (pe === 'none' || pe === 'box-only') return false;
    ancestor = ancestor.parentElement;
  }
  return true;
}

function pressSearchControl(node: HTMLElement) {
  expect(isRnTouchable(node)).toBe(true);
  fireEvent.click(node);
}

function mobileSearchHeaderHeight(fontScale: number) {
  return MOCK_INSETS.top + ThemeLayout.spacing.sm + searchBarLayout(fontScale).minHeight + ThemeLayout.spacing.sm;
}

function overlayClearance(width: number, height: number, fontScale: number) {
  const navigationLayout = getBottomNavigationLayout(width, height, fontScale);
  return navigationLayout.barHeight + Math.max(
    MOCK_INSETS.bottom,
    navigationLayout.minimumBottomInset,
  );
}

function renderedListViewportStyle() {
  const viewport = screen.getByTestId(TID.List.Dreams).parentElement;
  return JSON.parse(viewport?.getAttribute('data-style') ?? '{}') as { flex?: number; marginBottom?: number };
}

// The list's bottom padding beyond its own spacing: the room it leaves for the glass navigation.
function listNavigationPadding() {
  return (flattenStyle(mockListProps.contentContainerStyle).paddingBottom ?? 0) - ThemeLayout.spacing.lg;
}

// On phones the header and search always float over the list and scroll away with it.
// The glass navigation floats over the list too: dreams scroll behind it to the screen's
// foot, and the list's bottom padding clears the bar so the last dream stays reachable.
function expectReachableListViewport(
  width: number,
  height: number,
  fontScale: number,
  keyboardVisible = false,
) {
  const searchMinHeight = searchBarLayout(fontScale).minHeight;
  const reservedOverlay = keyboardVisible ? 0 : overlayClearance(width, height, fontScale);
  const listStyle = renderedListViewportStyle();
  const contentStyle = flattenStyle(mockListProps.contentContainerStyle);
  const marginBottom = listStyle.marginBottom ?? 0;
  const extraNavPadding = (contentStyle.paddingBottom ?? 0) - ThemeLayout.spacing.lg;
  const listViewport = height - reservedOverlay;

  expect(Number(screen.getByTestId(TID.Component.SearchBar).getAttribute('data-min-height'))).toBe(searchMinHeight);
  expect(marginBottom).toBe(0);
  expect(extraNavPadding).toBe(reservedOverlay);
  expect(listStyle.flex).toBe(1);
  expect(listViewport).toBeGreaterThanOrEqual(120);

  const chromeNode = screen.getByTestId('journal-search-chrome');
  const controls = screen.getByTestId('journal-search-controls');
  const input = screen.getByTestId(TID.Input.SearchDreams);
  const chrome = JSON.parse(chromeNode.getAttribute('data-style') || '{}') as {
    position?: string;
  };
  expect(chromeNode.contains(controls)).toBe(true);
  expect(controls.contains(input)).toBe(true);
  // Only the controls catch touches: a drag elsewhere on the header reaches the list.
  expect(controls.getAttribute('data-pointer-events')).toBe('box-none');
  expect(chrome.position).toBe('absolute');
  expect(chromeNode.getAttribute('data-pointer-events')).toBe('box-none');
  expect(chromeNode.style.pointerEvents).toBe('box-none');
  expect(isRnTouchable(chromeNode)).toBe(false);
  expect(isRnTouchable(input)).toBe(true);
  expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId('journal-search-scroll-slot'))).toBe(true);
}

function startOverlaySearchDrag(distance: number, from: HTMLElement) {
  const controls = screen.getByTestId('journal-search-controls');
  expect(controls.contains(from) || controls === from).toBe(true);
  const startX = 120;
  const startY = 96;
  fireEvent.mouseDown(controls, { clientX: startX, clientY: startY, buttons: 1 });
  fireEvent.mouseMove(controls, { clientX: startX, clientY: startY - 9, buttons: 1 });
  fireEvent.mouseMove(controls, { clientX: startX, clientY: startY - distance, buttons: 1 });
  return { controls, startX, startY };
}

function dragFromSearchControls(distance: number, from: HTMLElement) {
  const { controls, startX, startY } = startOverlaySearchDrag(distance, from);
  fireEvent.mouseUp(controls, { clientX: startX, clientY: startY - distance, buttons: 0 });
}

function terminateOverlaySearchDrag(distance: number, from: HTMLElement) {
  const { controls, startX, startY } = startOverlaySearchDrag(distance, from);
  fireEvent.pointerCancel(controls, { clientX: startX, clientY: startY - distance });
}

function collapseSearchByOverlayGesture(offset: number) {
  const chrome = screen.getByTestId('journal-search-chrome');
  const controls = screen.getByTestId('journal-search-controls');
  const list = screen.getByTestId(TID.List.Dreams);
  const input = screen.getByTestId(TID.Input.SearchDreams);

  expect(chrome.contains(input)).toBe(true);
  expect(controls.contains(input)).toBe(true);
  expect(list.contains(chrome)).toBe(false);
  expect(list.contains(controls)).toBe(false);
  expect(chrome.getAttribute('data-pointer-events')).toBe('box-none');
  expect(chrome.style.pointerEvents).toBe('box-none');
  expect(isRnTouchable(chrome)).toBe(false);
  expect(controls.getAttribute('data-pointer-events')).toBe('box-none');
  expect(isRnTouchable(input)).toBe(true);

  // The overlay SearchBar covers the uncovered list box at 640x320 fontScale 2.
  // A vertical drag that begins on those controls must still reach FlashList.
  mockListScrollToOffset.mockClear();
  mockKeyboardDismiss.mockClear();
  act(() => {
    dragFromSearchControls(offset, input);
  });
  expect(mockListScrollToOffset).toHaveBeenCalled();
  expect(mockListScrollToOffset).toHaveBeenLastCalledWith({ offset, animated: false });
  expect(mockKeyboardDismiss).toHaveBeenCalled();
}

afterEach(() => {
  mockJournalLayout = 'cards';
  mockThumbnailUri = null;
  mockPreloadImage.mockClear();
  mockCompleteness = undefined;
  mockRemotePreviewAllowed = false;
  mockReloadDreams.mockClear();
  cleanup();
  mockDreams.length = 0;
  Object.assign(mockWindow, { width: 390, height: 844, fontScale: 1 });
  mockInSideColumn = false;
  mockPush.mockClear();
  mockPlatform = 'android';
  mockKeyboardListeners.clear();
  mockRetryPersistence.mockClear();
  mockListScrollToOffset.mockClear();
  mockListScrollToIndex.mockClear();
  mockKeyboardDismiss.mockClear();
});

describe('Journal compact large-text layout', () => {
  beforeEach(() => { mockDreams.push(guestDream); });
  it('keeps the journal title, settings and search visible for a populated journal and filtered results', () => {
    render(<JournalScreen />);
    const header = screen.getByTestId('journal-search-controls');
    expect(header.contains(screen.getByTestId(TID.Input.SearchDreams))).toBe(true);
    expect(header.textContent).toContain('nav.journal');
    expect(header.contains(screen.getByTestId(TID.Button.HeaderJournalSettings))).toBe(true);
    expect(screen.getByTestId(TID.List.Dreams).contains(header)).toBe(false);
    fireEvent.change(screen.getByTestId(TID.Input.SearchDreams), { target: { value: 'no matching dream' } });
    expect(screen.getByTestId('journal-search-controls')).toBe(header);
    expect(screen.queryByTestId('journal-first-page')).toBeNull();
  });
  it('pulls to refresh the journal on a phone, quietly, and stops the spinner once read', async () => {
    let finishReload: () => void = () => undefined;
    mockReloadDreams.mockImplementationOnce(() => new Promise<undefined>((resolve) => { finishReload = () => resolve(undefined); }));
    render(<JournalScreen />);
    expect(mockListProps.refreshing).toBe(false);
    act(() => { mockListProps.onRefresh(); });
    expect(mockReloadDreams).toHaveBeenCalledWith({ quiet: true });
    expect(mockListProps.refreshing).toBe(true);
    await act(async () => { finishReload(); });
    expect(mockListProps.refreshing).toBe(false);
  });

  it('offers no pull to refresh on the web list', () => {
    mockPlatform = 'web';
    render(<JournalScreen />);
    expect(mockListProps.onRefresh).toBeUndefined();
  });

  it('reserves the measured journal header height in a short landscape viewport', () => {
    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    render(<JournalScreen />);
    act(() => { mockHeaderOnLayout?.({ nativeEvent: { layout: { height: 240 } } }); });
    expect(JSON.parse(screen.getByTestId('journal-search-scroll-slot').getAttribute('data-style') || '{}').height).toBe(240);
    expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId('journal-search-controls'))).toBe(false);
    expect(screen.getByText('Blue room')).toBeTruthy();
  });

  it.each([[640, 320], [915, 412]])('keeps virtualization and persistent controls at %i by %i dp', (width: number, height: number) => {
    const view = render(<JournalScreen />);
    for (const scale of [1, 1.5, 2]) {
      Object.assign(mockWindow, { width, height, fontScale: scale });
      view.rerender(<JournalScreen />);
      const list = screen.getByTestId(TID.List.Dreams);
      const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
      expect(screen.getAllByTestId(TID.Component.SearchBar)).toHaveLength(1);
      expect(screen.getAllByTestId('journal-filters')).toHaveLength(1);
      expect(screen.getAllByTestId(TID.Button.HeaderJournalSettings)).toHaveLength(1);
      expect(list.contains(input)).toBe(false);
      expect(mockListProps.keyboardShouldPersistTaps).toBe('handled');
      expect(list.contains(screen.getByTestId('journal-guest-account'))).toBe(true);
      expect(React.isValidElement(mockListProps.ListHeaderComponent)).toBe(true);
      expectReachableListViewport(width, height, scale);
      expect(mockListProps.contentInsetAdjustmentBehavior).toBe('never');
      expect(typeof mockListProps.renderItem).toBe('function');
      expect(typeof mockListProps.keyExtractor).toBe('function');
      expect(typeof mockListProps.getItemType).toBe('function');
      input.focus();
      fireEvent.change(input, { target: { value: 'blue' } });
      expect(screen.getByTestId(TID.Input.SearchDreams)).toBe(input);
      fireEvent.change(input, { target: { value: 'blue room' } });
      expect(screen.getByTestId(TID.Input.SearchDreams)).toBe(input);
      expect(document.activeElement).toBe(input);
      if (screen.getByTestId('filter-favorites').getAttribute('aria-pressed') !== 'true') {
        fireEvent.click(screen.getByTestId('filter-favorites'));
      }
      expect(screen.getByTestId('filter-favorites').getAttribute('aria-pressed')).toBe('true');
      fireEvent.click(screen.getByTestId(TID.Button.FilterMore));
      expect(screen.getByTestId('advanced-filters')).toBeTruthy();

      input.focus();
      expect(document.activeElement).toBe(input);
      Object.assign(mockWindow, { width: height, height: width });
      view.rerender(<JournalScreen />);
      const inputAfterRotation = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
      expect(inputAfterRotation).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(inputAfterRotation.value).toBe('blue room');
      expect(screen.getByTestId('filter-favorites').getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByTestId('advanced-filters')).toBeTruthy();
      expect(screen.getByTestId(TID.List.Dreams).contains(inputAfterRotation)).toBe(false);
      expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId('journal-guest-account'))).toBe(true);
      expect(React.isValidElement(mockListProps.ListHeaderComponent)).toBe(true);
      expect(mockListProps.keyboardShouldPersistTaps).toBe('handled');
      fireEvent.click(screen.getByTestId('advanced-filters'));
      fireEvent.click(screen.getByTestId(TID.Button.HeaderJournalSettings));
      expect(mockPush).toHaveBeenLastCalledWith('/settings');
    }
  });

  it.each([1, 1.5])('keeps the Honor search input mounted and frees hidden navigation space with font scale %s', (fontScale: number) => {
    Object.assign(mockWindow, { width: 437, height: 949, fontScale });
    const view = render(<JournalScreen />);
    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    const list = screen.getByTestId(TID.List.Dreams);
    const navigationClearance = listNavigationPadding();
    expect(list.contains(input)).toBe(false);
    expect(list.contains(screen.getByTestId('journal-search-controls'))).toBe(false);
    expect(list.contains(screen.getByTestId('journal-guest-account'))).toBe(true);
    expect(React.isValidElement(mockListProps.ListHeaderComponent)).toBe(true);
    expectReachableListViewport(437, 949, fontScale);
    expect(navigationClearance).toBeGreaterThan(0);
    input.focus();
    fireEvent.change(input, { target: { value: 'blue room' } });

    act(() => { mockKeyboardListeners.get('keyboardDidShow')?.({ endCoordinates: { height: 459, screenY: 490 } }); });
    Object.assign(mockWindow, { height: 490 });
    view.rerender(<JournalScreen />);
    expect(screen.getByTestId(TID.Input.SearchDreams)).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(input.value).toBe('blue room');
    expect(listNavigationPadding()).toBe(0);
    expectReachableListViewport(437, 490, fontScale, true);
    expect(mockListProps.keyboardShouldPersistTaps).toBe('handled');
    expect(mockListProps.keyboardDismissMode).toBe('on-drag');

    act(() => { mockKeyboardListeners.get('keyboardDidHide')?.(); });
    Object.assign(mockWindow, { height: 949 });
    view.rerender(<JournalScreen />);
    expect(screen.getByTestId(TID.Input.SearchDreams)).toBe(input);
    expect(listNavigationPadding()).toBe(navigationClearance);
    expectReachableListViewport(437, 949, fontScale);
    view.unmount();
    expect(mockKeyboardListeners.size).toBe(0);
  });

  it('keeps search overlaid on iOS short landscape when the keyboard does not shrink the window', () => {
    mockPlatform = 'ios';
    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    render(<JournalScreen />);

    expectReachableListViewport(640, 320, 2);
    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    pressSearchControl(input);
    fireEvent.change(input, { target: { value: 'blue room' } });
    expect(document.activeElement).toBe(input);

    const heightBeforeKeyboard = mockWindow.height;
    act(() => {
      mockKeyboardListeners.get('keyboardWillShow')?.({
        endCoordinates: { height: 180, screenY: 140 },
      });
    });
    expect(mockWindow.height).toBe(heightBeforeKeyboard);
    expect(mockWindow.height).toBe(320);
    expectReachableListViewport(640, 320, 2, true);

    const chrome = JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}') as {
      position?: string;
    };
    expect(chrome.position).toBe('absolute');
    expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId('journal-search-scroll-slot'))).toBe(true);
    expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId(TID.List.DreamItem(guestDream.id)))).toBe(true);
    expect(screen.getByTestId(TID.Input.SearchDreams)).toBe(input);
    expect(isRnTouchable(input)).toBe(true);

    const searchHeaderHeight = mobileSearchHeaderHeight(2);
    collapseSearchByOverlayGesture(searchHeaderHeight);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ transform: [{ translateY: -searchHeaderHeight }] }),
    );
  });

  it.each([[640, 320], [915, 412]])('keeps the footer upsell after dreams and scrollable at %i by %i dp when a guest has a dream', (width: number, height: number) => {
    Object.assign(mockWindow, { width, height, fontScale: 2 });
    const view = render(<JournalScreen />);
    const list = screen.getByTestId(TID.List.Dreams);
    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    const guestAccount = screen.getByTestId('journal-guest-account');
    const dreamCard = screen.getByTestId(TID.List.DreamItem(guestDream.id));

    expect(list.contains(input)).toBe(false);
    expect(list.contains(guestAccount)).toBe(true);
    expect(list.contains(dreamCard)).toBe(true);
    expect(dreamCard.compareDocumentPosition(screen.getByTestId('journal-guest-account')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId('journal-empty')).toBeNull();
    expect(React.isValidElement(mockListProps.ListHeaderComponent)).toBe(true);
    expectReachableListViewport(width, height, 2);

    input.focus();
    fireEvent.change(input, { target: { value: 'blue room' } });
    expect(document.activeElement).toBe(input);
    Object.assign(mockWindow, { width: height, height: width });
    view.rerender(<JournalScreen />);
    const inputAfterRotation = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    expect(inputAfterRotation).toBe(input);
    expect(document.activeElement).toBe(input);
    expect(screen.getByTestId(TID.List.Dreams).contains(inputAfterRotation)).toBe(false);
    expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId('journal-guest-account'))).toBe(true);
    expect(screen.getByTestId(TID.List.Dreams).contains(screen.getByTestId(TID.List.DreamItem(guestDream.id)))).toBe(true);
    expectReachableListViewport(height, width, 2);
  });

  it('keeps dream cards reachable under the production SearchBar at 640 by 320 dp and fontScale 2', () => {
    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    render(<JournalScreen />);

    const searchHeaderHeight = mobileSearchHeaderHeight(2);
    const reservedOverlay = overlayClearance(640, 320, 2);
    const list = screen.getByTestId(TID.List.Dreams);
    const dreamCard = screen.getByTestId(TID.List.DreamItem(guestDream.id));
    const listStyle = renderedListViewportStyle();
    const uncoveredListBox = 320 - reservedOverlay;

    expect(reservedOverlay).toBeLessThanOrEqual(128);
    // The cards scroll behind the glass bar; the padding keeps the last one above it.
    expect(listStyle.marginBottom ?? 0).toBe(0);
    expect(listNavigationPadding()).toBe(reservedOverlay);
    expect(uncoveredListBox).toBeGreaterThanOrEqual(120);
    expect(list.contains(screen.getByTestId(TID.Input.SearchDreams))).toBe(false);
    expect(list.contains(dreamCard)).toBe(true);
    expect(dreamCard.compareDocumentPosition(screen.getByTestId('journal-guest-account')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(list.contains(screen.getByTestId('journal-search-scroll-slot'))).toBe(true);

    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    pressSearchControl(input);
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, { target: { value: 'blue room' } });
    expect(input.value).toBe('blue room');

    const clear = screen.getByTestId('journal-search-clear');
    pressSearchControl(clear);
    expect(input.value).toBe('');
    expect(screen.queryByTestId('journal-search-clear')).toBeNull();
    expect(document.activeElement).toBe(input);

    mockListScrollToOffset.mockClear();
    mockKeyboardDismiss.mockClear();
    pressSearchControl(input);
    expect(document.activeElement).toBe(input);
    expect(mockListScrollToOffset).not.toHaveBeenCalled();
    expect(mockKeyboardDismiss).not.toHaveBeenCalled();

    collapseSearchByOverlayGesture(searchHeaderHeight);
    const chrome = JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}') as {
      transform?: { translateY: number }[];
    };
    expect(chrome.transform).toEqual([{ translateY: -searchHeaderHeight }]);
    expect(list.contains(screen.getByTestId(TID.List.DreamItem(guestDream.id)))).toBe(true);
    expectReachableListViewport(640, 320, 2);
  });

  it('idles scrolling when a forwarded overlay search drag is terminated', async () => {
    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    render(<JournalScreen />);

    const searchHeaderHeight = mobileSearchHeaderHeight(2);
    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    const dreamCard = screen.getByTestId(TID.List.DreamItem(guestDream.id));

    expectReachableListViewport(640, 320, 2);
    pressSearchControl(input);
    expect(document.activeElement).toBe(input);
    const renderItem = mockListProps.renderItem;
    expect(dreamCard.hasAttribute('data-scroll-state')).toBe(false);
    act(() => {
      mockListProps.onViewableItemsChanged({ viewableItems: [{ index: 0, item: guestDream }], changed: [] });
    });
    await waitFor(() => expect(mockResolveWithDiskCache).toHaveBeenCalled());
    mockResolveWithDiskCache.mockClear();
    const screenRenders = mockHeaderRenders;
    expect(screenRenders).toBeGreaterThan(0);

    mockListScrollToOffset.mockClear();
    mockKeyboardDismiss.mockClear();
    act(() => {
      terminateOverlaySearchDrag(searchHeaderHeight, input);
    });

    expect(mockListScrollToOffset).toHaveBeenCalled();
    expect(mockKeyboardDismiss).toHaveBeenCalled();
    expect(mockListProps.renderItem).toBe(renderItem);
    expect(mockListProps.extraData).toBeUndefined();

    // Once the terminated drag rests, the visible window is warmed again.
    await waitFor(() => {
      expect(mockResolveWithDiskCache).toHaveBeenCalledWith(expect.objectContaining({ id: guestDream.id }), null, false);
    });
    expect(mockListProps.renderItem).toBe(renderItem);
    expect(mockListProps.extraData).toBeUndefined();
    // Starting and resting a scroll does not render the screen again.
    expect(mockHeaderRenders).toBe(screenRenders);
  });

  it('resets overlay drag origin when the keyed list remounts', () => {
    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    const view = render(<JournalScreen />);

    const searchHeaderHeight = mobileSearchHeaderHeight(2);
    expect(mockListProps.numColumns).toBe(2);
    expectReachableListViewport(640, 320, 2);

    collapseSearchByOverlayGesture(searchHeaderHeight);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ transform: [{ translateY: -searchHeaderHeight }] }),
    );

    Object.assign(mockWindow, { width: 320, height: 640, fontScale: 2 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(1);
    expectReachableListViewport(320, 640, 2);

    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
    expectReachableListViewport(640, 320, 2);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({
        position: 'absolute',
        transform: [{ translateY: 0 }],
      }),
    );

    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    mockListScrollToOffset.mockClear();
    act(() => {
      dragFromSearchControls(9, input);
    });
    expect(mockListScrollToOffset).toHaveBeenCalled();
    expect(mockListScrollToOffset.mock.calls.every(([args]: [{ offset: number }]) => args.offset <= 9)).toBe(true);
    expect(mockListScrollToOffset).toHaveBeenLastCalledWith({ offset: 9, animated: false });
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ transform: [{ translateY: -9 }] }),
    );
  });

  it('resets overlay drag origin when returning from desktop', () => {
    mockPlatform = 'web';
    Object.assign(mockWindow, { width: 590, height: 320, fontScale: 2 });
    const view = render(<JournalScreen />);

    const searchHeaderHeight = mobileSearchHeaderHeight(2);
    expect(mockListProps.numColumns).toBe(1);
    expectReachableListViewport(590, 320, 2);

    collapseSearchByOverlayGesture(searchHeaderHeight);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ transform: [{ translateY: -searchHeaderHeight }] }),
    );

    Object.assign(mockWindow, { width: 1440, height: 900, fontScale: 2 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
    expect(mockListProps.ListHeaderComponent).toBeUndefined();

    Object.assign(mockWindow, { width: 590, height: 320, fontScale: 2 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(1);
    expectReachableListViewport(590, 320, 2);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({
        position: 'absolute',
        transform: [{ translateY: 0 }],
      }),
    );

    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    mockListScrollToOffset.mockClear();
    act(() => {
      dragFromSearchControls(9, input);
    });
    expect(mockListScrollToOffset).toHaveBeenCalled();
    expect(mockListScrollToOffset.mock.calls.every(([args]: [{ offset: number }]) => args.offset <= 9)).toBe(true);
    expect(mockListScrollToOffset).toHaveBeenLastCalledWith({ offset: 9, animated: false });
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ transform: [{ translateY: -9 }] }),
    );
  });

  it('preserves overlay drag origin when the keyed list does not remount', () => {
    // A tablet centres a journal's only dream, in one column.
    mockDreams.push({ ...guestDream, id: guestDream.id - 1 });
    Object.assign(mockWindow, { width: 640, height: 800, fontScale: 2 });
    const view = render(<JournalScreen />);

    expect(mockListProps.numColumns).toBe(2);
    expectReachableListViewport(640, 800, 2);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ position: 'absolute', transform: [{ translateY: 0 }] }),
    );

    const retainedOffset = 240;
    act(() => {
      mockListProps.onScroll({
        nativeEvent: { contentOffset: { y: retainedOffset } },
      });
    });

    Object.assign(mockWindow, { width: 640, height: 320, fontScale: 2 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
    expectReachableListViewport(640, 320, 2);
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({
        position: 'absolute',
        transform: [{ translateY: -mobileSearchHeaderHeight(2) }],
      }),
    );

    const input = screen.getByTestId(TID.Input.SearchDreams) as HTMLInputElement;
    const searchHeaderHeight = mobileSearchHeaderHeight(2);
    mockListScrollToOffset.mockClear();
    act(() => {
      dragFromSearchControls(9, input);
    });
    expect(mockListScrollToOffset).toHaveBeenCalled();
    expect(mockListScrollToOffset.mock.calls.every(([args]: [{ offset: number }]) => args.offset >= retainedOffset)).toBe(true);
    expect(mockListScrollToOffset).toHaveBeenLastCalledWith({ offset: retainedOffset + 9, animated: false });
    expect(JSON.parse(screen.getByTestId('journal-search-chrome').getAttribute('data-style') || '{}')).toEqual(
      expect.objectContaining({ transform: [{ translateY: -searchHeaderHeight }] }),
    );
  });

  // Settings › Journal display › Compact used to be saved and never read (2026-11-19).
  it('lists the dreams as compact rows, headed by their month, once Compact is chosen', () => {
    mockDreams.push({ ...guestDream, id: guestDream.id - 86_400_000, title: 'Same month' });
    mockDreams.push({ ...guestDream, id: Date.UTC(2023, 5, 15, 12), title: 'Earlier month' });
    const { rerender } = render(<JournalScreen />);
    expect(screen.getByTestId(TID.List.DreamItem(guestDream.id)).getAttribute('data-layout')).toBeNull();
    expect(mockListProps.ItemSeparatorComponent).toEqual(expect.any(Function));
    const cardsKey = mockListProps.getItemType(mockDreams[1], 1);

    mockJournalLayout = 'compact';
    rerender(<JournalScreen />);

    for (const dream of mockDreams) {
      expect(screen.getByTestId(TID.List.DreamItem(dream.id)).getAttribute('data-layout')).toBe('compact');
    }
    expect(mockListProps.ItemSeparatorComponent).toBeUndefined();
    expect(screen.getAllByTestId('journal-compact-month')).toHaveLength(2);
    expect(mockListProps.getItemType(mockDreams[1], 1)).toBe('compact-row');
    expect(cardsKey).not.toBe('compact-row');
    fireEvent.click(screen.getByTestId(TID.List.DreamItem(guestDream.id)));
    expect(mockPush).toHaveBeenCalled();
  });
  it('preserves the fixed desktop header and grid', () => {
    mockPlatform = 'web';
    Object.assign(mockWindow, { width: 1440, height: 900, fontScale: 1.5 });
    render(<JournalScreen />);
    const list = screen.getByTestId(TID.List.Dreams);
    expect(list.contains(screen.getByTestId(TID.Input.SearchDreams))).toBe(false);
    expect(list.contains(screen.getByTestId('journal-guest-account'))).toBe(true);
    expect(mockListProps.ListHeaderComponent).toBeUndefined();
    expect(mockListProps.style).toBeUndefined();
    expect(mockListProps.numColumns).toBe(2);
  });
});

describe('Journal on an iPhone Duo', () => {
  beforeEach(() => {
    for (let night = 0; night < 8; night += 1) {
      mockDreams.push({ ...guestDream, id: guestDream.id - night * 86_400_000, title: `Night ${night}` });
    }
  });

  const tokens = (indices: number[]) => indices.map((index) => ({ index, item: mockListProps.data[index], key: String(index), isViewable: true }));
  // The list's two viewability reports: any part in view (for thumbnails), at least half in view.
  const report = ({ inView, halfInView }: { inView: number[]; halfInView: number[] }) => act(() => {
    mockListProps.onViewableItemsChanged({ viewableItems: tokens(inView), changed: [] });
    mockListProps.viewabilityConfigCallbackPairs[0].onViewableItemsChanged({ viewableItems: tokens(halfInView), changed: [] });
  });

  it.each([
    [412, 678, 1], // folded, less its status bar column
    [669, 951, 2], // open
    [897, 669, 2], // open on its side, less its status bar column
  ])('lays a %i by %i window out in %i columns', (width: number, height: number, columns: number) => {
    Object.assign(mockWindow, { width, height });
    render(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(columns);
  });

  it('lets the dreams scroll to the bottom safe area when the navigation stands in the side column', () => {
    // The column is iOS's alone.
    mockPlatform = 'ios';
    mockInSideColumn = true;
    Object.assign(mockWindow, { width: 382, height: 678 });
    render(<JournalScreen />);
    // No floating bar to clear: the last dream stops above the home indicator only.
    expect(listNavigationPadding()).toBe(MOCK_INSETS.bottom);

    // Folding reports a keyboard of no height, never hidden while folded: the foot stays clear.
    act(() => { mockKeyboardListeners.get('keyboardWillShow')?.({ endCoordinates: { height: 0, screenY: 678 } }); });
    expect(listNavigationPadding()).toBe(MOCK_INSETS.bottom);
  });

  it('opens the new columns on the dream at the top when the Duo folds', () => {
    Object.assign(mockWindow, { width: 669, height: 951 });
    const view = render(<JournalScreen />);
    act(() => { mockListProps.onLoad(); });
    // The last sliver of the row of dreams 4 and 5 is still in view; 6 and 7 fill the screen.
    report({ inView: [4, 5, 6, 7], halfInView: [6, 7] });
    expect(mockListProps.viewabilityConfigCallbackPairs[0].viewabilityConfig.itemVisiblePercentThreshold).toBe(50);
    expect(mockListScrollToIndex).not.toHaveBeenCalled();

    Object.assign(mockWindow, { width: 412, height: 678 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(1);
    act(() => { mockListProps.onLoad(); });
    expect(mockListScrollToIndex).toHaveBeenCalledTimes(1);
    expect(mockListScrollToIndex).toHaveBeenCalledWith({
      index: 6,
      animated: false,
      viewOffset: -(MOCK_INSETS.top + ThemeLayout.spacing.sm),
    });

    // Loaded again in the same columns (a filter on the web), the list stays where it is.
    act(() => { mockListProps.onLoad(); });
    expect(mockListScrollToIndex).toHaveBeenCalledTimes(1);
  });

  it('keeps a journal read from its first dream at the top when the Duo opens', () => {
    Object.assign(mockWindow, { width: 412, height: 678 });
    const view = render(<JournalScreen />);
    report({ inView: [0, 1], halfInView: [0] });

    Object.assign(mockWindow, { width: 669, height: 951 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
    act(() => { mockListProps.onLoad(); });
    expect(mockListScrollToIndex).not.toHaveBeenCalled();
  });

  it('does not carry the dream kept through a fold into new search results', () => {
    Object.assign(mockWindow, { width: 669, height: 951 });
    const view = render(<JournalScreen />);
    report({ inView: [4, 5], halfInView: [4, 5] });
    Object.assign(mockWindow, { width: 412, height: 678 });
    view.rerender(<JournalScreen />);

    fireEvent.change(screen.getByTestId(TID.Input.SearchDreams), { target: { value: 'Night' } });
    act(() => { mockListProps.onLoad(); });
    expect(mockListProps.data.length).toBeGreaterThan(4);
    expect(mockListScrollToIndex).not.toHaveBeenCalled();
  });

  it('keeps the desktop grid where it is when only the window height changes', () => {
    mockPlatform = 'web';
    Object.assign(mockWindow, { width: 1280, height: 800 });
    const view = render(<JournalScreen />);
    report({ inView: [4, 5, 6], halfInView: [4, 5, 6] });

    // Short enough to regroup a phone list, which the desktop grid does not use.
    Object.assign(mockWindow, { width: 1280, height: 400 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
    act(() => { mockListProps.onLoad(); });
    expect(mockListScrollToIndex).not.toHaveBeenCalled();
  });

  it('keeps two columns on the web while the keyboard covers the open Duo on its side', () => {
    mockPlatform = 'web';
    Object.assign(mockWindow, { width: 897, height: 669 });
    const view = render(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);

    // The visual viewport, which the web window follows, shrinks above the keyboard.
    Object.assign(mockWindow, { width: 897, height: 370 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
  });
});

describe('Journal on a tablet', () => {
  const night = (index: number) => ({ ...guestDream, id: guestDream.id - index * 86_400_000, title: `Night ${index}` });

  it('regroups the dreams when it is turned, and opens on the dream at the top', () => {
    for (let index = 0; index < 8; index += 1) mockDreams.push(night(index));
    Object.assign(mockWindow, { width: 834, height: 1210 });
    const view = render(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(2);
    act(() => {
      mockListProps.viewabilityConfigCallbackPairs[0].onViewableItemsChanged({
        viewableItems: [4, 5].map((index) => ({ index, item: mockListProps.data[index], key: String(index), isViewable: true })),
        changed: [],
      });
    });

    Object.assign(mockWindow, { width: 1210, height: 834 });
    view.rerender(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(3);
    act(() => { mockListProps.onLoad(); });
    expect(mockListScrollToIndex).toHaveBeenCalledWith(expect.objectContaining({ index: 4, animated: false }));
  });

  it('gives the columns the room of the whole journal, not of a filter', () => {
    for (let index = 0; index < 8; index += 1) mockDreams.push(night(index));
    Object.assign(mockWindow, { width: 1210, height: 834 });
    render(<JournalScreen />);
    fireEvent.change(screen.getByTestId(TID.Input.SearchDreams), { target: { value: 'Night 3' } });
    expect(mockListProps.data).toHaveLength(1);
    expect(mockListProps.numColumns).toBe(3);
  });

  it('centres the only dream of a journal', () => {
    mockDreams.push(night(0));
    Object.assign(mockWindow, { width: 1210, height: 834 });
    render(<JournalScreen />);
    expect(mockListProps.numColumns).toBe(1);
    const cell = screen.getByTestId(TID.List.DreamItem(guestDream.id)).parentElement;
    expect(JSON.parse(cell?.getAttribute('data-style') ?? '{}')).toEqual({ maxWidth: 589 });
  });
});

it('keeps exhaustive retry available after remote previews have finished', () => {
  const { AuthContext } = require('@/shared/auth/AuthContext');
  mockCompleteness = { status: 'incomplete' };
  mockRemotePreviewAllowed = true;
  mockDreams.length = 0;
  render(<AuthContext.Provider value={{ user: { id: 'owner-a' } }}><JournalScreen /></AuthContext.Provider>);
  expect(screen.getByTestId('journal-remote-preview')).toBeTruthy();
  expect(screen.getByText('journal.completeness.incomplete')).toBeTruthy();
  fireEvent.click(screen.getByText('journal.persistence.retry'));
  expect(mockReloadDreams).toHaveBeenCalledTimes(1);
});

it('opens the selected card with its stable remote identity when timestamps collide', () => {
  mockDreams.push({ ...guestDream, remoteId: 17, title: 'Other dream' }, { ...guestDream, remoteId: 2501, clientRequestId: 'last-request', title: 'Selected dream' });
  render(<JournalScreen />);
  fireEvent.click(screen.getByText('Selected dream'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: {
    id: String(guestDream.id), remoteId: '2501', clientRequestId: 'last-request',
  } });
});

// Closing the composer used to leave the dreamer on the dream's page, opened behind it.
it.each(['ios', 'android'])('shares a card over the journal, which the dreamer stays in, on %s', (platform: string) => {
  mockPlatform = platform;
  mockDreams.push({ ...guestDream, remoteId: 17, title: 'Other dream' }, { ...guestDream, remoteId: 2501, clientRequestId: 'last-request', title: 'Selected dream' });
  render(<JournalScreen />);
  expect(screen.queryByTestId('share-composer')).toBeNull();
  fireEvent.click(screen.getByText('Share Selected dream'));
  const composer = screen.getByTestId('share-composer');
  expect(composer.getAttribute('data-dream')).toBe('Selected dream');
  expect(composer.getAttribute('data-visible')).toBe('true');
  fireEvent.click(screen.getByText('Close the share composer'));
  expect(screen.getByTestId('share-composer').getAttribute('data-visible')).toBe('false');
  expect(mockPush).not.toHaveBeenCalled();
});

it('follows the shared dream through a sync that names it, and lets it go once closed or deleted', () => {
  jest.useFakeTimers();
  try {
    mockDreams.push({ ...guestDream, clientRequestId: 'unsynced-request', title: 'Selected dream' });
    const { rerender } = render(<JournalScreen />);
    fireEvent.click(screen.getByText('Share Selected dream'));
    // Sync gives the dream its server identity and its painting's name while the sheet is open.
    mockDreams[0] = { ...mockDreams[0], remoteId: 2501, title: 'Selected dream, named' };
    rerender(<JournalScreen />);
    expect(screen.getByTestId('share-composer').getAttribute('data-dream')).toBe('Selected dream, named');
    fireEvent.click(screen.getByText('Close the share composer'));
    expect(screen.getByTestId('share-composer').getAttribute('data-visible')).toBe('false');
    act(() => { jest.advanceTimersByTime(600); });
    expect(screen.queryByTestId('share-composer')).toBeNull();
    fireEvent.click(screen.getByText(/^Share Selected dream/));
    expect(screen.getByTestId('share-composer').getAttribute('data-visible')).toBe('true');
    const shared = mockDreams[0];
    mockDreams.length = 0;
    rerender(<JournalScreen />);
    expect(screen.queryByTestId('share-composer')).toBeNull();
    // Back with its account, the dream does not reopen the composer on its own.
    mockDreams.push(shared);
    rerender(<JournalScreen />);
    expect(screen.queryByTestId('share-composer')).toBeNull();
  } finally { jest.useRealTimers(); }
});

it('opens the dream with its share asked for from a card share on the web', () => {
  mockPlatform = 'web';
  mockDreams.push({ ...guestDream, remoteId: 2501, clientRequestId: 'last-request', title: 'Selected dream' });
  render(<JournalScreen />);
  fireEvent.click(screen.getByText('Share Selected dream'));
  expect(screen.queryByTestId('share-composer')).toBeNull();
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: {
    id: String(guestDream.id), remoteId: '2501', clientRequestId: 'last-request', share: '1',
  } });
});

it('carries stable identity from a cold remote preview into the detail route', async () => {
  const { AuthContext } = require('@/shared/auth/AuthContext');
  mockRemotePreviewAllowed = true;
  mockLoadRemoteDream.mockResolvedValue({ ...guestDream, remoteId: 2501, clientRequestId: 'preview-request' });
  render(<AuthContext.Provider value={{ user: { id: 'owner-a' } }}><JournalScreen /></AuthContext.Provider>);
  await act(async () => { fireEvent.click(screen.getByText('Open remote preview')); });
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/journal/[id]', params: {
    id: String(guestDream.id), remoteId: '2501', clientRequestId: 'preview-request',
  } });
});

describe('Journal first page', () => {
  it('opens the standard editor first and offers older dreams separately after an empty read', () => {
    render(<JournalScreen />);
    expect(screen.getByTestId('journal-first-page')).toBeTruthy();
    expect(screen.queryByTestId(TID.Input.SearchDreams)).toBeNull();
    fireEvent.click(screen.getByText('Start first dream'));
    expect(mockPush).toHaveBeenLastCalledWith('/recording');
    fireEvent.click(screen.getByText('Old dream'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/recording', params: { intent: 'remembered', source: 'journal' } });
    fireEvent.click(screen.getByText('Settings'));
    expect(mockPush).toHaveBeenCalledWith('/settings');
  });

  it.each(['loading', 'incomplete'] as const)('does not treat %s synchronization as an empty journal', (status: 'loading' | 'incomplete') => {
    mockCompleteness = { status };
    render(<JournalScreen />);
    expect(screen.queryByTestId('journal-first-page')).toBeNull();
  });
});

// A native disk/signing promise can finish after the finger starts scrolling.
// UI journeys cannot deterministically hold that native promise at this boundary.
it('defers thumbnail decoding when a pending resolver finishes during a drag and resumes when idle', async () => {
  mockDreams.push(guestDream);
  mockThumbnailUri = 'https://example.test/dream-thumb.webp';
  mockResolveWithDiskCache.mockClear();
  let finishResolve!: (value: { imageUrl: string; thumbnailUrl: string }) => void;
  mockResolveWithDiskCache.mockImplementationOnce(() => new Promise((resolve) => { finishResolve = resolve; }));
  render(<JournalScreen />);
  await waitFor(() => expect(mockResolveWithDiskCache).toHaveBeenCalledTimes(1));
  act(() => {
    mockListProps.onViewableItemsChanged({ viewableItems: [{ index: 0, item: guestDream }], changed: [] });
    mockListProps.onScrollBeginDrag();
  });
  await act(async () => { finishResolve({ imageUrl: '', thumbnailUrl: mockThumbnailUri! }); });
  expect(mockPreloadImage).not.toHaveBeenCalled();
  act(() => { mockListProps.onMomentumScrollEnd(); });
  await waitFor(() => expect(mockPreloadImage).toHaveBeenCalledWith(mockThumbnailUri, undefined));
});
