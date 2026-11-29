/* @jest-environment jsdom */

import React from 'react';
import { cleanup, render } from '@testing-library/react';
import AuthCallbackScreen from '@/shared/auth/ui/AuthCallbackScreen';
import LucidCallback from '@/apps/lucid/app/auth/callback';
import LucidSuccess from '@/apps/lucid/app/auth/callback/success';

jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null, DreamerBackground: () => null }));

const mockReplace = jest.fn();
let mockReturnState: { ready: boolean; intent: { destination: string; createdAt: number } | null } = { ready: true, intent: null };
jest.mock('@/shared/auth/useAuthReturnIntent', () => ({ useAuthReturnIntent: () => mockReturnState }));
jest.mock('expo-router', () => ({ router: { replace: (...args: unknown[]) => mockReplace(...args) } }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({ screen: { background: '#000' }, accent: { text: '#fff' } }) }));
jest.mock('@/shared/ui/AtmosphericBackground', () => ({ AtmosphericBackground: () => <div data-testid="atmospheric-background" /> }));
afterEach(() => { cleanup(); jest.clearAllMocks(); mockReturnState = { ready: true, intent: null }; });
it.each([LucidCallback, LucidSuccess])('returns a Lucid callback to its own route', (Callback) => {
  render(<Callback />);
  expect(mockReplace).toHaveBeenCalledWith('/lucid');
  expect(mockReplace).not.toHaveBeenCalledWith('/recording');
});
it("draws Lucid's background and does not wait for a Journal return", () => {
  mockReturnState = { ready: false, intent: null };
  const view = render(<LucidCallback />);
  expect(view.getByTestId('atmospheric-background')).toBeTruthy();
  expect(mockReplace).toHaveBeenCalledWith('/lucid');
});
// The values Dreamer's routes pass (app/auth/callback.tsx), given explicitly.
const journalCallback = { destination: '/recording', background: null, deferToReturnIntent: true } as const;
it('preserves the existing Journal callback destination', () => {
  render(<AuthCallbackScreen {...journalCallback} />);
  expect(mockReplace).toHaveBeenCalledWith('/recording');
});
it('does not race a pending dream return or its storage restoration with Capture', () => {
  mockReturnState = { ready: false, intent: null };
  const view = render(<AuthCallbackScreen {...journalCallback} />);
  expect(mockReplace).not.toHaveBeenCalled();
  mockReturnState = { ready: true, intent: { destination: '/journal/42', createdAt: Date.now() } };
  view.rerender(<AuthCallbackScreen {...journalCallback} />);
  expect(mockReplace).not.toHaveBeenCalled();
});
