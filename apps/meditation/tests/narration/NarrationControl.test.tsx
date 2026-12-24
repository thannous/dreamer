import { act, fireEvent, render, screen } from '@testing-library/react-native-legacy';
import * as Speech from 'expo-speech';
import React from 'react';
import { AppState, type AppStateStatus } from 'react-native';

import { NarrationControl } from '@/components/narration';
import { narrationFor, NARRATIONS } from '@/content/narration';
import { useKeepScreenAwake } from '@/hooks/useKeepScreenAwake';
import { preferredVoice } from '@/lib/narration';
import type { AppLanguage } from '@/lib/types';

let mockFocused = true;
let mockLanguage: AppLanguage = 'fr';
let mockStatus = 'playing';
let mockId = 'story-forest';
let mockPosition = 0;
const voice: Speech.Voice = {
  identifier: 'local', name: 'Local', quality: 'Default' as Speech.VoiceQuality, language: 'fr-FR',
};
const story = narrationFor('story-forest', 'fr');

jest.mock('@/hooks/useKeepScreenAwake', () => ({ useKeepScreenAwake: jest.fn() }));
jest.mock('expo-router', () => ({ useIsFocused: () => mockFocused }));
jest.mock('expo-speech', () => ({
  speak: jest.fn(), stop: jest.fn(async () => {}), getAvailableVoicesAsync: jest.fn(),
}));
jest.mock('@/context/PlayerContext', () => ({
  usePlayerState: () => ({ status: mockStatus, session: { id: mockId } }),
  usePlayerProgress: () => ({ positionSec: mockPosition }),
}));
jest.mock('@/context/LanguageContext', () => ({
  useTranslation: () => ({ language: mockLanguage }),
}));
jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
}));

const toggle = () => act(async () => { fireEvent.press(screen.getByTestId('narration.voice')); });
const panel = (hidden?: boolean) => <NarrationControl sessionId={mockId} hidden={hidden} />;
const speak = jest.mocked(Speech.speak);
const voices = jest.mocked(Speech.getAvailableVoicesAsync);
const initialState = AppState.currentState;

beforeEach(() => {
  AppState.currentState = 'active';
  mockStatus = 'playing';
  mockId = 'story-forest';
  mockLanguage = 'fr';
  mockPosition = 0;
  mockFocused = true;
  voices.mockResolvedValue([voice]);
});
afterEach(() => {
  AppState.currentState = initialState;
  jest.restoreAllMocks();
  jest.useRealTimers();
});

it('prioritises a high quality system voice in the current language and avoids online voices', () => {
  const enhanced = { ...voice, identifier: 'better', quality: 'Enhanced' as Speech.VoiceQuality };
  const remote = { ...enhanced, identifier: 'fr-fr-abc-network' };
  const web = { ...enhanced, identifier: 'web', localService: false };
  expect(preferredVoice([voice, web, remote, enhanced], 'fr')).toBe(enhanced);
  expect(preferredVoice([voice, enhanced], 'de')).toBeUndefined();
  expect(preferredVoice([web, remote], 'fr')).toBeUndefined();
  expect(preferredVoice([{ ...voice, language: 'pt_PT' }, { ...voice, language: 'pt_BR' }], 'pt'))
    .toMatchObject({ language: 'pt_BR' });
});

it('shows written guidance by default and keeps unguided players silent and uncluttered', () => {
  mockId = 'sleep-descent';
  const page = render(panel());
  expect(screen.getByTestId('narration.text')).toHaveTextContent(narrationFor('sleep-descent', 'fr')[0].text);
  expect(screen.queryByTestId('narration.transcript')).toBeNull();
  mockId = 'free-8';
  page.rerender(panel());
  expect(screen.queryByTestId('narration.voice')).toBeNull();
  expect(voices).not.toHaveBeenCalled();
  expect(speak).not.toHaveBeenCalled();
  expect(Speech.stop).not.toHaveBeenCalled();
});

it('keeps the screen on only while the voice still has something to read', async () => {
  const awake = () => jest.mocked(useKeepScreenAwake).mock.lastCall?.[0];
  const page = render(panel());
  expect(awake()).toBe(false);
  await toggle();
  expect(awake()).toBe(true);
  mockStatus = 'paused';
  page.rerender(panel());
  expect(awake()).toBe(false);
  mockStatus = 'playing';
  mockPosition = story[story.length - 1].end;
  page.rerender(panel());
  expect(awake()).toBe(false);
});

