import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(import.meta.url)('../apps/site/dependencies')('sharp');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const node = (script, args, cwd = ROOT) => spawnSync(process.execPath, [path.join(ROOT, 'scripts', script), ...args], { cwd, encoding: 'utf8', env: { ...process.env, INIT_CWD: cwd } });
// Real paths: the tools compare resolved paths, and a system temp folder may sit behind a link (macOS).
const temporary = () => fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'atlas-tools-')));
const listFiles = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []);
// A directory link that needs no special right: a junction on Windows, a symbolic link elsewhere.
const junction = (target, at) => fs.symlinkSync(target, at, 'junction');

// A painting: a gradient, with a soft round cut-out when `alpha` is 'cutout', fully opaque or fully
// transparent alpha when it is 'opaque' or 'empty'. `seed` makes another image of the same size.
function encodePainting(width, height, alpha, seed) {
  const channels = alpha ? 4 : 3;
  const pixels = Buffer.alloc(width * height * channels);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = (y * width + x) * channels;
      pixels[index] = (x + seed) % 256;
      pixels[index + 1] = (y * 2 + seed) % 256;
      pixels[index + 2] = (x + y) % 256;
      if (alpha === 'cutout') {
        const distance = Math.hypot(x - width / 2, y - height / 2) / (Math.min(width, height) / 2);
        pixels[index + 3] = distance < 0.6 ? 255 : distance < 0.8 ? Math.round(255 * (0.8 - distance) / 0.2) : 0;
      } else if (alpha) pixels[index + 3] = alpha === 'opaque' ? 255 : 0;
    }
  }
  return sharp(pixels, { raw: { width, height, channels } }).png().toBuffer();
}

// Share only the PNG encoding, including in-flight duplicates. Each role gets its own file.
const fixturePngs = new Map();
async function painting(file, width, height, alpha, seed = 0) {
  const key = JSON.stringify([width, height, alpha, seed]);
  if (!fixturePngs.has(key)) {
    fixturePngs.set(key, encodePainting(width, height, alpha, seed).catch((error) => {
      fixturePngs.delete(key);
      throw error;
    }));
  }
  const bytes = await fixturePngs.get(key);
  fs.writeFileSync(file, bytes);
  return sha256(bytes);
}

// Smallest sizes the contract accepts, one scene at the canonical 1400×768 (ratio 1.823).
const SIZES = {
  hero: [1200, 675, false], portrait: [800, 1333, false], plate: [700, 560, 'cutout'],
  'scene-pleine': [1400, 768, false], 'scene-croissant': [640, 360, false], 'scene-double': [640, 360, false],
  layer: [960, 540, 'cutout'], accent: [960, 540, 'cutout'],
};

// `allowlisted`: the fixture's pilots config lists the moon as the site's does; by default it does not.
async function fixture({ allowlisted = false } = {}) {
  const dir = temporary();
  const repo = path.join(dir, 'repo');
  const packDir = path.join(dir, 'pack');
  fs.mkdirSync(path.join(repo, 'data'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs-src', 'config'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs-src', 'static'), { recursive: true });
  fs.mkdirSync(packDir);
  fs.copyFileSync(path.join(ROOT, 'data', 'dream-symbols.json'), path.join(repo, 'data', 'dream-symbols.json'));
  const pilots = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs-src', 'config', 'symbol-atlas-pilots.json'), 'utf8'));
  if (!allowlisted) delete pilots.moon;
  fs.writeFileSync(path.join(repo, 'docs-src', 'config', 'symbol-atlas-pilots.json'), JSON.stringify(pilots));
  const roles = Object.fromEntries(await Promise.all(Object.entries(SIZES).map(async ([role, size]) => {
    const file = `${role}.png`;
    return [role, { file, sha256: await painting(path.join(packDir, file), ...size), prompt: `fixture ${role}` }];
  })));
  const pack = { schema: 'noctalia.atlas-pack/1', symbolId: 'moon', sceneIds: ['pleine', 'croissant', 'double'], provenance: { author: 'test', tool: 'fixture', createdAt: '2026-10-19T00:00:00Z' }, roles };
  const packFile = path.join(packDir, 'pack.json');
  const save = (value) => fs.writeFileSync(packFile, JSON.stringify(value, null, 2));
  save(pack);
  const out = path.join(repo, 'docs-src', 'static', 'img', 'symbols', 'atlas-six-v2', 'moon');
  const run = (...extra) => node('atlas-pack.mjs', ['--pack', packFile, '--repo-root', repo, ...extra], dir);
  return { dir, repo, packDir, packFile, pack, save, out, run };
}

export { ROOT, fixture, junction, listFiles, node, painting, sha256, sharp, temporary };
