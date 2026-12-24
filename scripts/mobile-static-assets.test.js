const fs = require('fs');
const os = require('os');
const path = require('path');
const sharp = require('sharp');
const { optimizeIosCatalog } = require('../plugins/withDreamerIosSizeOptimization');

const ROOT_DIR = path.join(__dirname, '..');
const IMAGE_DIR = path.join(ROOT_DIR, 'assets', 'images');

const ASSET_BASELINES = {
  splash: 4_378_731,
  intro: 714_570,
  path: 596_710,
};

describe('mobile static asset contract', () => {
  const mobileDir = path.join(ROOT_DIR, 'assets', 'mobile');
  const mobileArt = require('../assets/mobile/quality.json');
  it.each(Object.keys(mobileArt))('keeps the smaller offline copy of %s faithful to its source', async (file) => {
    const source = fs.readFileSync(path.join(IMAGE_DIR, file));
    const mobile = fs.readFileSync(path.join(mobileDir, file));
    expect(mobile.length).toBeLessThan(source.length);
    const decode = buffer => sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const [original, copy] = await Promise.all([decode(source), decode(mobile)]);
    expect([copy.info.width, copy.info.height]).toEqual([original.info.width, original.info.height]);

    // Measure visible pixels. Include partial alpha in proportion to coverage,
    // so transparent borders cannot hide differences in the painted area.
    let error = 0;
    let weight = 0;
    for (let i = 0; i < original.data.length; i += 4) {
      const alpha = original.data[i + 3];
      if (alpha !== copy.data[i + 3]) throw new Error('Transparency changed in ' + file);
      for (let channel = i; channel < i + 3; channel++) {
        error += alpha * (original.data[channel] - copy.data[channel]) ** 2;
      }
      weight += alpha;
    }
    expect(Math.sqrt(error / (3 * weight))).toBeLessThan(file.startsWith('badges/') ? 6.5 : 5.5);
  });

  it.each([
    ['AppIcon.appiconset', 'App-Icon-1024x1024@1x.png', 'icon.png', 1024, 180, false],
    ['SplashScreenLogo.imageset', 'image.png', 'splash-logo.png', 280, 280, true],
    ['SplashScreenLogo.imageset', 'image@2x.png', 'splash-logo.png', 560, 560, true],
    ['SplashScreenLogo.imageset', 'image@3x.png', 'splash-logo.png', 840, 840, true],
  ])('shrinks the generated iOS %s/%s and preserves its appearance', async (
    set, name, source, size, displaySize, hasAlpha
  ) => {
    const catalog = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-images-'));
    try {
      const file = path.join(catalog, set, name);
      fs.mkdirSync(path.dirname(file));
      const original = await sharp(path.join(IMAGE_DIR, source)).resize(size).png().toBuffer();
      fs.writeFileSync(file, original);

      await optimizeIosCatalog(catalog);

      const encoded = fs.readFileSync(file);
      expect(encoded.length).toBeLessThan(original.length / 2);
      await expect(sharp(encoded).metadata()).resolves.toMatchObject({ width: size, height: size, hasAlpha });
      // Compare RGB values at display size, against Dreamer's launch background.
      const pixels = input => sharp(input).resize(displaySize).flatten({ background: '#21162b' }).raw().toBuffer();
      const [before, after] = await Promise.all([pixels(original), pixels(encoded)]);
      const squaredError = before.reduce((sum, value, i) => sum + (value - after[i]) ** 2, 0);
      expect(Math.sqrt(squaredError / before.length)).toBeLessThan(2);

      await optimizeIosCatalog(catalog);
      expect(fs.readFileSync(file).equals(encoded)).toBe(true);
    } finally {
      fs.rmSync(catalog, { recursive: true, force: true });
    }
  });

  it('keeps the splash source compact, square, and transparent', async () => {
    const assetPath = path.join(IMAGE_DIR, 'splash-logo.png');
    const metadata = await sharp(assetPath).metadata();

    expect(metadata).toMatchObject({
      format: 'png',
      width: 1024,
      height: 1024,
      hasAlpha: true,
      isPalette: false,
    });
    expect(fs.statSync(assetPath).size).toBeLessThan(ASSET_BASELINES.splash * 0.25);
  });

  it.each([
    ['onboarding-astral-background.webp', 731, 650, ASSET_BASELINES.intro],
    ['onboarding-path-background.webp', 853, 510, ASSET_BASELINES.path],
    ['onboarding-reverie-background.webp', 887, 1774, ASSET_BASELINES.intro],
  ])('keeps %s as an opaque, size-efficient WebP at its source ratio', async (
    filename,
    width,
    height,
    baselineBytes
  ) => {
    const assetPath = path.join(IMAGE_DIR, filename);
    const image = sharp(assetPath);

    await expect(image.metadata()).resolves.toMatchObject({
      format: 'webp',
      width,
      height,
      hasAlpha: false,
    });
    await expect(image.stats()).resolves.toMatchObject({ isOpaque: true });
    expect(fs.statSync(assetPath).size).toBeLessThan(baselineBytes * 0.15);
  });

});
