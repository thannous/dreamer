import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fixture, junction, listFiles, painting, sha256, sharp } from './atlas-tools-fixtures.mjs';

const latestReceipt = (repo) => {
  const receipts = path.join(repo, '.cache', 'atlas-pack', 'receipts');
  return JSON.parse(fs.readFileSync(path.join(receipts, listFiles(receipts).at(-1)), 'utf8'));
};
const statuses = (receipt) => Object.fromEntries(Object.entries(receipt.roles).map(([role, entry]) => [role, [...new Set(entry.outputs.map((output) => output.status))].join()]));

test('a complete pack is encoded once, at the served sizes, with native sizes in its manifest delta; a second pass changes nothing; one changed role is the only one re-encoded', async () => {
  const f = await fixture();
  const dry = f.run('--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  assert.deepEqual(listFiles(f.out), [], 'a dry run writes nothing');
  assert.equal(fs.existsSync(path.join(f.repo, '.cache')), false);

  const first = f.run();
  assert.equal(first.status, 0, first.stderr);
  const receipt = latestReceipt(f.repo);
  const delta = receipt.manifestDelta.moon;
  assert.deepEqual(Object.keys(delta), ['hero', 'portrait', 'plate', 'scene-pleine', 'scene-croissant', 'scene-double', 'layer', 'accent']);
  assert.deepEqual(Object.keys(delta.hero.webp), ['400', '800', '1200']);
  assert.deepEqual(Object.keys(delta.portrait.avif), ['480', '800']);
  assert.deepEqual(Object.keys(delta['scene-pleine'].webp), ['320', '640']);
  assert.deepEqual([delta['scene-pleine'].width, delta['scene-pleine'].height], [1400, 768], 'the native size of the source, not the largest served one');
  assert.deepEqual([delta.layer.width, delta.layer.height], [960, 540]);
  for (const [role, asset] of Object.entries(delta)) {
    for (const format of ['avif', 'webp']) {
      for (const [width, url] of Object.entries(asset[format])) {
        const match = new RegExp(`^/img/symbols/atlas-six-v2/moon/${role}-${width}-([0-9a-f]{12})\\.${format}$`).exec(url);
        assert.ok(match, url);
        const file = path.join(f.repo, 'docs-src', 'static', ...url.split('/').filter(Boolean));
        assert.equal(sha256(fs.readFileSync(file)).slice(0, 12), match[1], `${url} is named after its content`);
        const meta = await sharp(file).metadata();
        assert.equal(meta.width, Number(width));
        if (['plate', 'layer', 'accent'].includes(role)) assert.equal(meta.hasAlpha, true, `${url} keeps its alpha`);
      }
    }
  }
  assert.ok(receipt.roles.layer.source.alpha.translucent > 0.001);
  assert.equal(fs.existsSync(path.join(f.repo, 'docs-src', 'config', 'symbol-atlas-six-assets.json')), false, 'the shared manifest is untouched without --merge-manifest');

  const written = listFiles(f.out);
  const times = written.map((name) => fs.statSync(path.join(f.out, name)).mtimeMs);
  const second = f.run();
  assert.equal(second.status, 0, second.stderr);
  assert.deepEqual(Object.values(statuses(latestReceipt(f.repo))), Array(8).fill('unchanged'));
  assert.deepEqual(listFiles(f.out).map((name) => fs.statSync(path.join(f.out, name)).mtimeMs), times, 'nothing is rewritten');

  f.pack.roles.accent.sha256 = await painting(path.join(f.packDir, 'accent.png'), 960, 540, 'cutout', 40);
  f.save(f.pack);
  const third = f.run();
  assert.equal(third.status, 0, third.stderr);
  const after = latestReceipt(f.repo);
  assert.deepEqual(statuses(after), { hero: 'unchanged', portrait: 'unchanged', plate: 'unchanged', 'scene-pleine': 'unchanged', 'scene-croissant': 'unchanged', 'scene-double': 'unchanged', layer: 'unchanged', accent: 'written' });
  assert.equal(after.superseded.length, 4, 'the former accent files are listed');
  for (const url of after.superseded) assert.ok(fs.existsSync(path.join(f.repo, 'docs-src', 'static', ...url.split('/').filter(Boolean))), 'and kept');
});

test('an incomplete pack, a wrong sha256 or a texture without real alpha is refused before anything is written', async () => {
  const f = await fixture();
  const refused = (pattern) => {
    const result = f.run();
    assert.equal(result.status, 1);
    assert.match(result.stderr, pattern);
    assert.deepEqual(listFiles(f.out), []);
    assert.equal(fs.existsSync(path.join(f.repo, '.cache')), false);
  };
  const { accent } = f.pack.roles;
  delete f.pack.roles.accent;
  f.save(f.pack);
  refused(/role accent is missing/);
  f.pack.roles.accent = { ...accent, sha256: '0'.repeat(64) };
  f.save(f.pack);
  refused(/accent: accent\.png has sha256 [0-9a-f]{64}, the pack says 0{64}/);
  f.pack.roles.accent = { ...accent, sha256: await painting(path.join(f.packDir, 'accent.png'), 960, 540, 'opaque') };
  f.save(f.pack);
  refused(/accent: 0\.00% transparent, at least 2% expected/);
  f.pack.roles.accent = { ...accent, sha256: await painting(path.join(f.packDir, 'accent.png'), 960, 540, 'empty') };
  f.save(f.pack);
  refused(/accent: 100\.00% transparent, at most 99\.9% \(an empty texture\)/);
  f.pack.roles.accent = { ...accent, sha256: await painting(path.join(f.packDir, 'accent.png'), 960, 540, 'cutout') };
  f.pack.roles.hero.sha256 = await painting(path.join(f.packDir, 'hero.png'), 1000, 1000, false);
  f.save(f.pack);
  refused(/hero: ratio 1\.0000 \(1000×1000\) is outside its orientation range 1\.5–2/);
});

test('scene IDs can preserve long variation titles without widening symbol IDs or admitting paths', async () => {
  const f = await fixture();
  const id = 'a-relative-who-has-died-sits-at-the-table';
  const { 'scene-pleine': first, ...others } = f.pack.roles;
  const withScene = (slug) => ({
    ...f.pack,
    sceneIds: [slug, ...f.pack.sceneIds.slice(1)],
    roles: { ...others, [`scene-${slug}`]: first },
  });
  f.save(withScene(id));
  const dry = f.run('--dry-run');
  assert.equal(dry.status, 0, dry.stderr);
  for (const invalid of ['../table', 'a'.repeat(81)]) {
    f.save(withScene(invalid));
    const refused = f.run('--dry-run');
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /scene id .* must match/);
  }
  f.save({ ...f.pack, symbolId: id });
  assert.match(f.run('--dry-run').stderr, /symbolId must match/);
  assert.deepEqual(listFiles(f.out), []);
});

