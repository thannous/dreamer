import test from 'node:test';
import assert from 'node:assert/strict';
import { sameBox, readingScrollArea, controlCenter } from './native-settle.ts';

test('a native control holds still only at the same place and size, within a pixel', () => {
  const box = { x: 16, y: 412.33, width: 343, height: 62 };
  assert.equal(sameBox(box, { ...box, y: 412.9 }), true);
  // A page still gliding, a sheet still rising, a control still growing.
  assert.equal(sameBox(box, { ...box, y: 398 }), false);
  assert.equal(sameBox(box, { ...box, x: 18 }), false);
  assert.equal(sameBox(box, { ...box, height: 64 }), false);
  // The first read has nothing to compare with; a control without geometry cannot be tapped.
  assert.equal(sameBox(null, box), false);
  assert.equal(sameBox(box, null), false);
});

test('a sheet tap uses the measured center and refuses unusable geometry', () => {
  const box = { x: 362.5, y: 179, width: 46.25, height: 44 };
  assert.deepEqual(controlCenter(box), { x: 385.625, y: 201 });
  for (const invalid of [null, { ...box, x: NaN }, { ...box, y: -2 },
    { ...box, width: 0 }, { ...box, height: Infinity }, { ...box, height: -1 }]) {
    assert.throws(() => controlCenter(invalid), /geometry/);
  }
});

test('the first swipe on a dream cover needs no dock and the next swipe stays above it', async () => {
  const page = { boundingBox: async () => ({ x: 8, y: 30, width: 360, height: 720 }) };
  let shown = false;
  const dock = {
    count: async () => Number(shown),
    boundingBox: async () => {
      assert.ok(shown, 'a hidden dock cannot be measured');
      return { x: 8, y: 550, width: 360, height: 200 };
    },
  };
  assert.deepEqual(await readingScrollArea(page, dock), { x: 188, top: 30, bottom: 706 });
  shown = true;
  assert.deepEqual(await readingScrollArea(page, dock), { x: 188, top: 30, bottom: 550 });
  await assert.rejects(readingScrollArea(page, { ...dock, boundingBox: async () => null }), /no geometry/);
});
