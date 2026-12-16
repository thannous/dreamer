import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getExpoPublicEnvValue } from './env';

type AppVersionOptions = {
  prefix?: string;
};

const getBuildNumber = () => {
  if (Application.nativeBuildVersion) {
    return Application.nativeBuildVersion;
  }

  const config = Constants?.expoConfig;
  const iosBuild = config?.ios?.buildNumber;
  const androidBuild = config?.android?.versionCode;

  if (Platform.OS === 'ios') {
    return iosBuild ?? null;
  }

  if (Platform.OS === 'android') {
    return androidBuild ?? null;
  }

  return iosBuild ?? androidBuild ?? null;
};

export function getQaRevision() {
  const revision = getExpoPublicEnvValue('EXPO_PUBLIC_NOCTALIA_QA_REVISION');
  return __DEV__ && revision && /^[a-f0-9]{8,40}$/.test(revision) ? revision : null;
}

/** Store version, without a build number or QA label. */
export const getAppVersion = () => Application.nativeApplicationVersion ?? Constants?.expoConfig?.version ?? null;

export const getAppVersionString = (options: AppVersionOptions = {}) => {
  const version = getAppVersion();
  if (!version) {
    return null;
  }

  const buildNumber = getBuildNumber();
  const buildLabel = buildNumber == null ? '' : ` (${buildNumber})`;
  const prefix = options.prefix ?? '';
  const qaRevision = getQaRevision();
  const qaLabel = qaRevision ? ` · QA ${qaRevision}` : '';

  return `${prefix}${version}${buildLabel}${qaLabel}`;
};