test('the pack cannot write outside its prefix nor read outside its input root', async () => {
  const f = await fixture();
  const refused = (pattern) => {
    const result = f.run();
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, pattern);
    assert.deepEqual(listFiles(path.join(f.repo, 'docs-src', 'static')), []);
  };
  const original = structuredClone(f.pack);
  f.save({ ...original, symbolId: '../moon' });
  refused(/symbolId must match/);
  f.save({ ...original, symbolId: 'dragonfly' });
  refused(/symbolId "dragonfly" is not in data\/dream-symbols\.json/);
  f.save({ ...original, sceneIds: ['pleine', 'pleine', 'double'] });
  refused(/sceneIds must be distinct/);
  f.save({ ...original, symbolId: 'snake' });
  refused(/differ from the allowlisted morsure, calme, mue/);
  f.save({ ...original, roles: { ...original.roles, hero: { ...original.roles.hero, file: '../hero.png' } } });
  refused(/hero: \.\.\/hero\.png must be a relative POSIX path inside the input root/);
  fs.mkdirSync(path.join(f.packDir, 'real'));
  fs.copyFileSync(path.join(f.packDir, 'hero.png'), path.join(f.packDir, 'real', 'hero.png'));
  junction(path.join(f.packDir, 'real'), path.join(f.packDir, 'linked'));
  f.save({ ...original, roles: { ...original.roles, hero: { ...original.roles.hero, file: 'linked/hero.png' } } });
  refused(/hero: linked\/hero\.png is not a plain file \(links are refused\)/);
  f.save(original);
  const merge = f.run('--merge-manifest');
  assert.equal(merge.status, 1);
  assert.match(merge.stderr, /moon is not allowlisted/);
  const outside = f.run('--output-root', f.dir);
  assert.equal(outside.status, 1);
  assert.match(outside.stderr, /must lie inside the repository/);
});
