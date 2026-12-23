import { registerTaskAsync } from 'expo-notifications';
import { Linking, Platform } from 'react-native';
import { openStoreLink } from '../lib/openStoreLink';
import '../lib/storeReview';
import { registerDreamCaptureBackgroundTask } from '../notifications/dreamTask';

// Both modules try to load a native pod as soon as they are imported.
jest.mock('expo-task-manager', () => {
  throw new Error('Dreamer iOS cannot load ExpoTaskManager');
});
jest.mock('expo-web-browser', () => {
  throw new Error('Dreamer iOS cannot load ExpoWebBrowser');
});
jest.mock('expo-notifications', () => ({ registerTaskAsync: jest.fn() }));
jest.mock('../notifications/dreamInbox', () => ({}));
jest.mock('expo-store-review', () => ({}));
jest.mock('@react-native-async-storage/async-storage', () => ({}));

describe('Dreamer on iOS', () => {
  beforeEach(() => {
    jest.replaceProperty(Platform, 'OS', 'ios');
  });
  afterEach(() => jest.restoreAllMocks());

  it('leaves reminder replies to the regular notification listener', async () => {
    await registerDreamCaptureBackgroundTask();
    expect(registerTaskAsync).not.toHaveBeenCalled();
  });

  it('opens the App Store through the system URL handler', async () => {
    const openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    const url = 'https://apps.apple.com/app/id6805876363?action=write-review';
    await openStoreLink(url);
    expect(openURL).toHaveBeenCalledWith(url);
  });
});
