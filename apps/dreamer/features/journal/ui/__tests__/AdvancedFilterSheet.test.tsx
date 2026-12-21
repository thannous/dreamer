/** @jest-environment jsdom */
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, jest } from '@jest/globals';

import { TID } from '@/shared/platform/testIDs';

jest.mock('react-native', () => {
  const React = require('react');
  return {
    Platform: { OS: 'web', select: (options: Record<string, unknown>) => options.web ?? options.default },
    Pressable: ({ children, onPress, testID, 'aria-pressed': pressed }: any) =>
      React.createElement('button', { type: 'button', onClick: onPress, 'data-testid': testID, 'aria-pressed': pressed }, children),
    ScrollView: ({ children }: { children?: React.ReactNode }) => React.createElement('div', null, children),
    StyleSheet: { create: (styles: Record<string, unknown>) => styles, flatten: (style: unknown) => style },
    Text: ({ children }: { children?: React.ReactNode }) => React.createElement('span', null, children),
    View: ({ children, testID }: { children?: React.ReactNode; testID?: string }) =>
      React.createElement('div', { 'data-testid': testID }, children),
  };
});
jest.mock('@/shared/ui/BottomSheet', () => {
  const React = require('react');
  return {
    BottomSheet: ({ children, visible }: { children?: React.ReactNode; visible: boolean }) =>
      visible ? React.createElement('div', null, children) : null,
  };
});
jest.mock('@/apps/dreamer/features/journal/ui/DateRangePicker', () => {
  const React = require('react');
  return {
    DateRangePicker: ({ onRangeChange }: any) => React.createElement(
      'button',
      { type: 'button', onClick: () => onRangeChange(new Date(2026, 11, 6), new Date(2026, 11, 12)) },
      'last7',
    ),
  };
});
jest.mock('@/shared/ui/icon-symbol', () => {
  const React = require('react');
  return { IconSymbol: ({ name }: { name: string }) => React.createElement('span', { 'data-icon': name }) };
});
jest.mock('@/shared/design/ThemeContext', () => {
  const { LightTheme } = require('@/shared/design/journalTheme');
  return { useTheme: () => ({ colors: LightTheme, mode: 'light' }) };
});
jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const { AdvancedFilterSheet } = require('../AdvancedFilterSheet');

const baseProps = {
  visible: true,
  onClose: jest.fn(),
  onApply: jest.fn(),
  maxHeight: 600,
  availableThemes: [],
  availableDreamTypes: [],
  value: {
    selectedTheme: null, selectedDreamType: null, dateRange: { start: null, end: null },
    rememberedOnly: false, recurringOnly: false, analysisStatus: null,
  },
};

