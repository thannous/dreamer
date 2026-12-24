#!/usr/bin/env node
// Rebuild the smaller offline copies after replacing a painting. Keep the
// originals and the public CDN exports intact. Nothing runs at app startup.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { encodeBadge } from './export-badge-artwork.mjs';

const assets = fileURLToPath(new URL('../assets/', import.meta.url));
const recipes = JSON.parse(await readFile(path.join(assets, 'mobile/quality.json'), 'utf8'));

for (const [file, quality] of Object.entries(recipes)) {
  const source = path.join(assets, 'images', file);
  const original = await readFile(source);
  const badge = /^badges\/app\/(.+)-small\.webp$/.exec(file);
  // Badge illustrations have lossless masters. Reuse the badge exporter's
  // sizing and alpha handling, including the transparent edge of the disc.
  const encoded = badge
    ? await encodeBadge(path.join(assets, 'images/badges', badge[1] + '-v1.png'), 320, quality)
    : await sharp(original).webp({ quality, alphaQuality: 100, effort: 6, smartSubsample: true }).toBuffer();
  if (encoded.length >= original.length) throw new Error('Review mobile encoding for ' + file);
  const output = path.join(assets, 'mobile', file);
  await mkdir(path.dirname(output), { recursive: true });
  await writeFile(output, encoded);
}
