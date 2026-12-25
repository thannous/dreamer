import type { ConfigContext, ExpoConfig } from 'expo/config';

import mobileVersions from './release/mobile-versions.json';

const LUCID_APP_VERSION = mobileVersions.apps.lucid.version;
const LUCID_EAS_PROJECT_ID = 'd210576f-5dc4-4f7a-a5e1-a407c209c3a2';
const LUCID_MICROPHONE_PERMISSION =
  'Noctalia Lucid records a morning dream note on this device after you tap Speak. Audio stays local and is never uploaded or transcribed automatically.';

export const DREAMER_QA_BUILD_ENV = 'NOCTALIA_DREAMER_QA_BUILD';
export const DREAMER_QA_ANDROID_PACKAGE = 'com.tanuki75.noctalia.qa';
export const DREAMER_QA_IOS_BUNDLE_IDENTIFIER = 'com.tanuki75.noctalia.qa';
export const DREAMER_QA_APP_NAME = 'Noctalia QA';
export const DREAMER_QA_SCHEME = 'noctalia-qa';
/**
 * expo-observe refuses to start without an EAS project id, and expo-image starts it on
 * import, so a QA package without one stopped at launch. It gets an id of its own, not the
 * store app's, and its reports go to a closed port on the device.
 */
export const DREAMER_QA_OBSERVE = Object.freeze({
  projectId: 'noctalia-qa-local',
  endpointUrl: 'https://127.0.0.1:9/',
});
const APP_ATTEST_ENTITLEMENT = 'com.apple.developer.devicecheck.appattest-environment';
const APP_STORE_PROFILES = new Set(['release', 'production', 'ai-internal', 'lucid-production']);

function withIosAppAttestEnvironment(baseExpo: ExpoConfig): ExpoConfig {
  // App Store/TestFlight builds use Apple's production App Attest service.
  // Internal ad hoc builds (including release-smoke) use development.
  const environment = APP_STORE_PROFILES.has(process.env.EAS_BUILD_PROFILE ?? '')
    ? 'production' : 'development';
  if (baseExpo.ios?.entitlements?.[APP_ATTEST_ENTITLEMENT] === environment) return baseExpo;
  return {
    ...baseExpo,
    ios: {
      ...baseExpo.ios,
      entitlements: { ...baseExpo.ios?.entitlements, [APP_ATTEST_ENTITLEMENT]: environment },
    },
  };
}

function isLucidNativeMarker(value: string | undefined): boolean {
  if (value === undefined || value === '' || value === 'noctalia') return false;
  if (value === 'lucid') return true;
  throw new Error(`[app.config] Unsupported NOCTALIA_APP_VARIANT: ${value}`);
}

function isLucidPublicMarker(value: string | undefined): boolean {
  if (value === undefined || value === '' || value === 'noctalia') return false;
  if (value === 'lucid' || value === 'lucid-trainer') return true;
  throw new Error(`[app.config] Unsupported EXPO_PUBLIC_APP_VARIANT: ${value}`);
}

function resolveLucidBuildEnabled(): boolean {
  const nativeMarker = process.env.NOCTALIA_APP_VARIANT;
  const publicMarker = process.env.EXPO_PUBLIC_APP_VARIANT;
  const nativeLucid = isLucidNativeMarker(nativeMarker);
  const publicLucid = isLucidPublicMarker(publicMarker);

  if (nativeLucid !== publicLucid) {
    throw new Error(
      '[app.config] Partial Lucid Trainer configuration: ' +
        'NOCTALIA_APP_VARIANT and EXPO_PUBLIC_APP_VARIANT must both select Lucid ' +
        `(received native=${nativeMarker ?? '<unset>'}, public=${publicMarker ?? '<unset>'}).`
    );
  }

  return nativeLucid;
}

export function parseDreamerQaBuildMarker(value: string | undefined): boolean {
  if (value === undefined || value === '' || value === '0') return false;
  if (value === '1') return true;
  throw new Error(
    `[app.config] Unsupported ${DREAMER_QA_BUILD_ENV}: ${value}. Expected unset, 0, or 1.`
  );
}

export function resolveDreamerQaBuildEnabled(
  env: NodeJS.ProcessEnv = process.env
): boolean {
  return parseDreamerQaBuildMarker(env[DREAMER_QA_BUILD_ENV]);
}

