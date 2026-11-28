/** Journal contracts execute in Node without Expo/React Native runtime setup. */
module.exports = {
  displayName: 'journal',
  roots: ['<rootDir>/apps/dreamer/features/journal'],
  testEnvironment: 'node',
  testMatch: [
    '<rootDir>/apps/dreamer/features/journal/remote/__tests__/dreamMapper.test.ts',
    '<rootDir>/apps/dreamer/features/journal/remote/__tests__/repository.test.ts',
    '<rootDir>/apps/dreamer/features/journal/sync/__tests__/queueTransitions.test.ts',
    '<rootDir>/apps/dreamer/features/journal/remote/__tests__/mutationTransport.test.ts',
    '<rootDir>/apps/dreamer/features/journal/sync/__tests__/engine.test.ts',
  ],
  setupFiles: [],
  setupFilesAfterEnv: [],
  transform: {
    '^.+\\.[jt]sx?$': ['babel-jest', {
      configFile: false,
      babelrc: false,
      presets: ['babel-preset-expo'],
    }],
  },
  moduleNameMapper: { '^@/(.*)$': '<rootDir>/$1' },
};
