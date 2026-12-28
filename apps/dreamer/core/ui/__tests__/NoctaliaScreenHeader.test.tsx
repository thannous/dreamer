/* @jest-environment jsdom */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';
import React from 'react';

import { NoctaliaScreenHeader } from '@/apps/dreamer/core/ui/NoctaliaScreenHeader';
import { GuestSignInContext } from '@/apps/dreamer/core/navigation/GuestSignInContext';

// Decorative artwork; expo-image needs a native view the test runtime does not provide.
jest.mock('@/apps/dreamer/core/ui/NightSkyBand', () => ({ NightSkyBand: () => null }));
jest.mock('@/shared/ui/DreamerBackground', () => ({
  DreamerArtworkWindow: () => null,
  DreamerBackground: () => null,
}));


let mockWidth = 375;
let mockFontScale = 1;

jest.mock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, unknown>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      numberOfLines,
      style,
      ...rest
    } = props;
    return {
      ...rest,
      ...(testID ? { 'data-testid': testID } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
      ...(typeof numberOfLines === 'number' ? { 'data-number-of-lines': String(numberOfLines) } : {}),
      ...(style ? {
        'data-flex-shrink': JSON.stringify(
          typeof style === 'function' ? style({ pressed: false }) : style
        ),
      } : {}),
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = ({
      children,
      ...props
    }: {
      children?: React.ReactNode;
      [key: string]: unknown;
    }) => React.createElement(tag, toDomProps(props), children);
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    Platform: {
      OS: 'web',
      select: (options: Record<string, unknown>) => options.web ?? options.default,
    },
    Pressable: createElement('button'),
    ScrollView: createElement('div'),
    StyleSheet: {
      create: <T extends Record<string, unknown>>(styles: T) => styles,
    },
    Text: createElement('span'),
    View: createElement('div'),
    useWindowDimensions: () => ({ width: mockWidth, height: 812, scale: 1, fontScale: mockFontScale }),
  };
});

// The header's scroll fade is visual only; render it as a plain view here.
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: jest.requireMock('react-native').View } }));
jest.mock('@/shared/ui/headerStretch', () => ({ useHeaderFadeStyle: () => ({}) }));

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: () => null,
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {},
    mode: 'light',
  }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/shared/design/noctaliaDesign', () => ({
  getNoctaliaDesignTokens: () => ({
    accent: { text: '#4a2f1b' },
    action: {
      primary: '#d4a574',
      primaryBorder: '#ead4b4',
      primaryText: '#4a2f1b',
    },
    surface: {
      border: '#ddd',
      soft: '#fff8ef',
    },
    text: {
      primary: '#21180f',
      secondary: '#6b6880',
    },
    screen: {
      background: '#f0e4d4',
    },
  }),
}));

afterEach(() => {
  cleanup();
  mockWidth = 375;
  mockFontScale = 1;
});

const nativeStyle = (element: Element | null) => {
  const styles = JSON.parse(element?.getAttribute('data-flex-shrink') ?? '{}');
  return Array.isArray(styles) ? Object.assign({}, ...styles.filter(Boolean)) : styles;
};

