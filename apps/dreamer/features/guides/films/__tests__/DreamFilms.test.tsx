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
  useDreamsData: () => ({
    loaded: true, dreams: Array.from({ length: mockCount }, (_, index) => ({
      id: index + 1, title: `Dream ${index + 1}`, transcript: `Story ${index + 1}`,
    })),
  }),
}));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({
  useLocaleFormatting: () => ({ formatDreamStamp: (id: number) => String(id) }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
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
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/recording', params: { film: 'memory', mode: 'text', intent: 'fresh' } });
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
  expect(screen.getByTestId('film.action').textContent).toContain(copy.films.meaning.action);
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
  if (count < 2) {
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/recording', params: { film: 'patterns', mode: 'text', intent: 'fresh' } });
  } else {
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByText(copy.compare, exactSpacing)).toBeTruthy();
    tap('action');
    expect(mockPush).toHaveBeenCalledWith('/journal');
  }
});

it('explains each film before playing, then lets the dreamer act even during loading', () => {
  render(<DreamFilms language="fr" />);
  for (const film of Object.values(copy.films)) expect(screen.getByText(film.question, exactSpacing)).toBeTruthy();
  tap('open.memory');
  tap('action');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/recording', params: { film: 'memory', mode: 'text', intent: 'fresh' } });
});

it('pauses on a scene tap and resumes at the same moment', async () => {
  render(<DreamFilms language="fr" />);
  tap('open.memory');
  await act(async () => mockReady());
  act(() => { jest.advanceTimersByTime(4000); });
  tap('scene');
  act(() => { jest.advanceTimersByTime(12000); });
  expect(screen.getByText(copy.films.memory.cues[0], exactSpacing)).toBeTruthy();
  tap('scene');
  act(() => { jest.advanceTimersByTime(2200); });
  expect(screen.getByText(copy.films.memory.cues[1], exactSpacing)).toBeTruthy();
});

it('shows only the two latest stories on demand and returns to the paused scene', async () => {
  mockCount = 3;
  render(<DreamFilms language="fr" />);
  tap('open.patterns');
  await act(async () => mockReady());
  tap('next');
  expect(screen.queryByText('Story 3')).toBeNull();
  tap('action');
  expect(screen.getAllByText(/^Story/).map(entry => entry.textContent)).toEqual(['Story 3', 'Story 2']);
  act(() => { jest.advanceTimersByTime(24000); });
  tap('transcript');
  expect(screen.queryByText('Story 3')).toBeNull();
  expect(screen.getByText(copy.films.patterns.cues[1], exactSpacing)).toBeTruthy();
  expect(mockPush).not.toHaveBeenCalled();
});

it('still offers a route back to the transcript if animation is unavailable', async () => {
  mockCount = 2;
  render(<DreamFilms language="fr" />);
  tap('open.patterns');
  await act(async () => mockFail());
  tap('action');
  tap('transcript');
  expect(screen.getByText(copy.still)).toBeTruthy();
  expect(screen.queryByText(copy.compare, exactSpacing)).toBeNull();
});
