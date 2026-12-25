const path = require('node:path');
const expoCore = require.resolve('expo-modules-core', { paths: [path.dirname(require.resolve('expo/package.json'))] });

/**
 * Jest for Expo SDK 59, as the Expo unit-testing guide prescribes: the
 * `jest-expo` preset brings the React Native transform, the platform mocks and
 * the `@/*` aliases read from tsconfig.
 *
 * `npm test` runs the suite once and exits — never watch mode.
 */
module.exports = {
  preset: 'jest-expo',
  // Local release checks share the host with other projects; avoid worker
  // contention consuming async test deadlines. CI retains its half-core pool.
  maxWorkers: process.env.CI ? '50%' : 2,
  // Reanimated 4 loads react-native-worklets at import time; without this
  // resolver every component that imports Reanimated dies on module load.
  resolver: '<rootDir>/tests/jestResolver.cjs',
  // Not under <rootDir>: on Windows Jest reads the `\\.` of a checkout in
  // `.workspaces` or `.claude` as an escape, finds no test and passes.
  testMatch: ['**/tests/**/*.test.ts?(x)'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.ts'],
  moduleNameMapper: {
    // Uniwind is a Metro plugin: `className` is compiled away at bundle time
    // and the stylesheet does not exist here. `className` itself is an inert
    // prop under the preset, but the two module shapes below have to be faked.
    '^expo-modules-core$': expoCore,
    '^react-native-worklets$': path.join(path.dirname(require.resolve('react-native-worklets/package.json')), 'src/mock.ts'),
    '\\.css$': '<rootDir>/tests/mocks/styleMock.ts',
    '^uniwind$': '<rootDir>/tests/mocks/uniwind.ts',
    // Skia is an ESM/native renderer. Unit tests verify scene composition with
    // a host-view mock; real drawing and performance are validated on-device.
    '^@shopify/react-native-skia$': '<rootDir>/tests/mocks/reactNativeSkia.tsx',
  },
  clearMocks: true,
};
