import { reloadAppAsync } from 'expo';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getExpoPublicEnvValue } from './env';
import { setQaStartupEnvironment, type QaEnvironment } from './qaEnvironment';

const storageKey = 'noctalia-dreamer-qa-environment';
const extra = Constants.expoConfig?.extra;
const realApiUrl = getExpoPublicEnvValue('EXPO_PUBLIC_API_URL') || extra?.apiUrl;
const realSupabaseUrl = getExpoPublicEnvValue('EXPO_PUBLIC_SUPABASE_URL') || extra?.supabaseUrl;
const realSupabaseKey = getExpoPublicEnvValue('EXPO_PUBLIC_SUPABASE_ANON_KEY') || extra?.supabaseAnonKey;

export const canSelectQaEnvironment = __DEV__
  && extra?.eas?.projectId === 'noctalia-qa-local'
  && Boolean(realApiUrl && realSupabaseUrl && realSupabaseKey)
  && (Platform.OS !== 'web' || typeof window !== 'undefined');

const profileEnvironment: QaEnvironment =
  process.env.EXPO_PUBLIC_MOCK_MODE?.toLowerCase() === 'true' ? 'mock' : 'real';

function nativeStorage() {
  // Load SQLite only for the native QA build that uses the selector.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('expo-sqlite/kv-store') as typeof import('expo-sqlite/kv-store')).default;
}

function readPreference() {
  return Platform.OS === 'web' ? window.localStorage.getItem(storageKey) : nativeStorage().getItemSync(storageKey);
}

function writePreference(value: QaEnvironment | null) {
  if (Platform.OS === 'web') {
    if (value) window.localStorage.setItem(storageKey, value);
    else window.localStorage.removeItem(storageKey);
  } else {
    const storage = nativeStorage();
    if (value) storage.setItemSync(storageKey, value);
    else storage.removeItemSync(storageKey);
  }
}

function restoreEnvironment(): QaEnvironment {
  try {
    const value = readPreference();
    return value === 'real' || value === 'mock' ? value : profileEnvironment;
  } catch {
    // If a saved choice cannot be read, QA starts with the simulated services.
    return 'mock';
  }
}

export const currentQaEnvironment = canSelectQaEnvironment ? restoreEnvironment() : profileEnvironment;

// index.ts imports this before any module that selects an auth, journal or AI adapter.
if (canSelectQaEnvironment) setQaStartupEnvironment(currentQaEnvironment);

export async function switchQaEnvironment(environment: QaEnvironment) {
  if (!canSelectQaEnvironment || environment === currentQaEnvironment) return;
  const previous = readPreference();
  writePreference(environment);
  try {
    if (Platform.OS === 'web') window.location.reload();
    else await reloadAppAsync('Noctalia QA environment');
  } catch (error) {
    writePreference(previous === 'real' || previous === 'mock' ? previous : null);
    throw error;
  }
}
