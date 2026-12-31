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

describe('bundled fonts and artwork', () => {
  const manifest = path.join(root, 'shared/design/appFonts.ts');
  const fonts = [...fs.readFileSync(manifest, 'utf8').matchAll(/require\('([^']+\.ttf)'\)/g)]
    .map(match => match[1]);
  const compressed = fonts.map(font => '@/assets/fonts/web/' + path.basename(font, '.ttf') + '.woff2');

  it.each([
    ['', '', compressed],
    ['noctalia', 'noctalia', compressed],
    ['lucid', 'lucid', fonts],
    ['lucid', 'lucid-trainer', fonts],
  ])('resolves the right files for native "%s" and public "%s" variants', (native, publicVariant, ios) => {
    const script = `
      const { resolver } = require('./metro.config.js');
      const fonts = JSON.parse(process.argv[3]);
      function resolve(platform, names, originModulePath = process.argv[4]) {
        const context = {
          dev: false, originModulePath,
          resolveRequest: (_, name) => ({ type: 'assetFiles', filePaths: [name] }),
        };
        return names.map(name => resolver.resolveRequest(context, name, platform).filePaths[0]);
      }
      process.stdout.write(JSON.stringify({
        ios: resolve('ios', fonts),
        android: resolve('android', fonts),
        web: resolve('web', fonts),
        icon: resolve('ios', ['@/assets/fonts/MaterialIconsSubset.ttf'], 'shared/ui/icon-symbol.tsx'),
        art: ['ios', 'android', 'web'].map(platform => resolve(platform,
          ['@/assets/images/dreamer/journal-v1.webp', '@/assets/images/journal-paper.webp',
            '@/assets/images/dreamer/astral-light-v1.webp'])),
      }));
    `;
    const env = { ...process.env, NOCTALIA_APP_VARIANT: native, EXPO_PUBLIC_APP_VARIANT: publicVariant };
    const output = execFileSync(process.execPath, ['-e', script, 'expo', 'export:embed', JSON.stringify(fonts), manifest],
      { cwd: root, env, encoding: 'utf8' });
    expect(fonts).toHaveLength(11);
    const originals = ['@/assets/images/dreamer/journal-v1.webp', '@/assets/images/journal-paper.webp',
      '@/assets/images/dreamer/astral-light-v1.webp'];
    const nativeArt = native === 'lucid' ? originals : [
      '@/assets/mobile/dreamer/journal-v1.webp', originals[1], '@/assets/mobile/dreamer/astral-light-v1.webp',
    ];
    const webArt = [nativeArt[0], originals[1], originals[2]];
    expect(JSON.parse(output)).toEqual({
      ios, android: fonts, web: compressed, icon: ['@/assets/fonts/MaterialIconsSubset.ttf'],
      art: [nativeArt, nativeArt, webArt],
    });
  });
});
