import { fireEvent, render } from '@testing-library/react-native-legacy';
import React from 'react';
import { ScrollView } from 'react-native';

import { Doors } from '@/components/page';

const mockDimensions = { width: 390, height: 844, scale: 3, fontScale: 1 };
let mockScreenReader = false;

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  default: () => mockDimensions,
  __esModule: true,
}));
jest.mock('@/hooks/useScreenReader', () => ({ useScreenReader: () => mockScreenReader }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), useIsFocused: () => true }));

const doors = [
  { key: 'a', title: 'Programs', detail: '7 days', artwork: 1, testID: 'door.a', onPress: jest.fn() },
  { key: 'b', title: 'Stories', artwork: 1, testID: 'door.b', onPress: jest.fn() },
];

describe('painted doors of the home', () => {
  beforeEach(() => {
    mockDimensions.fontScale = 1;
    mockScreenReader = false;
  });

  it('stands side by side at the usual text size', () => {
    const view = render(<Doors title="Discover" doors={doors} />);
    expect(view.UNSAFE_getAllByType(ScrollView).some((node) => node.props.horizontal)).toBe(true);
    expect(view.getByRole('header', { name: 'Discover' })).toBeTruthy();
  });

  it.each([
    ['a screen reader', () => { mockScreenReader = true; }],
    ['enlarged text', () => { mockDimensions.fontScale = 1.3; }],
  ])('becomes plain rows with %s, so nothing hides off screen', (_name, arrange) => {
    arrange();
    const view = render(<Doors title="Discover" doors={doors} />);
    expect(view.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0);
    expect(view.getByTestId('door.a').props.accessibilityLabel).toBe('Programs. 7 days');
    fireEvent.press(view.getByTestId('door.b'));
    expect(doors[1].onPress).toHaveBeenCalledTimes(1);
  });
});
