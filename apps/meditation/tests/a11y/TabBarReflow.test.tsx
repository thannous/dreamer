import { render, screen } from '@testing-library/react-native-legacy';
import React from 'react';

import {
  DrawerButton,
  needsTabGrid,
  TabLabel,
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
  it.each([
    [1, 52, false],
    [1.24, 52, false],
    [1.3, 100, true],
    [1.6, 100, true],
    [2, 100, true],
  ] as const)('reserves both rows at font scale %s', (fontScale, expectedHeight, grid) => {
    expect(needsTabGrid(fontScale)).toBe(grid);
    expect(accessibleTabBarHeight(52, fontScale)).toBe(expectedHeight);
  });

  it.each(['Accueil', 'Respirer', 'Chercher', 'Profil', 'Respirare'])(
    'keeps %s whole, with the accessible name on the parent tab',
    (name) => {
      render(<TabLabel compact color="#fff" testID="tab.label">{name}</TabLabel>);
      const label = screen.getByTestId('tab.label', { includeHiddenElements: true });
      expect(label.props.children).toBe(name);
      expect(label.props.allowFontScaling).toBe(true);
      expect(label.props.adjustsFontSizeToFit).toBeUndefined();
      expect(label.props.numberOfLines).toBeUndefined();
      expect(label.props.accessibilityElementsHidden).toBe(true);
      expect(label.props.importantForAccessibility).toBe('no');
    }
  );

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
