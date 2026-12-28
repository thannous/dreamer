import { afterEach, describe, expect, it, jest } from '@jest/globals';
import { cleanup, render } from '@testing-library/react-native-legacy';
import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { Text } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import { DarkTheme } from '@/shared/design/journalTheme';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { withHeaderScroll } from '../HeaderScrollScope';

jest.mock('expo-linear-gradient', () => ({ LinearGradient: jest.fn(() => null) }));
jest.mock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({ colors: (jest.requireActual('@/shared/design/journalTheme') as typeof import("@/shared/design/journalTheme")).DarkTheme, mode: 'dark', ambience: 'afterglow' }),
}));

const Page = () => <Text>Page</Text>;
const veilGround = () => (jest.mocked(LinearGradient).mock.lastCall?.[0].colors as string[] | undefined)?.[0];
const show = (Screen: React.ComponentType) => {
  render(
    <SafeAreaInsetsContext.Provider value={{ top: 32, right: 0, bottom: 20, left: 0 }}><Screen /></SafeAreaInsetsContext.Provider>,
  );
};

describe('the veil under the status bar', () => {
  afterEach(() => { cleanup(); jest.mocked(LinearGradient).mockClear(); });

  it('melts into the theme ground, or into the ground the page says it stands on, where the page has a veil', () => {
    show(withHeaderScroll(Page, { veil: false }));
    expect(LinearGradient).not.toHaveBeenCalled();

    show(withHeaderScroll(Page));
    expect(veilGround()).toBe(getNoctaliaDesignTokens(DarkTheme, 'dark').screen.background);

    const ground = jest.fn(() => '#123456');
    show(withHeaderScroll(Page, { ground }));
    expect(veilGround()).toBe('#123456');
    expect(ground).toHaveBeenCalledWith('dark', 'afterglow');
  });
});
