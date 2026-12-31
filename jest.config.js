const os = require('node:os');

// Leave two cores for the machine and cap at 8. On a 10-core Mac a warm run
// dropped from about 17s with 4 workers to about 13s with 8. A CI runner has
// nothing else to do, and four cores: three workers and Jest itself.
const localWorkers = Math.max(4, Math.min(8, os.availableParallelism() - 2));

/** @type {import('jest').Config} */
module.exports = {
  // Keep the lightweight Node CLI tests isolated from the Expo preset.
  projects: [
    '<rootDir>/jest.config.node.js',
    '<rootDir>/jest.config.journal.js',
    '<rootDir>/jest.config.expo.js',
  ],
  maxWorkers: process.env.CI ? '75%' : localWorkers,
  // A runner can take several seconds to load the first screen of a test file.
  ...(process.env.CI ? { testTimeout: 20_000 } : {}),
  // Node's crawler is deterministic here and avoids sandbox-specific Watchman failures.
  watchman: false,
  // Include application files that no test imports yet, so coverage cannot hide gaps.
  collectCoverageFrom: [
    'app/**/*.{ts,tsx}',
    'apps/dreamer/**/*.{ts,tsx}',
    'apps/lucid/**/*.{ts,tsx}',
    'shared/**/*.{ts,tsx}',
    '!**/*.test.{ts,tsx}',
    '!**/__tests__/**',
  ],
};
