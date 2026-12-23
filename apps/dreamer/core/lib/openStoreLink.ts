import { Linking } from 'react-native';

export async function openStoreLink(url: string): Promise<void> {
  await Linking.openURL(url);
}
