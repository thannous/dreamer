'use strict';
/* global describe, expect, it */

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

// Expo copies the entire public folder into www.bundle if a native screen
// contains a DOM component. Load Metro in the same process as the Expo CLI.
function publicFolder(command, override) {
  const env = { ...process.env };
  if (override) env.EXPO_PUBLIC_FOLDER = override;
  else delete env.EXPO_PUBLIC_FOLDER;
  const script = `
    require('./metro.config.js');
    process.stdout.write(process.env.EXPO_PUBLIC_FOLDER || 'public');
  `;
  return execFileSync(process.execPath, ['-e', script, 'expo', command], { cwd: root, env, encoding: 'utf8' });
}

describe('public files bundled by Expo', () => {
  it('keeps the web app icons and service worker out of the embedded film player', () => {
    const native = publicFolder('export:embed');
    const web = publicFolder('export');
    for (const name of ['logo192.png', 'logo512.png', 'sw.js']) {
      expect(fs.existsSync(path.resolve(root, web, name))).toBe(true);
      expect(fs.existsSync(path.resolve(root, native, name))).toBe(false);
    }
  });

  it('respects an explicit public directory', () => {
    expect(publicFolder('export:embed', 'custom-assets')).toBe('custom-assets');
  });
});
