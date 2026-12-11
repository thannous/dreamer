/* @jest-environment jsdom */

import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

jest.mock('react-native', () => ({
  ...jest.requireActual('@/tests/react-native-stub'),
}));
// The stars' module reaches the sky's backdrop image, a native view under Jest.
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-icon={name} />,
}));
jest.mock('@/shared/ui/motion', () => ({
  PressableScale: ({ children, onPress, testID, accessibilityLabel }: any) => (
    <button type="button" data-testid={testID} aria-label={accessibilityLabel} onClick={onPress}>{children}</button>
  ),
}));

const { AtlasEntryRow } = require('@/apps/dreamer/features/atlas/AtlasEntryRow');

const t = (key: string, params?: Record<string, string | number>) =>
  params ? `${key}|${Object.values(params).join(',')}` : key;

describe('AtlasEntryRow', () => {
  afterEach(cleanup);

  // Tendances tells how many constellations the journal holds and opens the atlas.
  it('counts the discovered constellations and opens the atlas', () => {
    const onOpen = jest.fn();
    render(<AtlasEntryRow count={3} t={t} formatNumber={String} chevron="#000" onOpen={onOpen} />);

    expect(screen.getByTestId('trends.atlas.subtitle').textContent).toBe('trends.atlas.count|3');
    expect(screen.getByTestId('trends.atlas.open').getAttribute('aria-label')).toBe('trends.atlas.title. trends.atlas.count|3');
    fireEvent.click(screen.getByTestId('trends.atlas.open'));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  // One constellation reads in the singular; none yet promises what the atlas will hold.
  it('reads one constellation in the singular and none as a promise', () => {
    const { rerender } = render(<AtlasEntryRow count={1} t={t} formatNumber={String} chevron="#000" onOpen={jest.fn()} />);
    expect(screen.getByTestId('trends.atlas.subtitle').textContent).toBe('trends.atlas.count_one|1');
    rerender(<AtlasEntryRow count={0} t={t} formatNumber={String} chevron="#000" onOpen={jest.fn()} />);
    expect(screen.getByTestId('trends.atlas.subtitle').textContent).toBe('trends.atlas.empty');
  });
});