it('starts only on request, follows the player clock and keeps reading when the cue is hidden', async () => {
  const page = render(panel());
  expect(speak).not.toHaveBeenCalled();
  await toggle();
  expect(speak).toHaveBeenCalledWith(story[0].text, expect.objectContaining({
    language: 'fr-FR', voice: 'local',
  }));
  act(() => { speak.mock.calls[0][1]?.onDone?.(); });
  mockPosition = 1;
  page.rerender(panel(true));
  expect(screen.queryByTestId('narration.text')).toBeNull();
  expect(speak).toHaveBeenCalledTimes(1);
  mockPosition = 20;
  page.rerender(panel(true));
  expect(speak).toHaveBeenLastCalledWith(story[1].text, expect.anything());
  page.rerender(panel());
  expect(screen.getByTestId('narration.text')).toHaveTextContent(story[1].text);
  await toggle();
  expect(Speech.stop).toHaveBeenCalledTimes(1);
  mockPosition = 62;
  page.rerender(panel());
  expect(screen.getByTestId('narration.text')).toHaveTextContent(story[3].text);
  expect(speak).toHaveBeenCalledTimes(2);
});

it('stops interrupted speech on pause and jumps directly to the new paragraph on resume or seek', async () => {
  const page = render(panel());
  await toggle();
  mockStatus = 'paused';
  page.rerender(panel());
  expect(Speech.stop).toHaveBeenCalledTimes(1);
  mockPosition = 85;
  page.rerender(panel());
  expect(speak).toHaveBeenCalledTimes(1);
  mockStatus = 'playing';
  await act(async () => { page.rerender(panel()); });
  expect(speak).toHaveBeenLastCalledWith(story[4].text, expect.anything());
  mockPosition = 21;
  await act(async () => { page.rerender(panel()); });
  expect(speak).toHaveBeenLastCalledWith(story[1].text, expect.anything());
  expect(Speech.stop).toHaveBeenCalledTimes(2);
  page.unmount();
  expect(Speech.stop).toHaveBeenCalledTimes(3);
});

it('drops speech ownership when the breath trainer takes focus', async () => {
  const page = render(panel());
  await toggle();
  mockFocused = false;
  page.rerender(panel());
  expect(Speech.stop).toHaveBeenCalledTimes(1);
  mockPosition = 120;
  page.rerender(panel());
  mockFocused = true;
  page.rerender(panel());
  page.unmount();
  expect(speak).toHaveBeenCalledTimes(1);
  expect(Speech.stop).toHaveBeenCalledTimes(1);
});

it('silences speech in the background without re-enabling it on return', async () => {
  let appState: (state: AppStateStatus) => void = () => {};
  jest.spyOn(AppState, 'addEventListener').mockImplementation((event, callback) => {
    if (event === 'change') appState = callback;
    return { remove: jest.fn() };
  });
  const page = render(panel());
  await toggle();
  act(() => { appState('background'); });
  expect(Speech.stop).toHaveBeenCalledTimes(1);
  act(() => { appState('active'); });
  mockPosition = 45;
  page.rerender(panel());
  expect(speak).toHaveBeenCalledTimes(1);
});

it('ignores a late voice lookup when another language or session was opened', async () => {
  let resolve!: (value: Speech.Voice[]) => void;
  voices.mockReturnValueOnce(new Promise((done) => { resolve = done; }));
  const page = render(panel());
  fireEvent.press(screen.getByTestId('narration.voice'));
  mockLanguage = 'en';
  page.rerender(panel());
  await act(async () => { resolve([voice]); });
  expect(speak).not.toHaveBeenCalled();
  expect(screen.getByTestId('narration.text')).toHaveTextContent(narrationFor('story-forest', 'en')[0].text);
});

it('makes every chapter readable when the language is unavailable and supports a retry', async () => {
  voices.mockResolvedValueOnce([]);
  render(panel());
  await toggle();
  expect(screen.getByTestId('narration.unavailable')).toBeTruthy();
  expect(speak).not.toHaveBeenCalled();
  fireEvent.press(screen.getByTestId('narration.transcript'));
  expect(screen.getByTestId('narration.paper').props.style).toMatchObject({
    flex: 1, backgroundColor: expect.any(String),
  });
  for (const chapter of NARRATIONS.fr.stories['story-forest']) {
    expect(screen.getAllByText(chapter.title).length).toBeGreaterThan(0);
    for (const paragraph of chapter.lines) expect(screen.getAllByText(paragraph).length).toBeGreaterThan(0);
  }
  fireEvent.press(screen.getByTestId('narration.close'));
  expect(screen.queryByTestId('narration.book')).toBeNull();
  await toggle();
  expect(speak).toHaveBeenCalledTimes(1);
  act(() => { speak.mock.calls[0][1]?.onError?.(new Error('voice removed')); });
  expect(screen.getByTestId('narration.unavailable')).toBeTruthy();
});

it('recovers when a speech engine never returns its list', async () => {
  jest.useFakeTimers();
  voices.mockReturnValueOnce(new Promise(() => {}));
  render(panel());
  fireEvent.press(screen.getByTestId('narration.voice'));
  await act(async () => { jest.advanceTimersByTime(4100); });
  expect(screen.getByTestId('narration.unavailable')).toBeTruthy();
  expect(speak).not.toHaveBeenCalled();
});
