import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { JournalCompletenessNotice } from '../JournalCompletenessNotice';

jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/motion', () => ({ PressableScale: require('react-native').Pressable }));

it('offers a retry for incomplete content and describes trends scope', async () => {
  const onRetry = jest.fn();
  const { getByText, getByRole } = await render(<JournalCompletenessNotice status="incomplete" trends onRetry={onRetry} />);
  expect(getByText('journal.completeness.trends')).toBeTruthy();
  await fireEvent.press(getByRole('button'));
  expect(onRetry).toHaveBeenCalledTimes(1);
});
it('shows loading without a retry and hides when exhaustive', async () => {
  const { getByText, queryByRole, queryByText, rerender } = await render(<JournalCompletenessNotice status="loading" onRetry={jest.fn()} />);
  expect(getByText('journal.completeness.loading')).toBeTruthy();
  expect(queryByRole('button')).toBeNull();
  await rerender(<JournalCompletenessNotice status="complete" onRetry={jest.fn()} />);
  expect(queryByText('journal.completeness.loading')).toBeNull();
});
