import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';

import { JournalPersistenceNotice } from '../JournalPersistenceNotice';

jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock('@/shared/ui/motion', () => {
  const React = require('react');
  const { Pressable } = require('react-native');
  return {
    PressableScale: ({ children, ...props }: any) => (
      <Pressable {...props}>{children}</Pressable>
    ),
  };
});

describe('JournalPersistenceNotice', () => {
  it('shows a recoverable read incident instead of an empty-journal message', async () => {
    const onRetry = jest.fn();
    await render(
      <JournalPersistenceNotice
        state={{ status: 'error', operation: 'read', target: 'device' }}
        onRetry={onRetry}
      />
    );

    expect(screen.getByText('journal.persistence.read_device')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('describes remote cache durability separately from cloud synchronization', async () => {
    await render(
      <JournalPersistenceNotice
        state={{ status: 'error', operation: 'write', target: 'remote-cache' }}
        onRetry={jest.fn()}
      />
    );

    expect(screen.getByText('journal.persistence.write_cache')).toBeTruthy();
  });

  it('retries a cloud refresh without retrying an unrelated disk write', async () => {
    const onRetry = jest.fn();
    const onRefresh = jest.fn();
    await render(<JournalPersistenceNotice state={{ status: 'ready', target: 'remote-cache' }}
      refreshState={{ status: 'error' }} onRetry={onRetry} onRefresh={onRefresh} />);
    expect(screen.getByText('journal.persistence.refresh_message')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });

  it('prioritizes disk failures when cloud refresh also failed', async () => {
    const onRetry = jest.fn();
    const onRefresh = jest.fn();
    await render(<JournalPersistenceNotice state={{ status: 'error', operation: 'write', target: 'remote-cache' }}
      refreshState={{ status: 'error' }} onRetry={onRetry} onRefresh={onRefresh} />);
    expect(screen.getByText('journal.persistence.write_cache')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button'));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('stays hidden when storage is ready', async () => {
    const { toJSON } = await render(
      <JournalPersistenceNotice
        state={{ status: 'ready', target: 'device' }}
        onRetry={jest.fn()}
      />
    );
    expect(toJSON()).toBeNull();
  });
});
