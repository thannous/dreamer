/** @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { DreamFilms } from '../DreamFilms';
import { getFilmCopy } from '../copy';

const mockPush = jest.fn();
let mockCount = 0;
let mockFail: () => Promise<void>;
let mockReady: () => Promise<void>;
jest.mock('react-native', () => jest.requireActual('@/tests/react-native-stub'));
jest.mock('react-native-reanimated', () => jest.requireActual('@/tests/react-native-reanimated-stub'));
jest.mock('expo-router', () => ({ router: { push: (href: string) => mockPush(href) } }));
jest.mock('expo-image', () => ({ Image: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/ui/motion', () => ({ PressableScale: require('react-native').Pressable }));
jest.mock('@/shared/ui/motion/PressableScale', () => ({ PressableScale: require('react-native').Pressable }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark' }) }));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ loaded: true, dreams: Array.from({ length: mockCount }) }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../DreamScene', () => (props: { onFailure: () => Promise<void>; onReady: () => Promise<void> }) => {
  mockFail = props.onFailure;
  mockReady = props.onReady;
  return null;
});

const copy = getFilmCopy('fr');
const exactSpacing = { normalizer: (text: string) => text };
const tap = (id: string) => fireEvent.click(screen.getByTestId(`film.${id}`));

beforeEach(() => {
  mockCount = 0;
  mockPush.mockClear();
  jest.useFakeTimers();
});
afterEach(() => { cleanup(); jest.useRealTimers(); });

it('keeps the complete script usable if the GPU is unavailable or takes too long', async () => {
  render(<DreamFilms language="fr" />);
  tap('open.meaning');
  await act(async () => mockFail());
  expect(screen.getByText(copy.still)).toBeTruthy();
  for (const cue of copy.films.meaning.cues) expect(screen.getByText(cue, exactSpacing)).toBeTruthy();
  tap('close');
  expect(mockPush).not.toHaveBeenCalled();
  tap('open.memory');
  act(() => { jest.advanceTimersByTime(16000); });
  expect(screen.getByText(copy.still)).toBeTruthy();
  tap('action');
  expect(mockPush).toHaveBeenCalledWith('/recording');
  expect(screen.queryByTestId('film.close')).toBeNull();
});

it('pauses the scene for the transcript and opens the water guide', async () => {
  render(<DreamFilms language="fr" />);
  tap('open.meaning');
  await act(async () => mockReady());
  tap('next');
  tap('transcript');
  act(() => { jest.advanceTimersByTime(25000); });
  tap('transcript');
  expect(screen.getByText(copy.films.meaning.cues[1])).toBeTruthy();
  expect(screen.queryByTestId('film.action')).toBeNull();
  tap('next');
  tap('next');
  tap('action');
  expect(mockPush).toHaveBeenCalledWith('/dream-guide/water-dream-symbols');
});

it.each([0, 1, 2])('offers a comparison only with two entries, with %i available', async count => {
  mockCount = count;
  render(<DreamFilms language="fr" />);
  tap('open.patterns');
  await act(async () => mockReady());
  tap('transcript');
  expect(screen.getByText(count >= 2 ? copy.films.patterns.cues[3] : copy.nextDream, exactSpacing)).toBeTruthy();
  tap('action');
  expect(mockPush).toHaveBeenCalledWith(count >= 2 ? '/journal' : '/recording');
});
