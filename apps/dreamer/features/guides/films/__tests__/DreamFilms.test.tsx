/** @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { DreamFilm } from '../DreamFilms';
import { getFilmCopy, type FilmId } from '../copy';

const mockPush = jest.fn();
let mockCount = 0;
let mockFail: () => Promise<void>;
let mockReady: () => Promise<void>;
let mockPresented: () => void;
jest.mock('react-native', () => ({
  ...jest.requireActual('@/tests/react-native-stub'),
  AccessibilityInfo: {
    addEventListener: () => ({ remove: jest.fn() }),
    isScreenReaderEnabled: async () => false,
  },
  Modal: ({ children, onShow }: React.PropsWithChildren<{ onShow: () => void }>) => {
    mockPresented = onShow;
    return children;
  },
  StatusBar: ({ barStyle }: { barStyle: string }) => <span data-testid="film.status">{barStyle}</span>,
}));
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
const renderFilm = (id: FilmId) => render(<DreamFilm id={id} language="fr" />);
const exactSpacing = { normalizer: (text: string) => text };
const tap = (id: string) => fireEvent.click(screen.getByTestId(`film.${id}`));

beforeEach(() => {
  mockCount = 0;
  mockPush.mockClear();
  jest.useFakeTimers();
});
afterEach(() => { cleanup(); jest.useRealTimers(); });

it('gives the Android dialog light icons before it copies the guide window and restores on close', () => {
  const { Platform } = require('react-native');
  const os = Platform.OS;
  try {
    Platform.OS = 'android';
    renderFilm('memory');
    tap('open.memory');
    expect(screen.getByTestId('film.status').textContent).toBe('light-content');
    expect(screen.queryByTestId('film.close')).toBeNull();
    act(() => { jest.advanceTimersToNextFrame(); });
    expect(screen.getByTestId('film.close')).toBeTruthy();
    act(() => mockPresented());
    expect(screen.getByTestId('film.status').textContent).toBe('light-content');
    tap('close');
    expect(screen.queryByTestId('film.status')).toBeNull();
  } finally {
    Platform.OS = os;
  }
});

it('overrides the captured iOS status bar only after presentation and releases it on close', () => {
  const { Platform } = require('react-native');
  const os = Platform.OS;
  try {
    Platform.OS = 'ios';
    renderFilm('memory');
    tap('open.memory');
    expect(screen.queryByTestId('film.status')).toBeNull();
    act(() => mockPresented());
    expect(screen.getByTestId('film.status').textContent).toBe('light-content');
    tap('close');
    expect(screen.queryByTestId('film.status')).toBeNull();
  } finally {
    Platform.OS = os;
  }
});

it('keeps the complete script usable if the GPU is unavailable or takes too long', async () => {
  const sea = renderFilm('meaning');
  tap('open.meaning');
  await act(async () => mockFail());
  expect(screen.getByText(copy.still)).toBeTruthy();
  for (const cue of copy.films.meaning.cues) expect(screen.getByText(cue, exactSpacing)).toBeTruthy();
  tap('close');
  expect(mockPush).not.toHaveBeenCalled();
  sea.unmount();
  renderFilm('memory');
  tap('open.memory');
  act(() => { jest.advanceTimersByTime(16000); });
  expect(screen.getByText(copy.still)).toBeTruthy();
  tap('action');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/recording', params: { film: 'memory', mode: 'text', intent: 'fresh' } });
  expect(screen.queryByTestId('film.close')).toBeNull();
});

it('pauses the scene for the transcript and opens the water guide', async () => {
  renderFilm('meaning');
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
  renderFilm('patterns');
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

it.each(Object.keys(copy.films) as FilmId[])('offers a single contextual film for %s', id => {
  renderFilm(id);
  expect(screen.getAllByTestId(/^film\.open\./)).toHaveLength(1);
  expect(screen.getByText(copy.films[id].question, exactSpacing)).toBeTruthy();
  expect(screen.getByText(copy.films[id].title, exactSpacing)).toBeTruthy();
});

it.each(['exam', 'awakening'] as const)('continues the same article after %s', async id => {
  renderFilm(id);
  tap('open.' + id);
  await act(async () => mockReady());
  tap('transcript');
  for (const cue of copy.films[id].cues) expect(screen.getByText(cue, exactSpacing)).toBeTruthy();
  tap('action');
  expect(screen.queryByTestId('film.close')).toBeNull();
  expect(mockPush).not.toHaveBeenCalled();
});

it('lets the dreamer act even during loading', () => {
  renderFilm('memory');
  tap('open.memory');
  tap('action');
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/recording', params: { film: 'memory', mode: 'text', intent: 'fresh' } });
});

it('pauses on a scene tap and resumes at the same moment', async () => {
  renderFilm('memory');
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
  renderFilm('patterns');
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
  renderFilm('patterns');
  tap('open.patterns');
  await act(async () => mockFail());
  tap('action');
  tap('transcript');
  expect(screen.getByText(copy.still)).toBeTruthy();
  expect(screen.queryByText(copy.compare, exactSpacing)).toBeNull();
});
