// The Android launcher and site renderer load these ESM packages from CommonJS.
const esmPackages = '(cross-spawn|path-key|parse5|entities)';

/** @type {import('jest').Config} */
module.exports = {
  displayName: 'node',
  roots: ['<rootDir>/scripts'],
  testEnvironment: 'node',
  // Not under <rootDir>: on Windows Jest reads the `\\.` of a checkout in
  // `.workspaces` or `.claude` as an escape and finds no test.
  testMatch: ['**/scripts/**/*.test.js'],
  // The root install nests some of them: node_modules/@noctalia/site-tooling/node_modules/parse5.
  transformIgnorePatterns: [`node_modules/(?!(?:.+/node_modules/)?${esmPackages}/)`],
  transform: {
    [`[/\\\\]node_modules[/\\\\]${esmPackages}[/\\\\].+\\.js$`]: ['babel-jest', {
      babelrc: false,
      configFile: false,
      plugins: ['@babel/plugin-transform-export-namespace-from', '@babel/plugin-transform-modules-commonjs'],
    }],
  },
  setupFiles: [],
  setupFilesAfterEnv: [],
};