describe('NoctaliaScreenHeader responsive actions', () => {
  it('lines the title and actions up with the page column on a wide window', () => {
    mockWidth = 1210;
    const { container } = render(<NoctaliaScreenHeader titleKey="settings.title" contentMaxWidth={760}
      actions={[{ icon: 'chevron.left', accessibilityLabel: 'back', onPress: jest.fn() }]} />);
    const row = screen.getByLabelText('back').parentElement?.parentElement ?? null;
    expect(nativeStyle(row)).toMatchObject({ width: '100%', maxWidth: 760, alignSelf: 'center' });
    // The header itself, with its painting, still spans the window.
    expect(nativeStyle(container.firstElementChild).maxWidth).toBeUndefined();
  });

  it('offers guest sign-in on tabs, hiding it during capture and on secondary screens', () => {
    const signIn = jest.fn();
    const header = (variant: 'tab' | 'standard', showSignIn?: boolean) => (
      <GuestSignInContext.Provider value={signIn}>
        <NoctaliaScreenHeader titleKey="nav.capture_dream" variant={variant} showSignIn={showSignIn} />
      </GuestSignInContext.Provider>
    );
    const view = render(header('tab'));
    fireEvent.click(screen.getByRole('link', { name: 'settings.account.button.sign_in' }));
    expect(signIn).toHaveBeenCalledTimes(1);
    view.rerender(header('tab', false));
    expect(screen.queryByRole('link')).toBeNull();
    view.rerender(header('standard'));
    expect(screen.queryByRole('link')).toBeNull();
    view.rerender(header('standard', true));
    expect(screen.getByRole('link')).toBeTruthy();
  });

  it.each([
    [320, 1, 3, false],
    [375, 1, 3, false],
    [375, 1, 2, false],
    [390, 1, 3, false],
    [430, 1, 3, false],
    [480, 1, 3, false],
    [1024, 1, 3, false],
    [320, 1.3, 1, false],
    [390, 1.3, 3, false],
    [430, 2, 3, false],
    [1024, 2, 3, false],
    [390, 2, 0, false],
    [320, 2, 3, true],
    [390, 2, 3, true],
  ])('keeps named 44dp actions at width %i and font scale %s with %i actions', (width: number, fontScale: number, actionCount: number, stacked: boolean) => {
    mockWidth = width;
    mockFontScale = fontScale;
    const actions = Array.from({ length: actionCount }, (_, index) => ({
      icon: 'sparkles' as const,
      accessibilityLabel: `Action ${index + 1}`,
      onPress: jest.fn(),
    }));
    render(<NoctaliaScreenHeader titleKey="nav.home" actions={actions} />);

    // On desktop web the sidebar carries the wordmark, so the header omits it.
    const brand = screen.queryByText('Noctalia');
    expect(brand === null).toBe(width >= 1024);
    const subtitle = screen.getByText('nav.home');
    const titleBlock = subtitle.parentElement;
    const titleRow = titleBlock?.parentElement ?? null;
    expect(nativeStyle(titleRow).paddingHorizontal).toBe(width < 480 ? 16 : 24);
    [brand, subtitle].filter((text): text is HTMLElement => text !== null).forEach((text) => {
      expect(text.getAttribute('data-number-of-lines')).toBe(stacked || fontScale >= 1.3 ? null : '1');
    });
    actions.forEach((action) => {
      const button = screen.getByRole('button', { name: action.accessibilityLabel });
      expect(nativeStyle(button).width).toBe(44);
      expect(nativeStyle(button).height).toBe(44);
      expect(nativeStyle(button.parentElement).gap).toBe(width < 480 ? 8 : 16);
      fireEvent.click(button);
      expect(action.onPress).toHaveBeenCalledTimes(1);
    });
  });
});

describe('NoctaliaScreenHeader chips', () => {
  it('keeps atlas filter labels intact instead of ellipsizing them', () => {
    render(
      <NoctaliaScreenHeader
        titleKey="nav.journal"
        chips={[
          {
            id: 'to-explore',
            label: 'To explore',
            icon: 'sparkles',
            active: false,
            onPress: jest.fn(),
          },
          {
            id: 'nightmares',
            label: 'Nightmares',
            icon: 'moon.stars.fill',
            active: false,
            onPress: jest.fn(),
          },
        ]}
      />
    );

    const toExplore = screen.getByText('To explore');
    const nightmares = screen.getByText('Nightmares');

    expect(toExplore.getAttribute('data-number-of-lines')).toBeNull();
    expect(nightmares.getAttribute('data-number-of-lines')).toBeNull();
    expect(toExplore.getAttribute('data-flex-shrink')).toContain('"flexShrink":0');
  });

  it('keeps filter chips at least 44 dp tall', () => {
    render(
      <NoctaliaScreenHeader
        titleKey="nav.journal"
        chips={[
          {
            id: 'to-explore',
            label: 'To explore',
            icon: 'sparkles',
            active: false,
            onPress: jest.fn(),
          },
        ]}
      />
    );

    const chip = screen.getByRole('button', { name: 'To explore' });
    expect(chip.getAttribute('data-flex-shrink') ?? '').toContain('"minHeight":44');
  });
});


describe('NoctaliaScreenHeader inline search', () => {
  it('keeps the same input and focus across phone widths and large text', () => {
    mockWidth = 434;
    const actions = [{ icon: 'gear' as const, onPress: jest.fn(), accessibilityLabel: 'Settings' }];
    const ui = <NoctaliaScreenHeader titleKey="nav.journal" actions={actions} inlineSlot={<input aria-label="Search dreams" />} />;
    const view = render(ui);
    const input = screen.getByRole('textbox', { name: 'Search dreams' });
    const titleRow = screen.getByText('Noctalia').parentElement?.parentElement;
    expect(input.parentElement?.parentElement).toBe(titleRow);
    input.focus();
    fireEvent.change(input, { target: { value: 'garden' } });
    mockWidth = 320;
    mockFontScale = 2;
    view.rerender(<NoctaliaScreenHeader titleKey="nav.journal" actions={[...actions]} inlineSlot={<input aria-label="Search dreams" />} />);
    expect(screen.getByRole('textbox', { name: 'Search dreams' })).toBe(input);
    expect(document.activeElement).toBe(input);
    expect((input as HTMLInputElement).value).toBe('garden');
    expect(screen.getByRole('button', { name: 'Settings' })).toBeTruthy();
  });
});
