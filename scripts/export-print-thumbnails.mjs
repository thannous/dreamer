#!/usr/bin/env node
// Run with Node after changing a monthly print layer. The full-size art and the frame stay untouched.
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const root = new URL('../assets/images/dreamer/sky/', import.meta.url);
const mini = new URL('tiles/', root);
const check = process.argv.includes('--check');
if (!check) await mkdir(mini, { recursive: true });

for (const name of await readdir(root)) {
  if (!name.startsWith('engraving-') || !name.endsWith('.webp') || name === 'engraving-frame.webp') continue;
  const target = new URL(name, mini);
  // 63 pt tile minus 2 × (2 pt padding + 1.5 pt border) at 3x.
  const bytes = await sharp(await readFile(new URL(name, root)))
    .resize({ width: 168, withoutEnlargement: true })
    .webp({ quality: 82, smartSubsample: true, effort: 5 })
    .toBuffer();
  if (check) {
    if (!bytes.equals(await readFile(target))) throw new Error(`Rebuild the gallery thumbnail for ${name}`);
  } else {
    await writeFile(target, bytes);
  }
}
