import React from 'react';
import { fireEvent, render } from '@testing-library/react-native-legacy';
import { JournalCompletenessNotice } from '../JournalCompletenessNotice';

jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/motion', () => ({ PressableScale: require('react-native').Pressable }));

it('offers a retry for incomplete content and describes trends scope', () => {
  const onRetry = jest.fn();
  const { getByText, getByRole } = render(<JournalCompletenessNotice status="incomplete" trends onRetry={onRetry} />);
  expect(getByText('journal.completeness.trends')).toBeTruthy();
  fireEvent.press(getByRole('button'));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
it('shows loading without a retry', () => {
  const { getByText, queryByRole } = render(<JournalCompletenessNotice status="loading" onRetry={jest.fn()} />);
  expect(getByText('journal.completeness.loading')).toBeTruthy();
  expect(queryByRole('button')).toBeNull();
});
it('renders nothing once the journal is exhaustive', () => {
  const { toJSON, rerender } = render(<JournalCompletenessNotice status="loading" onRetry={jest.fn()} />);
  rerender(<JournalCompletenessNotice status="complete" onRetry={jest.fn()} />);
  expect(toJSON()).toBeNull();
});
