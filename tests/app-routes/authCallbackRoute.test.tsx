/* @jest-environment jsdom */

import React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, jest } from '@jest/globals';

import DreamerCallback from '@/app/auth/callback';
import DreamerSuccess from '@/app/auth/callback/success';

const mockReplace = jest.fn();
let mockReturnState: { ready: boolean; intent: { destination: string; createdAt: number } | null } = { ready: true, intent: null };

jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));
jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: ({ scene }: { scene: string }) => <div data-testid="dreamer-artwork" data-scene={scene} /> }));
jest.mock('@/shared/auth/useAuthReturnIntent', () => ({ useAuthReturnIntent: () => mockReturnState }));
jest.mock('expo-router', () => ({ router: { replace: (...args: unknown[]) => mockReplace(...args) } }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({ screen: { background: '#000' }, accent: { text: '#fff' } }) }));

afterEach(() => { cleanup(); mockReplace.mockClear(); mockReturnState = { ready: true, intent: null }; });

it.each([DreamerCallback, DreamerSuccess])("returns a Journal callback to Capture over Dreamer's artwork", (Callback: React.ComponentType) => {
  render(<Callback />);
  expect(screen.getByTestId('dreamer-artwork').getAttribute('data-scene')).toBe('reverie');
  expect(mockReplace).toHaveBeenCalledWith('/recording');
});

it.each([DreamerCallback, DreamerSuccess])("leaves a pending dream return to Dreamer's root", (Callback: React.ComponentType) => {
  mockReturnState = { ready: true, intent: { destination: '/journal/42', createdAt: Date.now() } };
  render(<Callback />);
  expect(mockReplace).not.toHaveBeenCalled();
});
