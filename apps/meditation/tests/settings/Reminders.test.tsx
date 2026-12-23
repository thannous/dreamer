import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native-legacy';
import React from 'react';

import RemindersScreen from '@/app/settings/reminders';
import { SettingsProvider } from '@/context/SettingsContext';
import { DEFAULT_SCHEDULE, WEEKDAYS } from '@/lib/reminders';
import { TID } from '@/lib/testIDs';
import { requestPermission, syncReminders } from '@/services/notificationService';
import { StorageKey } from '@/services/storageService';

jest.mock('react-native-safe-area-context', () => ({
  ...jest.requireActual('react-native-safe-area-context'),
  useSafeAreaInsets: () => ({ top: 24, right: 0, bottom: 24, left: 0 }),
}));

jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ back: jest.fn(), canGoBack: () => true }),
}));

jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren) => children,
  Uniwind: { setTheme: jest.fn() },
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));

jest.mock('@/services/notificationService', () => ({
  requestPermission: jest.fn(() => Promise.resolve(true)),
  syncReminders: jest.fn(() => Promise.resolve(1)),
}));

const openSettings = async () => {
  const view = render(<RemindersScreen />, { wrapper: SettingsProvider });
  await act(async () => {});
  return view;
};

describe('reminder settings', () => {
  it('keeps the custom time editable between presets, steps and reopening', async () => {
    await AsyncStorage.setItem(StorageKey.reminders, JSON.stringify({
      ...DEFAULT_SCHEDULE, enabled: true, minute: 45,
    }));
    const view = await openSettings();
    expect(screen.getByDisplayValue('21:45')).toBeTruthy();
    expect(syncReminders).toHaveBeenCalledTimes(1);
    expect(syncReminders).toHaveBeenCalledWith(expect.objectContaining({ enabled: true }), expect.anything());
    fireEvent.press(screen.getByText('20:00'));
    expect(screen.getByDisplayValue('20:00')).toBeTruthy();
    fireEvent.changeText(screen.getByTestId(TID.Text.ReminderTime), '2978');
    expect(screen.getByTestId(TID.Text.ReminderTime).props['aria-invalid']).toBe(true);
    fireEvent.changeText(screen.getByTestId(TID.Text.ReminderTime), '2130');
    fireEvent.press(screen.getByTestId(TID.Button.ReminderTimeUp));
    await waitFor(() => expect(screen.getByTestId('reminder.next')).toHaveTextContent(/21:45/));
    view.unmount();
    await openSettings();
    expect(screen.getByDisplayValue('21:45')).toBeTruthy();
    expect(requestPermission).not.toHaveBeenCalled();
  });

  it('turns the last day off, restores only that day and allows explicit daily opt-in', async () => {
    await AsyncStorage.setItem(StorageKey.reminders, JSON.stringify({
      ...DEFAULT_SCHEDULE, enabled: true, days: [7],
    }));
    const view = await openSettings();
    expect(screen.getByLabelText('Sunday')).toBeTruthy();
    fireEvent.press(screen.getByLabelText('Sunday'));
    expect(screen.queryByTestId('reminder.next')).toBeNull();
    expect(syncReminders).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: false, days: [7] }), expect.anything()
    );
    view.unmount();
    await openSettings();
    expect(screen.getByTestId(TID.Option.ReminderEnable).props.accessibilityState.checked).toBe(false);
    await act(async () => { fireEvent.press(screen.getByTestId(TID.Option.ReminderEnable)); });
    expect(screen.getByLabelText('Sunday').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText('Monday').props.accessibilityState.selected).toBe(false);
    fireEvent.press(screen.getByTestId('reminder.every'));
    expect(syncReminders).toHaveBeenLastCalledWith(
      expect.objectContaining({ enabled: true, days: WEEKDAYS }), expect.anything()
    );
  });

  it('does not present a failed schedule as confirmed and allows retry', async () => {
    await AsyncStorage.setItem(StorageKey.reminders, JSON.stringify({ ...DEFAULT_SCHEDULE, enabled: true }));
    jest.mocked(syncReminders).mockRejectedValueOnce(new Error('OS rejected schedule'));
    await openSettings();
    expect(screen.queryByTestId('reminder.next')).toBeNull();
    await act(async () => { fireEvent.press(screen.getByText('Try again')); });
    expect(screen.getByTestId('reminder.next')).toBeTruthy();
  });
});
