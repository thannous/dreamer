const preset = { ...require('jest-expo/jest-preset') };
// This preset also contains a global Jest option, invalid in a projects[] entry.
// Keep the root default: an empty required selection must still fail.
delete preset.passWithNoTests;
const path = require('node:path');
const expoCore = require.resolve('expo-modules-core', { paths: [path.dirname(require.resolve('expo/package.json'))] });

/** @type {import('jest').Config} */
module.exports = {
  ...preset,
  displayName: 'expo',
  // Preserve the Jest 29 file selection; CLI node:test .cjs files have their own runner.
  testMatch: ['**/__tests__/**/*.[jt]s?(x)', '**/?(*.)+(spec|test).[jt]s?(x)'],
  // Keep Jest's haste map focused on application trees that actually contain tests.
  // Script tests run in the separate, transform-free Node project.
  roots: [
    '<rootDir>/app',
    '<rootDir>/apps/dreamer',
    '<rootDir>/apps/lucid',
    '<rootDir>/components',
    '<rootDir>/constants',
    '<rootDir>/context',
    '<rootDir>/hooks',
    '<rootDir>/lib',
    '<rootDir>/services',
    '<rootDir>/shared',
    '<rootDir>/tests',
    // TypeScript script tests still rely on the Expo/Babel transform.
    '<rootDir>/scripts',
  ],
  testEnvironment: 'node',
  setupFiles: (preset.setupFiles ?? []).map((entry) =>
    /@react-native[\\/]jest-preset[\\/]jest[\\/]setup\.js$/.test(entry) ||
    /react-native[\\/]jest[\\/]setup\.js$/.test(entry)
      ? '<rootDir>/tests/jest/react-native-setup.js'
      : entry
  ),
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  transform: {
    ...preset.transform,
    // The per-language symbol content (data/app/symbol-content/) is a Metro asset.
    '^.+\\.txt$': '<rootDir>/tests/jest/text-asset-transformer.js',
  },
  transformIgnorePatterns: (preset.transformIgnorePatterns ?? []).map((pattern) =>
    pattern.replace('(.pnpm|react-native', '(.pnpm|.deno|remend|mdast-util-|micromark|unist-util-|decode-named-character-reference|character-entities|culori|devlop|react-native')
  ),
  moduleNameMapper: {
    ...(preset.moduleNameMapper ?? {}),
    '^expo-modules-core$': expoCore,
    '^@/(.*)$': '<rootDir>/$1',
    '^remend$': '<rootDir>/node_modules/remend/dist/index.js',
    '^mdast-util-from-markdown$': '<rootDir>/node_modules/mdast-util-from-markdown/index.js',
    '^react-native$': '<rootDir>/tests/react-native-stub.ts',
    '^react-native-reanimated$': '<rootDir>/tests/react-native-reanimated-stub.ts',
    '^@react-native-masked-view/masked-view$': '<rootDir>/tests/masked-view-stub.ts',
    '^@expo/ui/community/masked-view$': '<rootDir>/tests/masked-view-stub.ts',
    '^@expo/ui/community/datetime-picker$': '<rootDir>/tests/expo-ui-datetime-picker-stub.tsx',
    '^@expo/ui$': '<rootDir>/tests/expo-ui-stub.tsx',
    '^expo-blur$': '<rootDir>/tests/expo-blur-stub.ts',
    '^expo-observe$': '<rootDir>/tests/expo-observe-stub.ts',
    '^@expo/vector-icons/createIconSet$': '<rootDir>/tests/expo-vector-icons-create-icon-set-stub.ts',
    '^@expo/vector-icons/.+$': '<rootDir>/tests/expo-vector-icons-subpath-stub.ts',
    '^@expo/vector-icons$': '<rootDir>/tests/expo-vector-icons-stub.ts',
    '^expo-linear-gradient$': '<rootDir>/tests/expo-linear-gradient-stub.ts',
    '^expo$': '<rootDir>/tests/expo-stub.ts',
    '^react-native-svg$': '<rootDir>/tests/react-native-svg-stub.ts',
    '^uniwind$': '<rootDir>/tests/uniwind-stub.tsx',
    '^react-native-worklets$': '<rootDir>/tests/react-native-worklets-stub.ts',
    '\\.css$': '<rootDir>/tests/css-stub.js',
  },
  testPathIgnorePatterns: [
    // These five run in the Node-only journal project (jest.config.journal.js).
    '<rootDir>/apps/dreamer/features/journal/(remote/__tests__/(dreamMapper|repository|mutationTransport)|sync/__tests__/(queueTransitions|engine))\\.test\\.ts$',
    '<rootDir>/node_modules/',
    '<rootDir>/scripts/.*\\.test\\.js$',
    '\\.perf\\.test\\.(ts|tsx)$',
    '<rootDir>/supabase/functions/.*\\.test\\.ts$',
  ],
};
