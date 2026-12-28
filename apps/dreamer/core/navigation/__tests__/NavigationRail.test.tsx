/* @jest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import React, { useEffect } from 'react';

import { withNavigationRail } from '@/apps/dreamer/core/navigation/NavigationRail';
import {
  SideColumnTabBarProvider,
  useSideColumnTabBar,
  type SideColumn,
  type SideColumnTabBar as SideColumnTabBarState,
  type SideColumnTabBarOwner,
} from '@/apps/dreamer/core/navigation/SideColumnTabBarContext';
import { SideGuttersProvider, WholeWindow, useContentWindow, useNavigationRailWidth } from '@/shared/design/ContentWindowContext';

const LANDSCAPE = { width: 1210, height: 834, scale: 2, fontScale: 1 };
const PORTRAIT = { width: 834, height: 1210, scale: 2, fontScale: 1 };

let mockWindow = LANDSCAPE;
let mockPathname = '/journal';

jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios ?? options.default },
  View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  useWindowDimensions: () => mockWindow,
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 32, right: 0, bottom: 20, left: 0 }) }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('expo-router', () => ({ usePathname: () => mockPathname }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ mode: 'dark', ambience: 'night' }) }));
jest.mock('@/apps/dreamer/core/navigation/SideColumnTabBar', () => ({
  SideColumnTabBar: ({ column, bar }: { column: SideColumn; bar: SideColumnTabBarState }) => (
    <button data-testid="rail" data-column={JSON.stringify(column)} data-active={bar.activeKey} onClick={() => bar.onSelect('stats')} />
  ),
}));

const mounted = jest.fn();
const onSelect = jest.fn();

function screenFor(owner: SideColumnTabBarOwner) {
  return withNavigationRail(function Page() {
    const ownBar = !useSideColumnTabBar(owner, { onSelect });
    const { width } = useContentWindow();
    const railWidth = useNavigationRailWidth();
    useEffect(() => { mounted(); }, []);
    return (
      <>
        <span data-testid="page">{JSON.stringify({ width, railWidth, ownBar })}</span>
        <WholeWindow><Overlay /></WholeWindow>
      </>
    );
  }, owner);
}

function Overlay() {
  return <span data-testid="overlay">{useContentWindow().width}</span>;
}

const Tabs = screenFor('tabs');
const Capture = screenFor('recording');
const page = () => JSON.parse(screen.getByTestId('page').textContent ?? '{}');

afterEach(() => {
  cleanup();
  jest.clearAllMocks();
  mockWindow = LANDSCAPE;
  mockPathname = '/journal';
});

it('stands the navigation beside the page of a tablet on its side', () => {
  render(<Tabs />);

  expect(page()).toEqual({ width: 1114, railWidth: 96, ownBar: false });
  expect(screen.getByTestId('rail').getAttribute('data-column')).toBe(JSON.stringify({ side: 'left', width: 96, rail: true }));
  expect(screen.getByTestId('rail').getAttribute('data-active')).toBe('journal');
  fireEvent.click(screen.getByTestId('rail'));
  expect(onSelect).toHaveBeenCalledWith('stats');
});

it('gives the page its window and its own bar back upright, without mounting it again', () => {
  const { rerender } = render(<Tabs />);
  mockWindow = PORTRAIT;
  rerender(<Tabs />);

  expect(page()).toEqual({ width: 834, railWidth: 0, ownBar: true });
  expect(screen.queryByTestId('rail')).toBeNull();
  expect(mounted).toHaveBeenCalledTimes(1);
});

it('keeps the tab it was left on under a screen pushed above the tabs', () => {
  const { rerender } = render(<Tabs />);
  for (const path of ['/journal/12', '/settings', '/recording']) {
    mockPathname = path;
    rerender(<Tabs />);
    expect(screen.getByTestId('rail').getAttribute('data-active')).toBe('journal');
  }
  mockPathname = '/explore';
  rerender(<Tabs />);
  expect(screen.getByTestId('rail').getAttribute('data-active')).toBe('explore');
});

it('shows Capture as the open destination beside Capture', () => {
  mockPathname = '/recording';
  render(<Capture />);
  expect(screen.getByTestId('rail').getAttribute('data-active')).toBe('addDream');
});

it('measures the whole window for what a screen draws over its rail', () => {
  render(<Capture />);
  expect(page().width).toBe(1114);
  expect(screen.getByTestId('overlay').textContent).toBe('1210');
});

it('leaves the navigation to the column of the open iPhone Duo', () => {
  mockWindow = { width: 951, height: 669, scale: 3, fontScale: 1 };
  const setBar = jest.fn();
  render(
    <SideGuttersProvider left={0} right={84}>
      <SideColumnTabBarProvider value={{ column: { side: 'right', width: 84 }, setBar }}><Tabs /></SideColumnTabBarProvider>
    </SideGuttersProvider>,
  );

  expect(page()).toEqual({ width: 867, railWidth: 0, ownBar: false });
  expect(screen.queryByTestId('rail')).toBeNull();
  expect(setBar).toHaveBeenCalledTimes(1);
});