describe('AdvancedFilterSheet sort order', () => {
  afterEach(() => {
    cleanup();
    jest.clearAllMocks();
  });

  it('hides the sort section when no order is provided', () => {
    render(<AdvancedFilterSheet {...baseProps} />);
    expect(screen.queryByTestId(TID.Component.JournalSortOptions)).toBeNull();
  });

  it('stages the layout until Apply, retains it on Clear and drops it on dismissal', () => {
    const props = { ...baseProps, value: { ...baseProps.value, layout: 'cards', recurringOnly: true } };
    const { rerender } = render(<AdvancedFilterSheet {...props} />);
    const option = (layout: string) => screen.getByText(`settings.journal_layout.option.${layout}.label`);
    expect(option('cards').closest('button')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(option('compact'));
    fireEvent.click(screen.getByTestId(TID.Button.AdvancedFiltersClear));
    expect(option('compact').closest('button')?.getAttribute('aria-pressed')).toBe('true');
    expect(baseProps.onApply).not.toHaveBeenCalled();
    rerender(<AdvancedFilterSheet {...props} visible={false} />);
    rerender(<AdvancedFilterSheet {...props} />);
    expect(option('cards').closest('button')?.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(option('compact'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));
    expect(baseProps.onApply).toHaveBeenCalledWith({ ...props.value, layout: 'compact' });
  });

  it('offers newest/oldest and forwards the selection', () => {
    render(<AdvancedFilterSheet {...baseProps} value={{ ...baseProps.value, sortOrder: 'newest' }} />);

    expect(screen.getByTestId(TID.Component.JournalSortOptions)).toBeTruthy();
    fireEvent.click(screen.getByText('journal.filter_sheet.sort.oldest'));
    expect(baseProps.onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));
    expect(baseProps.onApply).toHaveBeenCalledWith({ ...baseProps.value, sortOrder: 'oldest' });
  });

  it('says which order and status are chosen', () => {
    render(<AdvancedFilterSheet {...baseProps} value={{ ...baseProps.value, analysisStatus: 'analyzed', sortOrder: 'oldest' }} />);
    const pressed = (label: string) => screen.getByText(label).closest('button')?.getAttribute('aria-pressed');

    expect(pressed('journal.filter_sheet.sort.oldest')).toBe('true');
    expect(pressed('journal.filter_sheet.sort.newest')).toBe('false');
    expect(screen.getByTestId(TID.Button.FilterStatusAnalyzed).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByTestId(TID.Button.FilterStatusAll).getAttribute('aria-pressed')).toBe('false');
  });

  it('keeps Recurring Dream out of the type section and still offers a dedicated recurrence toggle', () => {
    render(
      <AdvancedFilterSheet
        {...baseProps}
        availableDreamTypes={['Symbolic Dream', 'Recurring Dream']}
      />
    );

    expect(screen.getByText('journal.filter.recurring')).toBeTruthy();
    expect(screen.queryByText('Recurring Dream')).toBeNull();
    expect(screen.getByText('dream.type.symbolic')).toBeTruthy();
  });

  it('discards all edits on cancel or dismiss, including a pending reset', () => {
    const props = { ...baseProps, availableThemes: ['mystical'], value: { ...baseProps.value, recurringOnly: true } };
    const { rerender } = render(<AdvancedFilterSheet {...props} />);
    fireEvent.click(screen.getByTestId(TID.Button.AdvancedFiltersClear));
    fireEvent.click(screen.getByText('dream.theme.mystical'));
    fireEvent.click(screen.getByText('last7'));
    fireEvent.click(screen.getByTestId('btn.advancedFilters.cancel'));
    expect(baseProps.onClose).toHaveBeenCalledTimes(1);
    expect(baseProps.onApply).not.toHaveBeenCalled();
    rerender(<AdvancedFilterSheet {...props} visible={false} />);
    rerender(<AdvancedFilterSheet {...props} />);
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));
    expect(baseProps.onApply).toHaveBeenCalledWith(props.value);
  });

  it('applies all criteria together and resets only on confirmation', () => {
    const props = {
      ...baseProps, availableThemes: ['mystical'], availableDreamTypes: ['Symbolic Dream', 'Recurring Dream'],
      value: { ...baseProps.value, sortOrder: 'newest' },
    };
    const { rerender } = render(<AdvancedFilterSheet {...props} />);
    fireEvent.click(screen.getByText('dream.theme.mystical'));
    fireEvent.click(screen.getByText('dream.type.symbolic'));
    fireEvent.click(screen.getByText('journal.filter.remembered'));
    fireEvent.click(screen.getByText('journal.filter.recurring'));
    fireEvent.click(screen.getByTestId(TID.Button.FilterStatusUnanalyzed));
    fireEvent.click(screen.getByText('journal.filter_sheet.sort.oldest'));
    fireEvent.click(screen.getByText('last7'));
    expect(baseProps.onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));
    const selected = {
      selectedTheme: 'mystical', selectedDreamType: 'Symbolic Dream', rememberedOnly: true, recurringOnly: true,
      analysisStatus: 'unanalyzed', sortOrder: 'oldest',
      dateRange: { start: new Date(2026, 11, 6), end: new Date(2026, 11, 12) },
    };
    expect(baseProps.onApply).toHaveBeenCalledWith(selected);
    rerender(<AdvancedFilterSheet {...props} visible={false} value={selected} />);
    rerender(<AdvancedFilterSheet {...props} value={selected} />);
    fireEvent.click(screen.getByTestId(TID.Button.AdvancedFiltersClear));
    expect(baseProps.onApply).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('btn.advancedFilters.apply'));
    expect(baseProps.onApply).toHaveBeenLastCalledWith(props.value);
  });
});
