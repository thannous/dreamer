import { openBrowserAsync } from 'expo-web-browser';
import { Linking } from 'react-native';

export async function openStoreLink(url: string): Promise<void> {
  try {
    // Target Play explicitly on phones with several marketplaces installed.
    await openBrowserAsync(url, { browserPackage: 'com.android.vending', createTask: false });
  } catch {
    await Linking.openURL(url);
  }
}
