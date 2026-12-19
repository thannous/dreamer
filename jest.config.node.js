/** @type {import('jest').Config} */
module.exports = {
  displayName: 'node',
  roots: ['<rootDir>/scripts'],
  testEnvironment: 'node',
  testMatch: ['<rootDir>/scripts/**/*.test.js'],
  // Only the ESM dependencies of the portable Android launcher need a transform.
  transformIgnorePatterns: ['node_modules/(?!(cross-spawn|path-key)/)'],
  transform: {
    '[/\\\\]node_modules[/\\\\](cross-spawn|path-key)[/\\\\].+\\.js$': ['babel-jest', {
      babelrc: false,
      configFile: false,
      plugins: ['@babel/plugin-transform-modules-commonjs'],
    }],
  },
  setupFiles: [],
  setupFilesAfterEnv: [],
};
