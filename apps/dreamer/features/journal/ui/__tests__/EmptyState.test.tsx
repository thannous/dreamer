/* @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';

jest.mock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, unknown>) => {
    const {
      testID,
      onPress,
      accessibilityRole,
      accessibilityLabel,
      style,
      ...rest
    } = props;
    return {
      ...rest,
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
    StyleSheet: {
      create: <T extends Record<string, unknown>>(styles: T) => styles,
      hairlineWidth: 1,
    },
    Text: createElement('span'),
    View: createElement('div'),
  };
});

jest.mock('react-native-reanimated', () => {
  const entering: Record<string, unknown> = {};
  ['delay', 'duration', 'springify', 'withInitialValues', 'easing'].forEach((key) => {
    entering[key] = () => entering;
  });

  return {
    __esModule: true,
    default: {
      View: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
      createAnimatedComponent: (Component: unknown) => Component,
    },
    // `Reveal` and `PressableScale` (via `shared/ui/motion`) read these at module scope.
    createAnimatedComponent: (Component: unknown) => Component,
    cubicBezier: (...points: number[]) => `cubic-bezier(${points.join(', ')})`,
    Easing: { bezier: () => (value: unknown) => value },
    useReducedMotion: () => false,
    FadeIn: entering,
    FadeInDown: entering,
  };
});

jest.mock('react-native-svg', () => {
  const React = require('react');
  const Svg = ({ children }: { children?: React.ReactNode }) => <svg>{children}</svg>;
  return {
    __esModule: true,
    default: Svg,
    Circle: () => <circle />,
    Path: () => <path />,
  };
});

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    colors: {
      accent: '#6f62b5',
      accentText: '#6f62b5',
      textOnAccentSurface: '#fff',
      textPrimary: '#121022',
      textSecondary: '#57516f',
      textTertiary: '#8f88a6',
    },
  }),
}));

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

describe('EmptyState', () => {
  afterEach(() => {
    cleanup();
  });

  it('offers fresh and remembered dreams separately for a truly empty journal', () => {
    const onStartDream = jest.fn();
    const onStartRememberedDream = jest.fn();
    const { EmptyState } = require('../EmptyState');

    render(
      <EmptyState
        hasActiveFilter={false}
        onStartDream={onStartDream}
        onStartRememberedDream={onStartRememberedDream}
      />
    );

    expect(screen.getByText('journal.empty.default')).toBeTruthy();
    // The button says it: no hint repeats it above (2026-10-29).
    expect(screen.queryByText('journal.empty.remembered_hint')).toBeNull();

    fireEvent.click(screen.getByTestId(TID.Button.EmptyStartDream));
    expect(onStartDream).toHaveBeenCalledTimes(1);
    expect(onStartRememberedDream).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId(TID.Button.EmptyStartRememberedDream));

    expect(onStartRememberedDream).toHaveBeenCalledTimes(1);
  });

  it('does not show the remembered dream CTA when filters are hiding dreams', () => {
    const onClearFilters = jest.fn();
    const onStartRememberedDream = jest.fn();
    const { EmptyState } = require('../EmptyState');

    render(
      <EmptyState
        hasActiveFilter
        onStartDream={jest.fn()}
        onClearFilters={onClearFilters}
        onStartRememberedDream={onStartRememberedDream}
      />
    );

    expect(screen.getByText('journal.empty.filtered')).toBeTruthy();
    expect(screen.queryByTestId(TID.Button.EmptyStartDream)).toBeNull();
    expect(screen.queryByTestId(TID.Button.EmptyStartRememberedDream)).toBeNull();

    fireEvent.click(screen.getByTestId(TID.Button.EmptyClearFilters));

    expect(onClearFilters).toHaveBeenCalledTimes(1);
    expect(onStartRememberedDream).not.toHaveBeenCalled();
  });
});
