import test from 'node:test';
import assert from 'node:assert/strict';
import { sameBox, readingScrollArea, controlCenter, choiceCenter, trendsClearanceSwipe, trendsVeilSwipe, homeTileSwipe, chatTopicsSwipe } from './native-settle.ts';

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

test('a measured choice cannot also hit the opposite answer', () => {
  const button = { x: 14, y: 120, width: 300, height: 48 };
  const alternate = { ...button, y: 178 };
  assert.deepEqual(choiceCenter(button, alternate), { x: 164, y: 144 });
  assert.throws(() => choiceCenter(button, { ...alternate, y: 137 }), /overlap/);
  assert.throws(() => choiceCenter(null, alternate), /geometry/);
  assert.throws(() => choiceCenter(button, null), /geometry/);
});

test('a Trends control must clear the raised iOS Capture tab before a semantic tap', () => {
  const page = { x: 0, y: 0, width: 402, height: 874 };
  const tab = { x: 172, y: 741, width: 58, height: 58 };
  const control = { x: 12, y: 740, width: 378, height: 54 };
  const swipe = trendsClearanceSwipe(control, tab, page);
  assert.ok(swipe.from.y < tab.y - 44 && swipe.to.y > page.y);
  assert.ok(swipe.from.y - swipe.to.y > 767 - (741 - 44));
  assert.equal(swipe.from.x, swipe.to.x);
  assert.ok(swipe.from.x > tab.x + tab.width && swipe.from.x < page.width);
  assert.equal(trendsClearanceSwipe({ ...control, y: 610 }, tab, page), null);
  assert.ok(trendsClearanceSwipe({ ...control, y: 670 }, tab, page));
  assert.throws(() => trendsClearanceSwipe(control, null, page), /geometry/);
  assert.throws(() => trendsClearanceSwipe(control, { ...tab, y: 60 }, page), /room/);
});

test('a Trends row under the status bar is pulled down clear of it', () => {
  const page = { x: 0, y: 0, width: 402, height: 874 };
  const row = { x: 12, y: 8, width: 378, height: 54 };
  for (const hidden of [row, { ...row, y: -20 }]) {
    const swipe = trendsVeilSwipe(hidden, page);
    assert.equal(swipe.from.x, swipe.to.x);
    assert.ok(swipe.from.y > 64 && swipe.to.y < page.height);
    assert.ok(hidden.y + hidden.height / 2 + swipe.to.y - swipe.from.y > 64);
  }
  assert.equal(trendsVeilSwipe({ ...row, y: 40 }, page), null);
  assert.throws(() => trendsVeilSwipe(null, page), /geometry/);
  assert.throws(() => trendsVeilSwipe(row, null), /geometry/);
});

test('a chat topic behind the header needs a swipe clear of both bars', () => {
  const view = { x: 0, y: 0, width: 402, height: 742 };
  const back = { x: 16, y: 70, width: 44, height: 44 };
  const input = { x: 16, y: 723, width: 370, height: 61 };
  const toggle = { x: 16, y: 27, width: 163, height: 44 };
  for (const hidden of [null, toggle, { ...toggle, y: -92 }, { ...toggle, y: 112 }]) {
    const gesture = chatTopicsSwipe(hidden, view, back, input);
    assert.equal(gesture.from.x, view.width / 2);
    assert.ok(gesture.from.y > back.y + back.height && gesture.to.y < input.y);
    assert.ok(gesture.from.y < gesture.to.y);
  }
  assert.equal(chatTopicsSwipe({ ...toggle, y: 210 }, view, back, input), null);
  assert.throws(() => chatTopicsSwipe(toggle, view, null, input), /geometry/);
  assert.throws(() => chatTopicsSwipe(toggle, view, back, { ...input, y: 105 }), /space/);
});

test('Home first clears the floating bar, then reveals the partly visible sleep tile', () => {
  const page = { x: 0, y: 0, width: 402, height: 874 };
  const tab = { x: 172, y: 741, width: 58, height: 58 };
  const tile = { x: 344, y: 743, width: 148, height: 164 };
  const up = homeTileSwipe(tile, tab, page);
  assert.equal(up.from.x, up.to.x);
  assert.ok(up.from.y < tab.y && up.from.y > up.to.y && up.to.y > page.y);
  const row = { ...tile, y: 525 };
  for (const width of [tile.width, page.width - tile.x]) {
    const left = homeTileSwipe({ ...row, width }, tab, page);
    assert.ok(left.from.x > left.to.x && left.from.x < tile.x && left.to.x > page.x);
    assert.equal(left.from.y, left.to.y);
    assert.ok(left.from.y > row.y && left.from.y < row.y + row.height);
  }
  assert.equal(homeTileSwipe({ ...row, x: 175 }, tab, page), null);
  assert.throws(() => homeTileSwipe(null, tab, page), /geometry/);
  assert.throws(() => homeTileSwipe(tile, { ...tab, y: 60 }, page), /room/);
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
