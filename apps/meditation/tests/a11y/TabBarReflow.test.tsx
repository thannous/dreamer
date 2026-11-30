import { render, screen } from '@testing-library/react-native-legacy';
import React from 'react';

import {
  DrawerButton,
  reflowTabLabel,
  TabLabel,
  tabLabelMaxWidth,
} from '@/app/(drawer)/(tabs)/_layout';
import { StyleSheet } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  accessibleMiniPlayerHeight,
  accessibleTabBarHeight,
  DrawerButtonClearance,
} from '@/hooks/useTabBarInset';

jest.mock('expo-router', () => ({
  Tabs: Object.assign(({ children }: React.PropsWithChildren) => children, {
    Screen: () => null,
  }),
  useNavigation: () => ({ openDrawer: jest.fn() }),
  usePathname: () => '/',
}));

jest.mock('@/components/player/MiniPlayer', () => ({
  MiniPlayer: () => null,
}));

jest.mock('@/context/PlayerContext', () => ({
  usePlayer: () => ({ session: null }),
}));

jest.mock('@/hooks/useChromeTheme', () => ({
  useChromeTheme: () => ({ mode: 'dark', colors: jest.requireActual('@/constants/theme').NightTheme }),
}));

jest.mock('@/context/LanguageContext', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe('accessible tab bar reflow', () => {
  const compact200Width = tabLabelMaxWidth(320, 4, true);

  it.each([
    [1, 52],
    [1.3, 66],
    [1.6, 79],
    [2, 96],
  ])('grows the compact bar at font scale %s', (fontScale, expectedHeight) => {
    expect(accessibleTabBarHeight(52, fontScale)).toBe(expectedHeight);
  });

  it('reflows the longest French label without cancelling the requested font scale', () => {
    render(
      <TabLabel compact fontScale={2} color="#fff" maxWidth={72} testID="tab.search.label">
        Rechercher
      </TabLabel>
    );

    const label = screen.getByTestId('tab.search.label', { includeHiddenElements: true });
    expect(label.props.allowFontScaling).toBe(true);
    expect(label.props.numberOfLines).toBe(2);
    expect(label.props.adjustsFontSizeToFit).toBeUndefined();
    expect(label.props.minimumFontScale).toBeUndefined();
    expect(label.props.children).toBe('Reche\nrcher');
    expect(label.props.style).toEqual(expect.objectContaining({ lineHeight: 24, width: 72 }));
  });

  it('balances long unspaced labels over two visual lines when needed', () => {
    expect(reflowTabLabel('Rechercher', 1.3, 72)).toBe('Rechercher');
    expect(reflowTabLabel('Rechercher', 1.6, 72)).toBe('Reche\nrcher');
    expect(reflowTabLabel('Respirer', 2, 72)).toBe('Resp\nirer');
    expect(reflowTabLabel('Mon profil', 2, 48)).toBe('Mon\nprofil');
  });

  it('reflows Breathe on a 320dp / 200% compact bar instead of shrinking it', () => {
    expect(compact200Width).toBe(69);
    expect(reflowTabLabel('Breathe', 2, compact200Width)).toBe('Brea\nthe');
    expect(reflowTabLabel('Breathe', 2, 200)).toBe('Breathe');
    expect(reflowTabLabel('Home', 2, compact200Width)).toBe('Home');
  });

  it('keeps the TalkBack name on the tab while its hidden visual label reflows', () => {
    render(
      <TabLabel
        compact
        fontScale={2}
        color="#fff"
        maxWidth={compact200Width}
        testID="tab.breathe.label">
        Breathe
      </TabLabel>
    );

    const label = screen.getByTestId('tab.breathe.label', { includeHiddenElements: true });
    expect(label.props.children).toBe('Brea\nthe');
    expect(label.props.numberOfLines).toBe(2);
    expect(label.props.adjustsFontSizeToFit).toBeUndefined();
    expect(label.props.accessibilityElementsHidden).toBe(true);
    expect(label.props.importantForAccessibility).toBe('no');
    expect(label.props.style).toEqual(expect.objectContaining({ width: compact200Width }));
  });

  it.each([
    [1, 57],
    [1.3, 93],
    [1.6, 129],
    [2, 176],
  ])('reserves a four-line, two-control mini-player at font scale %s', (fontScale, expectedHeight) => {
    expect(accessibleMiniPlayerHeight(57, fontScale)).toBe(expectedHeight);
  });

  it('reserves at least the drawer button width beside the tab titles', () => {
    render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 320, height: 640 },
          insets: { top: 0, right: 0, bottom: 0, left: 0 },
        }}>
        <DrawerButton />
      </SafeAreaProvider>
    );

    const button = StyleSheet.flatten(screen.getByTestId('btn.drawer.open').props.style);
    expect(button.width).toBeGreaterThanOrEqual(48);
    expect(DrawerButtonClearance).toBeGreaterThanOrEqual(button.width);
  });
});
