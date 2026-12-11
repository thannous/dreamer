import Constants from 'expo-constants';
import { Platform } from 'react-native';

export type Comparison = { ahead: number; behind: number };

// This is a dev-server probe, including in QA Mock. It must never use the
// application backend, session headers, cookies or authenticated retries.
export async function checkMaster(revision: string, signal: AbortSignal): Promise<Comparison> {
  if (!__DEV__) throw new Error('No development server');
  const path = '/__noctalia/qa-master';
  const url = Platform.OS === 'web' ? path : new URL(path, Constants.manifest2?.launchAsset.url).href;
  const response = await fetch(url, { signal, credentials: 'omit' });
  if (!response.ok) throw new Error('Master unavailable');
  const data = await response.json();
  // A phone left open while Metro restarted may still be showing the previous bundle.
  if (data?.revision !== revision || !Number.isSafeInteger(data.behind) || data.behind < 0
    || !Number.isSafeInteger(data.ahead) || data.ahead < 0) throw new Error('Invalid comparison');
  return data;
}
