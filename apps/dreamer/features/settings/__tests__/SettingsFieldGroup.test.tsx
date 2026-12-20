/* @jest-environment jsdom */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';

import { afterEach, describe, expect, it, jest } from '@jest/globals';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24, left: 0, right: 0 }) }));

type HardwareBackHandler = (event: { timeStamp: number; type: string }) => boolean;
type HardwareBackEvent = Parameters<HardwareBackHandler>[0];

let appStateHandler: ((state: string) => void) | undefined;

jest.doMock('expo-router', () => ({
  useFocusEffect: (effect: () => void | (() => void)) => React.useEffect(effect, [effect]),
}));
jest.doMock('expo-constants', () => ({
  __esModule: true,
  default: { manifest2: { launchAsset: { url: 'http://localhost:8082/index.bundle?platform=ios' } } },
}));

let hardwareBackHandler: HardwareBackHandler | undefined;

jest.doMock('react-native', () => {
  const toDomProps = (props: Record<string, any>) => {
    const {
      accessibilityLabel,
      accessibilityRole,
      children,
      contentContainerStyle,
      onPress,
      showsVerticalScrollIndicator,
      style,
      testID,
      ...rest
    } = props;
    const resolvedStyle = typeof style === 'function' ? style({ pressed: false }) : style;
    const normalizedStyle = Object.assign(
      {},
      ...(Array.isArray(resolvedStyle) ? resolvedStyle : [resolvedStyle]).filter(
        (entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === 'object'
      )
    );
    return {
      ...rest,
      ...(accessibilityLabel ? { 'aria-label': accessibilityLabel } : {}),
      ...(accessibilityRole ? { role: accessibilityRole } : {}),
      ...(onPress ? { onClick: onPress } : {}),
      ...(resolvedStyle ? { style: normalizedStyle } : {}),
      ...(testID ? { 'data-testid': testID } : {}),
      children,
    };
  };
  const createElement = (tag: string) => {
    const MockNativeElement = ({ children, ...props }: Record<string, any>) =>
      React.createElement(tag, toDomProps({ ...props, children }));
    MockNativeElement.displayName = `MockNative${tag}`;
    return MockNativeElement;
  };

  return {
    AppState: {
      currentState: 'active',
      addEventListener: (_event: string, handler: (state: string) => void) => {
        appStateHandler = handler;
        return { remove: () => { appStateHandler = undefined; } };
      },
    },
    BackHandler: {
      addEventListener: jest.fn((_eventName: string, handler: HardwareBackHandler) => {
        hardwareBackHandler = handler;
        return {
          remove: () => {
            if (hardwareBackHandler === handler) hardwareBackHandler = undefined;
          },
        };
      }),
    },
    Platform: { OS: 'android', select: (values: Record<string, any>) => values.android ?? values.default },
    Pressable: createElement('button'),
    ScrollView: createElement('div'),
    StyleSheet: { create: <T,>(styles: T) => styles },
    Switch: ({ onValueChange, testID, value }: Record<string, any>) => (
      <input
        checked={Boolean(value)}
        data-testid={testID}
        onChange={() => onValueChange?.(!value)}
        readOnly={!onValueChange}
        role="switch"
        type="checkbox"
      />
    ),
    Text: createElement('span'),
    useWindowDimensions: () => ({ width: 402, height: 874, scale: 3, fontScale: 1 }),
    View: createElement('div'),
  };
});

const { BackHandler } = require('react-native');

const selectTheme = jest.fn(async () => {});
const selectLanguage = jest.fn(async () => {});
const selectJournalLayout = jest.fn(async () => {});
const toggleWeekday = jest.fn(async () => {});
const setWeekdayTime = jest.fn(async () => {});
const openSubscription = jest.fn();
let notificationsUnsupported = true;
let notificationsHasPermissions = false;
let notificationsLoading = false;
let weekdayEnabled = false;
let weekendEnabled = false;
const toggleWeekend = jest.fn(async () => {});
const setWeekendTime = jest.fn(async () => {});
const sendTestNotification = jest.fn(async () => {});

function preference(
  title: string,
  value: string,
  select: (value: never) => Promise<void>,
  alternative = 'other',
) {
  return {
    title,
    description: `${title}.description`,
    value,
    currentLabel: `${title}.${value}`,
    options: [
      {
        value,
        label: `${title}.${value}`,
        description: `${title}.${value}.description`,
        current: true,
      },
      {
        value: alternative,
        label: `${title}.${alternative}`,
        description: `${title}.${alternative}.description`,
        current: false,
      },
    ],
    loading: false,
    saving: false,
    error: false,
    set: select,
    select,
  };
}

jest.doMock('@/shared/ui/icon-symbol', () => ({
  IconSymbol: ({ name }: { name: string }) => <span data-testid={`icon.${name}`} />,
}));

jest.doMock('@/apps/dreamer/features/settings/useSettingsPreferences', () => ({
  useSettingsPreferences: () => ({
    theme: preference('theme', 'auto', selectTheme as never),
    language: preference('language', 'fr', selectLanguage as never),
    journalLayout: preference('layout', 'cards', selectJournalLayout as never, 'compact'),
  }),
}));

jest.doMock('@/apps/dreamer/features/settings/useNotificationSettingsController', () => ({
  getDateFromTime: () => new Date(2026, 6, 14, 7, 0),
  useNotificationSettingsController: () => ({
    settings: {
      weekdayEnabled,
      weekdayTime: '07:00',
      weekendEnabled,
      weekendTime: '10:00',
    },
    hasPermissions: notificationsHasPermissions,
    isLoading: notificationsLoading,
    unsupported: notificationsUnsupported,
    notificationsEnabled: weekdayEnabled || weekendEnabled,
    toggleWeekday,
    toggleWeekend,
    toggleWeeklyRecap: jest.fn(async () => {}),
    toggleStreakRisk: jest.fn(async () => {}),
    toggleInactivityNudge: jest.fn(async () => {}),
    setWeekdayTime,
    setWeekendTime,
    sendTest: sendTestNotification,
    nextReminderText: 'notifications.next',
  }),
}));

jest.doMock('@/shared/design/ThemeContext', () => ({
  useTheme: () => ({
    mode: 'dark',
    colors: {
      accent: '#D4A574',
      accentDark: '#9A6332',
      accentLight: '#EAD4B4',
      backgroundCard: '#0D0B1C',
      backgroundSecondary: '#192344',
      backgroundDark: '#03040D',
      divider: '#514637',
      overlay: 'rgba(0,0,0,.4)',
      textPrimary: '#FFF9EF',
      textSecondary: '#B7AEC9',
      textTertiary: '#8E84A7',
      textOnAccentSurface: '#3B2412',
      navbarBg: '#050510',
      navbarBorder: '#514637',
      navbarTextActive: '#FFF9EF',
      navbarTextInactive: '#AFA7BB',
      accentText: '#EAD4B4',
    },
  }),
}));

jest.doMock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string, params?: { count: number }) => {
    if (!key.startsWith('settings.qaMaster.')) return key;
    return require('@/shared/i18n/locales/fr').default[key].replace('{count}', String(params?.count));
  } }),
}));