export function createDreamerQaExpoConfig(
  baseExpo: ExpoConfig,
  env: Record<string, string | undefined> = process.env
): ExpoConfig {
  // This separate QA package must never inherit the production fallback when
  // its backend overrides are absent. Normal app builds keep their own config.
  const qaApiUrl = env.EXPO_PUBLIC_API_URL?.trim() || 'https://127.0.0.1:9';
  const qaSupabaseUrl = env.EXPO_PUBLIC_SUPABASE_URL?.trim() || 'https://127.0.0.1:9';
  const qaAnonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() || undefined;
  const nativeQaAudio = env.EXPO_PUBLIC_NATIVE_QA_AUDIO === 'true';
  if (nativeQaAudio) {
    if (env.EAS_BUILD === 'true') throw new Error('[app.config] Native QA audio is local-only; EAS builds are refused.');
    if (!qaAnonKey) throw new Error('[app.config] Native QA backend requires its local public key.');
    for (const [key, value] of [
      ['EXPO_PUBLIC_API_URL', qaApiUrl], ['EXPO_PUBLIC_SUPABASE_URL', qaSupabaseUrl],
    ]) {
      const url = new URL(value);
      if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]', '10.0.2.2'].includes(url.hostname)
        || url.username || url.password) throw new Error(`[app.config] Native QA audio requires a loopback ${key}.`);
    }
  }
  return {
    ...baseExpo,
    name: DREAMER_QA_APP_NAME,
    scheme: DREAMER_QA_SCHEME,
    ios: {
      ...baseExpo.ios,
      bundleIdentifier: DREAMER_QA_IOS_BUNDLE_IDENTIFIER,
      associatedDomains: [],
      infoPlist: { ...baseExpo.ios?.infoPlist, NSAppTransportSecurity: {
        ...baseExpo.ios?.infoPlist?.NSAppTransportSecurity, NSAllowsLocalNetworking: true,
      } },
    },
    android: {
      ...baseExpo.android,
      package: DREAMER_QA_ANDROID_PACKAGE,
      intentFilters: [],
    },
    extra: {
      ...baseExpo.extra,
      nativeQaAudio,
      apiUrl: qaApiUrl,
      supabaseUrl: qaSupabaseUrl,
      supabaseAnonKey: qaAnonKey,
      ...(nativeQaAudio ? {
        supabaseFunctionJwt: qaAnonKey,
        revenuecatAndroidKey: '', revenuecatIosKey: '', revenuecatWebKey: '',
      } : {}),
      eas: {
        projectId: DREAMER_QA_OBSERVE.projectId,
        observe: { endpointUrl: DREAMER_QA_OBSERVE.endpointUrl },
      },
    },
    // A local QA Release must execute its embedded, identified JS bundle.
    updates: { enabled: false },
    plugins: nativeQaAudio ? baseExpo.plugins?.map(plugin => {
      if (!Array.isArray(plugin) || plugin[0] !== 'expo-build-properties') return plugin;
      const options = plugin[1] ?? {};
      return [plugin[0], { ...options, android: { ...options.android, usesCleartextTraffic: true } }];
    }) : baseExpo.plugins,
  };
}

function assertDreamerQaLucidConflict(
  qaEnabled: boolean,
  lucidEnabled: boolean
): void {
  if (qaEnabled && lucidEnabled) {
    throw new Error(
      '[app.config] Dreamer QA build cannot be combined with Lucid Trainer.'
    );
  }
}

function resolveLucidGooglePlugin(): NonNullable<ExpoConfig['plugins']> {
  const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim();
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim();

  if (Boolean(webClientId) !== Boolean(iosClientId)) {
    throw new Error(
      '[app.config] Partial Lucid Trainer Google configuration: ' +
        'EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID and EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ' +
        'must either both be configured or both be omitted.'
    );
  }

  if (!webClientId || !iosClientId) return [];

  const match = iosClientId.match(/^(.+)\.apps\.googleusercontent\.com$/);
  if (!match?.[1]) {
    throw new Error(
      '[app.config] Invalid EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID for Lucid Trainer.'
    );
  }

  return [
    [
      '@react-native-google-signin/google-signin',
      { iosUrlScheme: `com.googleusercontent.apps.${match[1]}` },
    ],
  ];
}

