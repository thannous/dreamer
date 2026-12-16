import { nativeApplicationVersion } from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

export function supportsDreamFilms(version: string | null | undefined): boolean {
  if (!version || !/^\d+\.\d+(?:\.\d+)?$/.test(version)) return false;
  const [major, minor] = version.split('.').map(Number);
  return major > 4 || (major === 4 && minor >= 2);
}

export function dreamFilmsAvailable(): boolean {
  if (__DEV__) return true;
  // An OTA can update the Expo config while the installed app is still 4.1.
  return supportsDreamFilms(Platform.OS === 'web' ? Constants.expoConfig?.version : nativeApplicationVersion);
}
