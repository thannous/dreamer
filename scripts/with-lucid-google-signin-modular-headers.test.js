'use strict';

const path = require('node:path');
const { execFileSync } = require('node:child_process');
const {
  applyLucidGoogleSignInModularHeaders,
} = require('../plugins/withLucidGoogleSignInModularHeaders');

const BASE_PODFILE = `
platform :ios, podfile_properties['ios.deploymentTarget'] || '16.4'

target 'NoctaliaLucidTrainer' do
  use_expo_modules!

  config = use_native_modules!(config_command)

  use_react_native!(
    :path => config[:reactNativePath],
  )
end
`;

const MODULAR_HEADERS_PLUGIN = './plugins/withLucidGoogleSignInModularHeaders';
const GOOGLE_SIGN_IN_PLUGIN = '@react-native-google-signin/google-signin';
const LUCID = { NOCTALIA_APP_VARIANT: 'lucid', EXPO_PUBLIC_APP_VARIANT: 'lucid' };
const WEB_ID = { EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID: 'web-client.apps.googleusercontent.com' };
const IOS_ID = { EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID: 'ios-client.apps.googleusercontent.com' };
const BUILDS = {
  journal: {},
  lucid: LUCID,
  lucidWithGoogle: { ...LUCID, ...WEB_ID, ...IOS_ID },
  lucidWebIdOnly: { ...LUCID, ...WEB_ID },
  lucidIosIdOnly: { ...LUCID, ...IOS_ID },
};

// What Expo resolves from app.config.ts for each build environment: the plugin
// list, or the error that stops the build. A child node, because the config
// reads the real process.env, which Jest gives each test file a copy of.
function resolveBuilds() {
  const probe = `
    const { getConfig } = require('expo/config');
    const builds = JSON.parse(process.argv[1]);
    const keys = new Set(Object.values(builds).flatMap(Object.keys));
    const result = {};
    for (const [name, env] of Object.entries(builds)) {
      for (const key of keys) delete process.env[key];
      Object.assign(process.env, env);
      try {
        result[name] = { plugins: getConfig(process.cwd(), { skipSDKVersionRequirement: true }).exp.plugins };
      } catch (error) {
        result[name] = { error: error.message };
      }
    }
    console.log(JSON.stringify(result));
  `;
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (/^(NOCTALIA_|EXPO_PUBLIC_|EAS_BUILD)/.test(key)) delete env[key];
  return JSON.parse(execFileSync(process.execPath, ['-e', probe, JSON.stringify(BUILDS)], {
    cwd: path.join(__dirname, '..'), env, encoding: 'utf8',
  }));
}
const pluginNames = ({ plugins }) => plugins.map((plugin) => (Array.isArray(plugin) ? plugin[0] : plugin));

describe('withLucidGoogleSignInModularHeaders', () => {
  let builds;
  beforeAll(() => {
    builds = resolveBuilds();
  });

  it('is registered on every Lucid iOS companion build', () => {
    expect(pluginNames(builds.lucid)).toContain(MODULAR_HEADERS_PLUGIN);
    expect(pluginNames(builds.lucidWithGoogle)).toContain(MODULAR_HEADERS_PLUGIN);
    expect(pluginNames(builds.journal)).not.toContain(MODULAR_HEADERS_PLUGIN);
  });

  it('keeps the Google Sign-In Expo plugin conditional on both OAuth client IDs', () => {
    expect(builds.lucidWithGoogle.plugins).toContainEqual([
      GOOGLE_SIGN_IN_PLUGIN,
      { iosUrlScheme: 'com.googleusercontent.apps.ios-client' },
    ]);
    expect(pluginNames(builds.lucid)).not.toContain(GOOGLE_SIGN_IN_PLUGIN);
    expect(builds.lucidWebIdOnly.error).toContain('Partial Lucid Trainer Google configuration');
    expect(builds.lucidIosIdOnly.error).toContain('Partial Lucid Trainer Google configuration');
  });

  it('enables modular headers for the AppCheckCore Objective-C pods', () => {
    const output = applyLucidGoogleSignInModularHeaders(BASE_PODFILE);

    expect(output).toContain("pod 'GoogleUtilities', :modular_headers => true");
    expect(output).toContain("pod 'RecaptchaInterop', :modular_headers => true");
    expect(output).not.toContain('use_modular_headers!');
    expect(output.indexOf('use_expo_modules!')).toBeLessThan(
      output.indexOf("pod 'GoogleUtilities'")
    );
  });

  it('keeps the existing target body', () => {
    const output = applyLucidGoogleSignInModularHeaders(BASE_PODFILE);

    expect(output).toContain('use_native_modules!(config_command)');
    expect(output).toContain('use_react_native!');
    expect(output).toContain("target 'NoctaliaLucidTrainer' do");
  });

  it('is idempotent across repeated Expo prebuilds', () => {
    const once = applyLucidGoogleSignInModularHeaders(BASE_PODFILE);
    const twice = applyLucidGoogleSignInModularHeaders(once);

    expect(twice).toBe(once);
    expect(twice.match(/pod 'GoogleUtilities', :modular_headers => true/g)).toHaveLength(1);
    expect(twice.match(/pod 'RecaptchaInterop', :modular_headers => true/g)).toHaveLength(1);
  });

  it('fills in only the missing targeted pod', () => {
    const partial = BASE_PODFILE.replace(
      'use_expo_modules!',
      "use_expo_modules!\n  pod 'GoogleUtilities', :modular_headers => true"
    );
    const output = applyLucidGoogleSignInModularHeaders(partial);

    expect(output.match(/pod 'GoogleUtilities', :modular_headers => true/g)).toHaveLength(1);
    expect(output).toContain("pod 'RecaptchaInterop', :modular_headers => true");
  });

  it('fails loudly when the Expo Podfile target cannot be found', () => {
    expect(() => applyLucidGoogleSignInModularHeaders('platform :ios, \'16.4\'')).toThrow(
      /Unable to locate use_expo_modules!/
    );
  });
});