function createLucidExpoConfig(baseExpo: ExpoConfig): ExpoConfig {
  const lucidIcon = './assets/lucid/images/lucid-trainer-icon.png';
  const companionPlugins = (baseExpo.plugins ?? []).filter((plugin) => {
    const name = Array.isArray(plugin) ? plugin[0] : plugin;
    return (
      name !== 'expo-router' &&
      name !== 'expo-audio' &&
      name !== 'expo-secure-store' &&
      name !== 'expo-image-picker' &&
      name !== 'expo-notifications' &&
      name !== 'expo-splash-screen' &&
      name !== 'expo-speech-recognition' &&
      name !== '@react-native-google-signin/google-signin' &&
      name !== './plugins/withDisableNotificationsBootActions' &&
      name !== './plugins/withAndroidR8Optimization' &&
      name !== './plugins/withDreamerIosSizeOptimization' &&
      name !== 'expo-app-intents' &&
      name !== './plugins/withAppIntentsLocalizations' &&
      // The widgets open Dreamer's capture, journal and sleep sounds.
      name !== './plugins/withSwiftWidgets' &&
      name !== './plugins/withWidgetPrivacyManifest' &&
      name !== './plugins/withWidgetGalleryStrings'
    );
  });
  const lucidGooglePlugins = resolveLucidGooglePlugin();
  const lucidCueSounds = [
    './assets/lucid/audio/lucid_cue_chime_very_low.wav',
    './assets/lucid/audio/lucid_cue_chime_low.wav',
    './assets/lucid/audio/lucid_cue_chime.wav',
    './assets/lucid/audio/lucid_cue_rain_very_low.wav',
    './assets/lucid/audio/lucid_cue_rain_low.wav',
    './assets/lucid/audio/lucid_cue_rain.wav',
    './assets/lucid/audio/lucid_cue_ocean_very_low.wav',
    './assets/lucid/audio/lucid_cue_ocean_low.wav',
    './assets/lucid/audio/lucid_cue_ocean.wav',
    './assets/lucid/audio/lucid_cue_brown_noise_very_low.wav',
    './assets/lucid/audio/lucid_cue_brown_noise_low.wav',
    './assets/lucid/audio/lucid_cue_brown_noise.wav',
  ];
  const {
    NSMicrophoneUsageDescription: _microphoneUsageDescription,
    NSSpeechRecognitionUsageDescription: _speechRecognitionUsageDescription,
    NSCameraUsageDescription: _cameraUsageDescription,
    NSPhotoLibraryUsageDescription: _photoLibraryUsageDescription,
    ...lucidInfoPlist
  } = baseExpo.ios?.infoPlist ?? {};
  const {
    [APP_ATTEST_ENTITLEMENT]: _appAttestEnvironment,
    ...lucidEntitlements
  } = baseExpo.ios?.entitlements ?? {};
  // The Siri action "Note a dream" writes to the journal, which Lucid does not have:
  // its build leaves out the app-target Swift in app-intents/.
  const { inlineModules: _inlineModules, ...lucidExperiments } = baseExpo.experiments ?? {};

  return {
    ...baseExpo,
    name: 'Noctalia Lucid',
    slug: 'noctalia-lucid-trainer',
    scheme: 'noctalia-lucid',
    icon: lucidIcon,
    // The companion is a new store application: it starts its own version
    // line instead of inheriting Noctalia's. EAS (appVersionSource=remote)
    // owns the build numbers after the first build.
    version: LUCID_APP_VERSION,
    runtimeVersion: LUCID_APP_VERSION,
    ios: {
      ...baseExpo.ios,
      entitlements: lucidEntitlements,
      bundleIdentifier: 'com.tanuki75.noctalia.lucid',
      buildNumber: '1',
      associatedDomains: ['applinks:lucid.noctalia.app'],
      infoPlist: {
        ...lucidInfoPlist,
        CADisableMinimumFrameDurationOnPhone: true,
        LSApplicationQueriesSchemes: ['noctalia'],
        NSMicrophoneUsageDescription: LUCID_MICROPHONE_PERMISSION,
        // v1 ships without the Apple Health import or its entitlement. The
        // shared HealthKit module still autolinks, so both purpose strings stay
        // present (ITMS-90683) and describe what this version actually does.
        NSHealthShareUsageDescription:
          'Noctalia Lucid does not read Apple Health data in this version.',
        NSHealthUpdateUsageDescription: 'Noctalia Lucid never writes or changes data in Apple Health.',
      },
    },
    android: {
      ...baseExpo.android,
      package: 'com.tanuki75.noctalia.lucid',
      versionCode: 1,
      adaptiveIcon: {
        backgroundColor: '#201131',
        foregroundImage: lucidIcon,
      },
      intentFilters: [
        {
          action: 'VIEW',
          autoVerify: true,
          data: [{ scheme: 'https', host: 'lucid.noctalia.app', pathPrefix: '/' }],
          category: ['BROWSABLE', 'DEFAULT'],
        },
      ],
      permissions: [],
      blockedPermissions: [
        ...(baseExpo.android?.blockedPermissions ?? []).filter(
          (permission) => permission !== 'android.permission.RECORD_AUDIO'
        ),
      ],
    },
    web: {
      ...baseExpo.web,
      favicon: lucidIcon,
      name: 'Noctalia Lucid',
      shortName: 'Lucid',
      // The companion does not share Dreamer's journal description.
      description: undefined,
      themeColor: '#070B18',
      backgroundColor: '#070B18',
    },
    plugins: [
      // Only Dreamer was validated with Expo Core and Worklets linked
      // statically after moving the widget extension to SwiftUI.
      ...companionPlugins.map((plugin): typeof plugin => {
        if (!Array.isArray(plugin) || plugin[0] !== 'expo-build-properties') return plugin;
        const options = plugin[1] ?? {};
        return [plugin[0], { ...options, ios: { ...options.ios, usePrecompiledModules: true } }];
      }),
      ['expo-router', { root: './apps/lucid/app' }],
      ['expo-secure-store', { faceIDPermission: false }],
      [
        'expo-image-picker',
        {
          cameraPermission: false,
          photosPermission: false,
          // false also blocks RECORD_AUDIO on Android, which local voice notes need.
          microphonePermission: LUCID_MICROPHONE_PERMISSION,
        },
      ],
      [
        'expo-splash-screen',
        {
          image: lucidIcon,
          imageWidth: 220,
          resizeMode: 'contain',
          backgroundColor: '#201131',
          dark: { backgroundColor: '#201131' },
        },
      ],
      [
        'expo-audio',
        {
          microphonePermission: LUCID_MICROPHONE_PERMISSION,
          enableBackgroundPlayback: true,
        },
      ],
      ['expo-notifications', { sounds: lucidCueSounds }],
      './plugins/withLucidNoctaliaQueries',
      ...lucidGooglePlugins,
      // google-signin still autolinks from package.json without OAuth IDs, so
      // CocoaPods needs these targeted modular headers on every Lucid iOS build.
      './plugins/withLucidGoogleSignInModularHeaders',
    ],
    extra: {
      ...baseExpo.extra,
      eas: { projectId: LUCID_EAS_PROJECT_ID },
      product: 'lucid-trainer',
      // RevenueCat SDK keys identify a concrete store application. The
      // companion must receive its own public keys through its build profile;
      // inheriting Noctalia's app key would bind purchases to the wrong app.
      revenuecatAndroidKey: undefined,
      revenuecatIosKey: undefined,
      revenuecatWebKey: undefined,
    },
    experiments: lucidExperiments,
    updates: undefined,
    // Dreamer's translated permission texts would replace Lucid's own microphone text.
    locales: undefined,
  };
}

