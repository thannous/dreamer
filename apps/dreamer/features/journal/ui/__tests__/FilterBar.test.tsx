/** @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';

const mockFilterRender = jest.fn();

jest.mock('react-native', () => {
  const React = require('react');
  const toDomProps = (props: Record<string, unknown>) => {
    const { testID, onPress, accessibilityRole, accessibilityLabel, accessibilityState, className, children, ...rest } = props;
    if (testID) mockFilterRender(testID);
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
    const MockNativeElement = ({ children, ...props }: { children?: React.ReactNode; [key: string]: unknown }) =>
      React.createElement(tag, toDomProps(props), children);
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    useWindowDimensions: () => ({ width: 390, height: 844, scale: 1, fontScale: 1 }),
    Platform: { OS: 'web', select: (options: Record<string, unknown>) => options.web ?? options.default },
    Pressable: createElement('button'),
    ScrollView: createElement('div'),
    StyleSheet: { create: <T extends Record<string, unknown>>(styles: T) => styles, hairlineWidth: 1 },
    Text: createElement('span'),
    View: createElement('div'),
  };
});

jest.mock('react-native-svg', () => {
  const React = require('react');
  return {
    __esModule: true,
    default: ({ children }: { children?: React.ReactNode }) => React.createElement('svg', null, children),
    Path: () => React.createElement('path'),
  };
});

jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon-${name}`} />,
}));

jest.mock('@/shared/design/ThemeContext', () => {
  const { LightTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ colors: LightTheme, mode: 'light' }) };
});

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const { FilterBar } = require('../FilterBar');

describe('FilterBar', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it('updates the search chip without rendering unrelated controls again, and picks up a changed action', () => {
    const clear = jest.fn();
    const favorite = jest.fn();
    const replacement = jest.fn();
    const bar = (label: string, onPress = favorite) => (
      <FilterBar items={[
        { id: 'favorites', active: false, onPress, label: 'Favorites', testID: TID.Button.FilterFavorites },
        { id: 'search', active: true, onPress: clear, label, testID: TID.Button.FilterSearch },
      ]} onClear={clear} />
    );
    const { rerender } = render(bar('f'));
    mockFilterRender.mockClear();
    for (const word of ['fo', 'for', 'fore', 'fores', 'forest']) rerender(bar(word));
    expect(screen.getByTestId(TID.Button.FilterSearch).textContent).toContain('forest');
    expect(mockFilterRender).toHaveBeenCalledWith(TID.Button.FilterSearch);
    expect(mockFilterRender).not.toHaveBeenCalledWith(TID.Button.FilterFavorites);
    rerender(bar('forest', replacement));
    fireEvent.click(screen.getByTestId(TID.Button.FilterFavorites));
    expect(replacement).toHaveBeenCalledTimes(1);
    expect(favorite).not.toHaveBeenCalled();
  });

  it('scrolls back to All when another control clears the filters, without resetting on re-render', () => {
    const onClear = jest.fn();
    const bar = (all: boolean) => <FilterBar items={[
      { id: 'all', active: all, onPress: onClear, label: 'All' },
      { id: 'favorites', active: !all, onPress: jest.fn(), label: 'Favorites' },
    ]} onClear={onClear} />;
    const { rerender } = render(bar(false));
    const scrollTo = jest.fn<HTMLElement['scrollTo']>();
    screen.getByTestId('journal-filter-scroll').scrollTo = scrollTo;
    rerender(bar(true));
    rerender(bar(true));
    expect(scrollTo).toHaveBeenCalledTimes(1);
    expect(scrollTo).toHaveBeenCalledWith({ x: 0, animated: false });
  });

  it('does not show Clear when only the All chip is active', () => {
    const onClear = jest.fn();
    render(
      <FilterBar
        items={[
          { id: 'all', active: true, onPress: jest.fn(), label: 'All', testID: TID.Button.FilterAll },
          { id: 'favorites', active: false, onPress: jest.fn(), label: 'Favorites', testID: TID.Button.FilterFavorites },
          { id: 'to_deepen', active: false, onPress: jest.fn(), label: 'To deepen', testID: TID.Button.FilterToDeepen },
        ]}
        onClear={onClear}
        clearTestID={TID.Button.ClearFilters}
      />
    );

    expect(screen.queryByTestId(TID.Button.ClearFilters)).toBeNull();
  });

  it('keeps active advanced filters visible next to the three quick access chips', () => {
    const onClear = jest.fn();
    render(
      <FilterBar
        items={[
          { id: 'all', active: false, onPress: jest.fn(), label: 'All', testID: TID.Button.FilterAll },
          { id: 'favorites', active: true, onPress: jest.fn(), label: 'Favorites', testID: TID.Button.FilterFavorites },
          { id: 'to_deepen', active: false, onPress: jest.fn(), label: 'To deepen', testID: TID.Button.FilterToDeepen },
          { id: 'theme', active: true, onPress: jest.fn(), label: 'dream.theme.mystical', testID: TID.Button.FilterTheme },
          { id: 'remembered', active: true, onPress: jest.fn(), label: 'Remembered', testID: TID.Button.FilterRemembered },
        ]}
        onClear={onClear}
        clearTestID={TID.Button.ClearFilters}
      />
    );

    expect(screen.getByTestId(TID.Button.FilterAll)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.FilterAll).getAttribute('aria-pressed')).toBe('false');
    expect(screen.getByTestId(TID.Button.FilterFavorites).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId(TID.Button.FilterTheme).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId(TID.Button.FilterToDeepen)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.FilterTheme)).toBeTruthy();
    expect(screen.getByTestId(TID.Button.FilterRemembered)).toBeTruthy();
    fireEvent.click(screen.getByTestId(TID.Button.ClearFilters));
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('shows theme and type as separate chips without duplicating the type on the theme chip', () => {
    render(
      <FilterBar
        items={[
          { id: 'all', active: false, onPress: jest.fn(), label: 'All', testID: TID.Button.FilterAll },
          { id: 'favorites', active: false, onPress: jest.fn(), label: 'Favorites', testID: TID.Button.FilterFavorites },
          { id: 'to_deepen', active: false, onPress: jest.fn(), label: 'To deepen', testID: TID.Button.FilterToDeepen },
          { id: 'theme', active: true, onPress: jest.fn(), label: 'dream.theme.mystical', testID: TID.Button.FilterTheme },
          { id: 'type', active: true, onPress: jest.fn(), label: 'dream.type.symbolic' },
        ]}
        onClear={jest.fn()}
        clearTestID={TID.Button.ClearFilters}
      />
    );

    const themeChip = screen.getByTestId(TID.Button.FilterTheme);
    expect(themeChip.textContent).toBe('dream.theme.mystical');
    expect(themeChip.textContent).not.toContain('dream.type.symbolic');
    expect(themeChip.textContent).not.toContain('Symbolic Dream');
    expect(screen.getByText('dream.type.symbolic')).toBeTruthy();
  });

  it('shows search and non-default sort as clearable chips', () => {
    const onClear = jest.fn();
    const onSearchPress = jest.fn();
    const onSortPress = jest.fn();
    render(
      <FilterBar
        items={[
          { id: 'all', active: false, onPress: jest.fn(), label: 'All', testID: TID.Button.FilterAll },
          { id: 'favorites', active: false, onPress: jest.fn(), label: 'Favorites', testID: TID.Button.FilterFavorites },
          { id: 'to_deepen', active: false, onPress: jest.fn(), label: 'To deepen', testID: TID.Button.FilterToDeepen },
          { id: 'search', active: true, onPress: onSearchPress, label: 'Search query', testID: TID.Button.FilterSearch },
          { id: 'sort', active: true, onPress: onSortPress, label: 'Oldest first' },
        ]}
        onClear={onClear}
        clearTestID={TID.Button.ClearFilters}
      />
    );

    expect(screen.getByTestId(TID.Button.FilterSearch).textContent).toContain('Search query');
    expect(screen.getByText('Oldest first')).toBeTruthy();
    fireEvent.click(screen.getByTestId(TID.Button.FilterSearch));
    fireEvent.click(screen.getByText('Oldest first'));
    fireEvent.click(screen.getByTestId(TID.Button.ClearFilters));
    expect(onSearchPress).toHaveBeenCalledTimes(1);
    expect(onSortPress).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('keeps recurrence visible next to a selected type without collapsing them', () => {
    render(
      <FilterBar
        items={[
          { id: 'all', active: false, onPress: jest.fn(), label: 'All', testID: TID.Button.FilterAll },
          { id: 'favorites', active: false, onPress: jest.fn(), label: 'Favorites', testID: TID.Button.FilterFavorites },
          { id: 'to_deepen', active: false, onPress: jest.fn(), label: 'To deepen', testID: TID.Button.FilterToDeepen },
          { id: 'type', active: true, onPress: jest.fn(), label: 'dream.type.symbolic' },
          { id: 'recurring', active: true, onPress: jest.fn(), label: 'journal.filter.recurring', testID: TID.Button.FilterRecurring },
        ]}
        onClear={jest.fn()}
        clearTestID={TID.Button.ClearFilters}
      />
    );

    expect(screen.getByText('dream.type.symbolic')).toBeTruthy();
    expect(screen.getByTestId(TID.Button.FilterRecurring).textContent).toContain('journal.filter.recurring');
    expect(screen.getByTestId(TID.Button.ClearFilters)).toBeTruthy();
  });
});
