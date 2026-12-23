import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native-legacy';

import { DailyReturnCard } from '@/components/profile/DailyReturnCard';
import { SESSION_BY_ID } from '@/content/sessions';

const mockPress = jest.fn();

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren<{ theme: string }>) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

describe('daily return personalization', () => {
  beforeEach(() => {
    mockPress.mockClear();
  });

  it('offers a recent familiar session before any scoreboard copy', () => {
    render(
      <DailyReturnCard
        offer={{ kind: 'recent', session: SESSION_BY_ID['sleep-descent'] }}
        locked={false}
        appearance="dark"
        onPress={mockPress}
      />
    );

    expect(screen.getByTestId('profile.return.title')).toHaveTextContent('Bringing the breath down');
    expect(screen.getByTestId('profile.return.subtitle')).toHaveTextContent(
      /^10 min$/
    );
    expect(screen.getByTestId('profile.return.cta')).toHaveTextContent('View session');
    expect(screen.queryByText('Not yet today')).toBeNull();
    expect(screen.queryByText('Best run')).toBeNull();
    expect(screen.queryByText(/missed/i)).toBeNull();

    fireEvent.press(screen.getByTestId('profile.return.cta'));
    expect(mockPress).toHaveBeenCalledTimes(1);
  });

  it('names a saved session once and offers playback right from its artwork', () => {
    render(
      <DailyReturnCard
        offer={{ kind: 'saved', session: SESSION_BY_ID['sleep-descent'] }}
        locked={false}
        appearance="light"
        onPress={mockPress}
      />
    );

    expect(screen.getAllByText('Bringing the breath down')).toHaveLength(1);
    expect(screen.getByTestId('profile.return.artwork', { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId('profile.return.cta')).toHaveTextContent('Listen');
    fireEvent.press(screen.getByTestId('profile.return.cta'));
    expect(mockPress).toHaveBeenCalledTimes(1);
  });

  it('keeps a locked saved session as a bookmark, not as acquired access', () => {
    render(
      <DailyReturnCard
        offer={{ kind: 'saved', session: SESSION_BY_ID['sleep-body-scan'] }}
        locked
        appearance="dark"
        onPress={mockPress}
      />
    );

    expect(screen.getByTestId('profile.return.subtitle')).toHaveTextContent(
      /^20 min$/
    );
    expect(screen.getByTestId('profile.return.locked')).toHaveTextContent(
      'Saved, but Plus is still required'
    );
    expect(screen.getByTestId('profile.return.cta')).toHaveTextContent('View session');
    expect(screen.queryByText(/^Begin$/)).toBeNull();
    expect(screen.queryByText('Commencer')).toBeNull();
  });
});
