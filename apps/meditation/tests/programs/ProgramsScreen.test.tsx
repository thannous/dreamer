import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';

import ProgramsScreen from '@/app/programs';
import { HomeDoors } from '@/components/home/HomeDoors';
import { PROGRAM_COPY } from '@/content/programs';
import { LibraryProvider, useLibraryCommands } from '@/context/LibraryContext';
import { clearAll, StorageKey } from '@/services/storageService';

const mockPush = jest.fn();
let mockProgram: string | undefined;
jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ push: mockPush }),
  useLocalSearchParams: () => ({ program: mockProgram }),
}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ languageCode: 'fr' }] }));
jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  default: () => ({ width: 320, height: 568, scale: 2, fontScale: 2 }),
  __esModule: true,
}));

type Commands = ReturnType<typeof useLibraryCommands>;
function Host({ api }: { api: React.Ref<Commands> }) {
  const commands = useLibraryCommands();
  React.useImperativeHandle(api, () => commands, [commands]);
  return <><HomeDoors appearance="dark" /><ProgramsScreen /></>;
}

it('opens all three programs, lets the listener preview every ritual, then enroll, pause and resume', async () => {
  const api = React.createRef<Commands>();
  const view = render(<Host api={api} />, { wrapper: LibraryProvider });
  const library = api.current!;
  fireEvent.press(screen.getByTestId('btn.programs.open'));
  expect(mockPush).toHaveBeenLastCalledWith('/programs');
  await screen.findByTestId('btn.programs.night');
  expect(screen.getByTestId('btn.programs.calm')).toBeTruthy();
  expect(screen.getByTestId('btn.programs.focus')).toBeTruthy();
  fireEvent.press(screen.getByTestId('btn.programs.night'));
  expect(mockPush).toHaveBeenLastCalledWith('/programs?program=night');
  mockProgram = 'night';
  view.rerender(<Host api={api} />);
  for (const [index, ritual] of PROGRAM_COPY.fr.rituals.night.entries()) {
    const day = screen.getByTestId(`btn.programs.day.${index + 1}`);
    fireEvent.press(day);
    expect(day.props.accessibilityState.selected).toBe(true);
    expect(screen.getByTestId('programs.ritual')).toHaveTextContent(ritual);
    expect(screen.getByTestId('programs.ritual').props.numberOfLines).toBeUndefined();
  }

  await act(async () => {
    await library.recordProgress('sleep-quick-fall', 300, true, { id: 'old', seconds: 300 });
  });
  fireEvent.press(screen.getByTestId('btn.programs.start'));
  await screen.findByTestId('btn.programs.pause');
  expect(screen.getByTestId('btn.programs.open')).toHaveTextContent(/Vers la nuit · 0\/7/);
  expect(screen.getByTestId('programs.day')).toHaveTextContent(/Jour 1/);
  fireEvent.press(screen.getByTestId('btn.programs.session'));
  expect(mockPush).toHaveBeenLastCalledWith('/session/sleep-quick-fall?worldId=constellation');
  fireEvent.press(screen.getByTestId('btn.programs.pause'));
  await screen.findByTestId('btn.programs.resume');
  await act(async () => {
    await library.recordProgress('sleep-quick-fall', 300, true, { id: 'paused', seconds: 300 });
  });
  fireEvent.press(screen.getByTestId('btn.programs.resume'));
  await screen.findByTestId('btn.programs.pause');
  expect(screen.getByTestId('btn.programs.open')).toHaveTextContent(/Vers la nuit · 0\/7/);
  await act(async () => {
    await library.recordProgress('sleep-quick-fall', 300, false, { id: 'skip', seconds: 20 });
  });
  expect(screen.getByTestId('btn.programs.open')).toHaveTextContent(/Vers la nuit · 0\/7/);
  await act(async () => {
    await library.recordProgress('sleep-quick-fall', 270, true, { id: 'real', seconds: 270 });
  });
  await waitFor(() => expect(screen.getByTestId('btn.programs.open')).toHaveTextContent(/Vers la nuit · 1\/7/));
  expect(screen.getByTestId('programs.status')).toHaveTextContent(PROGRAM_COPY.fr.today);
  await act(async () => { await clearAll(); });
  await screen.findByTestId('btn.programs.start');
  expect(await AsyncStorage.getItem(StorageKey.programs)).toBeNull();
  expect(screen.getByTestId('btn.programs.open')).not.toHaveTextContent(/Vers la nuit/);
});