const { SettingsFieldGroup } = require('../SettingsFieldGroup');

const baseProps = {
  account: <div data-testid="slot-account" />,
  appVersionLabel: 'Version 3.0.1 (42)',
  bottomPadding: 72,
  onOpenSubscription: openSubscription,
  quota: <div data-testid="slot-quota" />,
  subscriptionSubtitle: 'Explore without limits',
  subscriptionTitle: 'Noctalia Plus',
};

afterEach(() => {
  cleanup();
  delete process.env.EXPO_PUBLIC_NOCTALIA_QA_REVISION;
  jest.useRealTimers();
  jest.clearAllMocks();
  hardwareBackHandler = undefined;
  notificationsUnsupported = true;
  notificationsHasPermissions = false;
  notificationsLoading = false;
  weekdayEnabled = false;
  weekendEnabled = false;
});

describe('SettingsFieldGroup', () => {
  it('skips the master request without a QA stamp', () => {
    render(<SettingsFieldGroup {...baseProps} />);
    expect(screen.queryByTestId('qa.master.status')).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refreshes only in foreground and rejects a different server revision or a failed check', async () => {
    jest.useFakeTimers();
    process.env.EXPO_PUBLIC_NOCTALIA_QA_REVISION = 'deadbeef';
    const response = (behind: number, ahead = 0, revision = 'deadbeef') => ({
      ok: true, json: async () => ({ revision, ahead, behind }),
    } as Response);
    jest.mocked(fetch)
      .mockResolvedValueOnce(response(0))
      .mockResolvedValueOnce(response(0, 1))
      .mockResolvedValueOnce(response(1))
      .mockResolvedValueOnce(response(3, 1))
      .mockResolvedValueOnce(response(0, 0, 'abcdef12'))
      .mockRejectedValueOnce(new Error('offline'));
    const status = () => screen.getByTestId('qa.master.status').textContent;
    async function minute() {
      await act(async () => { await jest.advanceTimersByTimeAsync(60000); });
    }

    await act(async () => { render(<SettingsFieldGroup {...baseProps} appVersionLabel="Version 4.1.0 (28) · QA deadbeef" />); });
    expect(screen.getByTestId('settings-app-version').textContent).toContain('QA deadbeef');
    expect(status()).toBe('À jour avec master');
    expect(fetch).toHaveBeenCalledWith('http://localhost:8082/__noctalia/qa-master', expect.objectContaining({ credentials: 'omit' }));
    await minute();
    expect(status()).toBe('À jour avec master (+1 en QA)');
    act(() => appStateHandler?.('background'));
    await minute();
    expect(fetch).toHaveBeenCalledTimes(2);
    await act(async () => { appStateHandler?.('active'); });
    expect(status()).toBe('1 commit de retard sur master');
    await minute();
    expect(status()).toBe('3 commits de retard sur master');
    await minute();
    expect(status()).toBe('Statut de master inconnu');
    await minute();
    expect(status()).toBe('Statut de master inconnu');
    cleanup();
    await minute();
    expect(fetch).toHaveBeenCalledTimes(6);
  });

  it('opens the theme sheet and persists the selected option', () => {
    render(<SettingsFieldGroup {...baseProps} />);

    fireEvent.click(screen.getByTestId('settings-theme-choice'));
    expect(screen.getByTestId('settings-theme-choice.sheet')).toBeTruthy();
    fireEvent.click(screen.getByTestId('settings-theme-choice.option.other'));

    expect(selectTheme).toHaveBeenCalledWith('other');
  });

  it('consumes Android hardware back while closing an open preference sheet', async () => {
    render(<SettingsFieldGroup {...baseProps} />);

    fireEvent.click(screen.getByTestId('settings-theme-choice'));
    expect(BackHandler.addEventListener).toHaveBeenCalledWith(
      'hardwareBackPress',
      expect.any(Function)
    );

    act(() => {
      expect(hardwareBackHandler?.({
        timeStamp: 0,
        type: 'hardwareBackPress',
      } as HardwareBackEvent)).toBe(true);
    });

    expect(screen.queryByTestId('settings-theme-choice.sheet')).toBeNull();
    await waitFor(() => expect(hardwareBackHandler).toBeUndefined());
  });

  it('forwards reminder changes and keeps the reminder time visible', () => {
    notificationsUnsupported = false;
    weekdayEnabled = true;

    render(<SettingsFieldGroup {...baseProps} />);

    expect(screen.getByTestId('settings-notifications-weekday-time').textContent).toContain('07:00');
    fireEvent.click(screen.getByTestId('settings-notifications-reminder-toggle'));
    expect(toggleWeekday).toHaveBeenCalledWith(false);
  });

  it('keeps weekday reminders off when only the weekend is active', () => {
    notificationsUnsupported = false;
    notificationsHasPermissions = true;
    weekendEnabled = true;
    const { rerender } = render(<SettingsFieldGroup {...baseProps} />);
    const weekdays = screen.getByTestId('settings-notifications-reminder-toggle');
    const weekend = screen.getByTestId('settings-notifications-weekend-toggle');
    expect(weekdays.getAttribute('aria-checked')).toBe('false');
    expect(weekend.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('text.settings.nextReminder')).toBeTruthy();
    fireEvent.click(weekend);
    expect(toggleWeekend).toHaveBeenCalledWith(false);
    expect(toggleWeekday).not.toHaveBeenCalled();
    weekendEnabled = false;
    rerender(<SettingsFieldGroup {...baseProps} />);
    expect(weekdays.getAttribute('aria-checked')).toBe('false');
    expect(screen.queryByTestId('text.settings.nextReminder')).toBeNull();
  });

  it('exposes weekend reminders, the next reminder hint and the test button', () => {
    notificationsUnsupported = false;
    notificationsHasPermissions = true;
    weekdayEnabled = true;

    const { rerender } = render(<SettingsFieldGroup {...baseProps} />);

    expect(screen.queryByTestId('settings-notifications-weekend-time')).toBeNull();
    expect(screen.getByText('· 10:00')).toBeTruthy();
    expect(screen.getByTestId('text.settings.nextReminder').textContent).toBe('notifications.next');
    fireEvent.click(screen.getByTestId('settings-notifications-weekend-toggle'));
    expect(toggleWeekend).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByTestId('settings-notifications-send-test'));
    expect(sendTestNotification).toHaveBeenCalledTimes(1);

    weekendEnabled = true;
    rerender(<SettingsFieldGroup {...baseProps} />);
    expect(screen.getByTestId('settings-notifications-weekend-time').textContent).toContain('10:00');
  });

  it('shows the accessible notification warning only after a denied permission is loaded', () => {
    notificationsUnsupported = false;

    const { rerender } = render(<SettingsFieldGroup {...baseProps} />);

    const warning = screen.getByTestId('text.settings.notificationsPermissionWarning');
    expect(warning.textContent).toBe('notifications.warning.permissions');
    expect(warning.parentElement?.getAttribute('role')).toBe('alert');

    notificationsHasPermissions = true;
    rerender(<SettingsFieldGroup {...baseProps} />);
    expect(screen.queryByTestId('text.settings.notificationsPermissionWarning')).toBeNull();

    notificationsHasPermissions = false;
    notificationsLoading = true;
    rerender(<SettingsFieldGroup {...baseProps} />);
    expect(screen.queryByTestId('text.settings.notificationsPermissionWarning')).toBeNull();
  });

  it('opens the Noctalia Plus flow from the compact promo card', () => {
    render(<SettingsFieldGroup {...baseProps} />);

    fireEvent.click(screen.getByTestId('settings-section-subscription'));
    expect(openSubscription).toHaveBeenCalledTimes(1);
  });

  it('shows the current Journal view and sends Compact to the shared preference', async () => {
    render(<SettingsFieldGroup {...baseProps} />);

    expect(screen.getByTestId('settings-theme-choice')).toBeTruthy();
    expect(screen.getByTestId('settings-language-choice')).toBeTruthy();
    const row = screen.getByTestId('settings-journal-layout-choice');
    expect(row.textContent).toContain('layout.cards');
    fireEvent.click(row);
    expect(screen.getByTestId('settings-journal-layout-choice.option.cards')).toBeTruthy();
    fireEvent.click(screen.getByTestId('settings-journal-layout-choice.option.compact'));
    expect(selectJournalLayout).toHaveBeenCalledWith('compact');
    await waitFor(() => expect(screen.queryByTestId('settings-journal-layout-choice.sheet')).toBeNull());
  });
});
