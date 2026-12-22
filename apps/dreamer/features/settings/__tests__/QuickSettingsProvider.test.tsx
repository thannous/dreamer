/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { QuickSettingsProvider } from '../QuickSettingsProvider';
import { Platform } from 'react-native';
import { openContactMail } from '@/apps/dreamer/core/lib/contact';
import { openStoreReviewPage } from '@/apps/dreamer/core/lib/storeReview';
import { useQuickSettings } from '@/apps/dreamer/features/settings/QuickSettingsContext';

let mockPath = '/journal';
let mockUser: any = null;
let mockAuthLoading = false;
let mockPlusActive = false;
let mockSubscriptionLoading = false;
let mockReduced = false;
let mockDrawerKeepsContent = false;
let mockHardwareBack: (() => boolean) | undefined;
const mockPush = jest.fn();
const mockThemeSelect = jest.fn();
const mockLanguageSelect = jest.fn();
const mockLayoutSelect = jest.fn();
const mockPreloadLayout = jest.fn();
jest.mock('@/apps/dreamer/core/lib/contact', () => ({ CONTACT_EMAIL: 'team@example.test', openContactMail: jest.fn() }));
jest.mock('@/apps/dreamer/core/lib/storeReview', () => ({ openStoreReviewPage: jest.fn(async () => true) }));
jest.mock('expo-router', () => ({ router: { push: (...args: any[]) => mockPush(...args) }, usePathname: () => mockPath }));
jest.mock('react-native', () => {
  const React = require('react');
  const element = (tag: string) => function MockNativeElement({ children, onPress, testID, accessibilityLabel, accessibilityRole, accessibilityState, disabled }: any) { return React.createElement(tag, {
    onClick: onPress, 'data-testid': testID, 'aria-label': accessibilityLabel, role: accessibilityRole, disabled,
    'aria-checked': accessibilityState?.checked,
  }, children); };
  return { View: element('div'), ScrollView: element('div'), Text: element('span'), Pressable: element('button'),
    Modal: ({ children, onRequestClose }: any) => <div role="dialog" onKeyDown={onRequestClose}>{children}</div>,
    Platform: { OS: 'web' }, Keyboard: { dismiss: jest.fn() }, useWindowDimensions: () => ({ width: 390 }),
    BackHandler: { addEventListener: (_: string, fn: () => boolean) => { mockHardwareBack = fn; return { remove: jest.fn() }; } },
  };
});
jest.mock('react-native-gesture-handler', () => ({ Pressable: require('react-native').Pressable }));
// The real drawer keeps its content mounted while closed; most tests only need it gone.
jest.mock('react-native-drawer-layout', () => ({ Drawer: ({ open, renderDrawerContent }: any) => mockDrawerKeepsContent
  ? require('react').createElement('div', { hidden: !open }, renderDrawerContent())
  : open ? renderDrawerContent() : null }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => mockReduced }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 24 }) }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser, loading: mockAuthLoading }) }));
jest.mock('@/shared/subscription/useSubscription', () => ({ useSubscription: () => ({ isActive: mockPlusActive, loading: mockSubscriptionLoading }) }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'light' }) }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({ text: {}, screen: {}, action: {} }) }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/apps/dreamer/features/journal/useJournalLayoutPreference', () => ({ preloadJournalLayoutPreference: () => mockPreloadLayout() }));
jest.mock('../useSettingsPreferences', () => {
  const preference = (values: string[], select: (...args: any[]) => any) => ({
    title: values[0], currentLabel: values[0], select,
    options: values.map((value, i) => ({ value, label: value, current: i === 0 })),
  });
  return {
    useThemeSettingsPreference: () => preference(['light', 'dark'], mockThemeSelect),
    useLanguageSettingsPreference: () => preference(['auto', 'fr'], mockLanguageSelect),
    useJournalLayoutSettingsPreference: () => preference(['cards', 'compact'], mockLayoutSelect),
  };
});
function Page() {
  const open = useQuickSettings();
  return <><button onClick={open}>Open quick settings</button><input aria-label="Search" defaultValue="garden" /></>;
}
afterEach(() => { cleanup(); jest.clearAllMocks(); mockPath = '/journal'; mockReduced = false; mockDrawerKeepsContent = false; mockUser = null; mockAuthLoading = false; mockPlusActive = false; mockSubscriptionLoading = false; });

