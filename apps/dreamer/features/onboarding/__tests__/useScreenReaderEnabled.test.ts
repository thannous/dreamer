/** @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';
import { AccessibilityInfo, Platform } from 'react-native';
import { useScreenReaderEnabled } from '../story/useScreenReaderEnabled';

// react-native-web answers yes to every visitor; a phone answers with its real state. Both
// are played here as a platform that says a screen reader is on.
jest.mock('react-native', () => ({
  Platform: { OS: 'ios' },
  AccessibilityInfo: {
    isScreenReaderEnabled: jest.fn(() => Promise.resolve(true)),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
}));

const answered = async (os: typeof Platform.OS) => {
  Platform.OS = os;
  const hook = renderHook(() => useScreenReaderEnabled());
  await act(async () => { await Promise.resolve(); });
  return hook.result.current;
};

beforeEach(() => jest.mocked(AccessibilityInfo.isScreenReaderEnabled).mockClear());

it('does not take the web answer for a screen reader, so the story still turns by itself', async () => {
  expect(await answered('web')).toBe(false);
});

it('keeps a screen reader a phone reports, so the story waits for it', async () => {
  expect(await answered('ios')).toBe(true);
  expect(AccessibilityInfo.isScreenReaderEnabled).toHaveBeenCalledTimes(1);
});