export default function resolveExpoConfig({ config }: ConfigContext): ExpoConfig {
  let baseExpo = config as ExpoConfig;
  // Measured with Uniwind and React Compiler: faster cold exports, but a slightly
  // larger Hermes bundle. Keep this experimental transformer a local opt-in;
  // cloud release profiles retain their validated default.
  if (process.env.NOCTALIA_METRO_NOXCTURNAL === '1' && process.env.EAS_BUILD !== 'true') {
    const experiments = { ...baseExpo.experiments, noxcturnalTransformWorker: true };
    baseExpo = { ...baseExpo, experiments };
  }
  const qaEnabled = resolveDreamerQaBuildEnabled();
  if (process.env.EXPO_PUBLIC_NATIVE_QA_AUDIO === 'true' && !qaEnabled) {
    throw new Error('[app.config] Native QA audio requires the separate Dreamer QA bundle.');
  }
  const lucidEnabled = resolveLucidBuildEnabled();
  assertDreamerQaLucidConflict(qaEnabled, lucidEnabled);

  if (lucidEnabled) {
    // Lucid analytics also exchanges an App Attest-backed guest session.
    // Select the entitlement for Lucid's own build profile after removing the
    // Journal entitlement inherited from app.json.
    return withIosAppAttestEnvironment(createLucidExpoConfig(baseExpo));
  }

  if (qaEnabled) {
    return withIosAppAttestEnvironment(createDreamerQaExpoConfig(baseExpo));
  }

  // Some internal builds share the production channel or environment. Only
  // the actual store profile may opt into the counters, never a QA binary.
  if (process.env.EAS_BUILD_PROFILE === 'production' && process.env.EXPO_PUBLIC_FIRST_WEEK_ENABLED === 'true') {
    baseExpo = { ...baseExpo, extra: { ...baseExpo.extra, firstWeekStoreBuild: true } };
  }
  return withIosAppAttestEnvironment(baseExpo);
}