describe('voluntary feedback', () => {
  afterEach(() => jest.restoreAllMocks());

  it.each(['ios', 'web'] as const)('does not present a custom rating prompt on %s', (os) => {
    jest.replaceProperty(Platform, 'OS', os);
    render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
    fireEvent.click(screen.getByText('Open quick settings'));
    expect(screen.queryByTestId('quick-settings.feedback')).toBeNull();
  });

  function showFeedback() {
    jest.replaceProperty(Platform, 'OS', 'android');
    const app = render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByText('Open quick settings'));
    fireEvent.click(screen.getByTestId('quick-settings.feedback'));
    expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(2);
    return app;
  }

  it('lets anyone reach Play directly, retry a failed launch and avoid duplicate launches', async () => {
    jest.mocked(openStoreReviewPage).mockResolvedValueOnce(false);
    showFeedback();
    const play = screen.getByRole('link', { name: /settings.feedback.play.*settings.feedback.public/ });
    await act(async () => { fireEvent.click(play); });
    expect(screen.getByRole('alert').textContent).toBe('settings.feedback.unavailable');
    await act(async () => { fireEvent.click(play); fireEvent.click(play); });
    expect(openStoreReviewPage).toHaveBeenCalledTimes(2);
    expect(openContactMail).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('opens a private email with no journal, account or rating attached', () => {
    showFeedback();
    fireEvent.click(screen.getByRole('link', { name: /settings.feedback.private/ }));
    expect(openContactMail).toHaveBeenCalledWith({
      unavailableTitle: 'settings.legal.contact', unavailableMessage: 'contact.mail_unavailable',
    });
    expect(openStoreReviewPage).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('can be dismissed without choosing a destination or losing the current page', () => {
    mockReduced = true;
    showFeedback();
    const input = screen.getByRole('textbox');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('textbox')).toBe(input);
    expect(openStoreReviewPage).not.toHaveBeenCalled();
    expect(openContactMail).not.toHaveBeenCalled();
  });

  it('stays dismissed when navigation leaves and returns to the original page', () => {
    const app = showFeedback();
    for (const path of ['/capture', '/journal']) {
      mockPath = path;
      app.rerender(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
      expect(screen.queryByRole('dialog')).toBeNull();
    }
  });
});

it.each([false, true])('closes with Android Back without remounting the page (reduced motion=%s)', (reduced) => {
  mockReduced = reduced;
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  const input = screen.getByRole('textbox');
  fireEvent.click(screen.getByText('Open quick settings'));
  expect(screen.getByTestId('quick-settings.drawer')).toBeTruthy();
  act(() => { expect(mockHardwareBack?.()).toBe(true); });
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
  expect(screen.getByRole('textbox')).toBe(input);
  expect((input as HTMLInputElement).value).toBe('garden');
});
it.each([false, true])('keeps preference changes open and closes before full settings (reduced motion=%s)', async (reduced: boolean) => {
  mockReduced = reduced;
  const view = render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  for (const id of ['quick-settings.theme.dark', 'quick-settings.journal.compact', 'quick-settings.language', 'quick-settings.language.fr']) {
    await act(async () => { fireEvent.click(screen.getByTestId(id)); });
    view.rerender(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
    expect(screen.getByTestId('quick-settings.drawer')).toBeTruthy();
    expect(mockPush).not.toHaveBeenCalled();
  }
  expect(mockThemeSelect).toHaveBeenCalledWith('dark');
  expect(mockLayoutSelect).toHaveBeenCalledWith('compact');
  expect(mockLanguageSelect).toHaveBeenCalledWith('fr');
  fireEvent.click(screen.getByTestId('quick-settings.all'));
  expect(mockPush).toHaveBeenCalledWith('/settings');
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
});
it.each([false, true])('closes explicitly with the close button (reduced motion=%s)', (reduced: boolean) => {
  mockReduced = reduced;
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  fireEvent.click(screen.getByTestId('quick-settings.close'));
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
});
it('reopens at its top with the language list folded, though the drawer keeps its content mounted', () => {
  // A drawer reopened where it was scrolled hides its close button under the iOS status bar.
  mockDrawerKeepsContent = true;
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  const first = screen.getByTestId('quick-settings.drawer');
  fireEvent.click(screen.getByTestId('quick-settings.language'));
  expect(screen.getByTestId('quick-settings.language.fr')).toBeTruthy();
  fireEvent.click(screen.getByTestId('quick-settings.close'));
  fireEvent.click(screen.getByText('Open quick settings'));
  expect(screen.getByTestId('quick-settings.drawer')).not.toBe(first);
  expect(screen.queryByTestId('quick-settings.language.fr')).toBeNull();
});
it('builds its content at the first opening only, with the saved layout already read', () => {
  mockDrawerKeepsContent = true;
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
  expect(mockPreloadLayout).toHaveBeenCalledTimes(1);
  // Complete in the commit of the tap, and kept for the closing slide.
  fireEvent.click(screen.getByText('Open quick settings'));
  const drawer = screen.getByTestId('quick-settings.drawer');
  expect(screen.getByTestId('quick-settings.journal.compact')).toBeTruthy();
  fireEvent.click(screen.getByTestId('quick-settings.close'));
  expect(screen.getByTestId('quick-settings.drawer')).toBe(drawer);
});
it('dismisses with Escape and when navigation changes', () => {
  const view = render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
  fireEvent.click(screen.getByText('Open quick settings'));
  mockPath = '/settings';
  view.rerender(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
});


it('shows a guest profile and opens the existing sign-in sheet directly', () => {
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  expect(screen.getByText('settings.account.status.guest')).toBeTruthy();
  fireEvent.click(screen.getByTestId('quick-settings.signin'));
  expect(mockPush).toHaveBeenCalledWith('/settings?section=account&auth=signin');
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
});
it.each([
  [{ full_name: '  Camille Martin  ' }, 'Camille Martin'],
  [{ name: 'Camille' }, 'Camille'],
  [{ display_name: 'Cam' }, 'Cam'],
  [{ full_name: 42, name: ' ' }, 'camille'],
])('shows the authenticated name with safe email fallback (%j)', (metadata, expected) => {
  mockUser = { email: 'camille@example.test', user_metadata: metadata };
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  expect(screen.getByTestId('quick-settings.name').textContent).toBe(expected);
  // The web shortens a long address in the middle, so it spans several text runs; the
  // whole address must still read in order.
  expect(screen.getByTestId('quick-settings.email').textContent).toBe('camille@example.test');
  expect(screen.queryByTestId('quick-settings.signin')).toBeNull();
  fireEvent.click(screen.getByTestId('quick-settings.profile'));
  expect(mockPush).toHaveBeenCalledWith('/settings?section=account');
});
it.each([false, true])('opens the existing subscription surface with the correct member label (Plus=%s)', (active) => {
  mockUser = { email: 'camille@example.test' };
  mockPlusActive = active;
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  expect(screen.getByText(active ? 'settings.quick.subscription' : 'settings.quick.upgrade')).toBeTruthy();
  if (active) expect(screen.queryByText('settings.quick.upgrade')).toBeNull();
  fireEvent.click(screen.getByTestId('quick-settings.plus'));
  expect(mockPush).toHaveBeenCalledWith({ pathname: '/paywall', params: { trigger: 'settings' } });
  expect(screen.queryByTestId('quick-settings.drawer')).toBeNull();
});
it('disables account and upgrade actions while identity and entitlement are loading', () => {
  mockAuthLoading = true;
  mockSubscriptionLoading = true;
  render(<QuickSettingsProvider><Page /></QuickSettingsProvider>);
  fireEvent.click(screen.getByText('Open quick settings'));
  fireEvent.click(screen.getByTestId('quick-settings.signin'));
  fireEvent.click(screen.getByTestId('quick-settings.plus'));
  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.getByText('settings.quick.loading')).toBeTruthy();
});
