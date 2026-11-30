const { existsSync } = require('node:fs');
const { createRequire } = require('node:module');
const { join } = require('node:path');

// The standalone build and the root install both run scripts from this source tree.
module.exports = existsSync(join(__dirname, 'node_modules/esbuild/package.json'))
  ? require
  : createRequire(require.resolve('@noctalia/site-tooling/package.json'));
