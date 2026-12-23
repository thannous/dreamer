import { expect, type Locator } from 'e2e';

type Box = Awaited<ReturnType<Locator['boundingBox']>>;

/**
 * The dream's dock appears only after leaving the cover. Use the clear part
 * of the visible page for each swipe and remeasure once the dock appears.
 */
export async function readingScrollArea(page: Locator, dock: Locator) {
  const bounds = await page.boundingBox();
  if (!bounds) throw new Error('The reading page has no geometry.');
  const hasDock = await dock.count();
  const overlay = hasDock ? await dock.boundingBox() : null;
  if (hasDock && !overlay) throw new Error('The visible action dock has no geometry.');
  const center = bounds.x + bounds.width / 2;
  return {
    x: overlay ? Math.min(center, overlay.x + overlay.width / 2) : center,
    top: bounds.y,
    bottom: overlay?.y ?? bounds.y + bounds.height - 44,
  };
}

/** Two reads of one control at the same place and size. Native rects carry fractions. */
export const sameBox = (a: Box, b: Box) => !!a && !!b
  && Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1
  && Math.abs(a.width - b.width) < 1 && Math.abs(a.height - b.height) < 1;

/** Waits until two reads of a control, `quietMs` apart, find it at the same place and size. */
export async function waitUntilStill(control: Locator, quietMs = 400): Promise<Box> {
  let last: Box = null;
  await expect.poll(async () => {
    const box = await control.boundingBox();
    const still = sameBox(last, box);
    last = box;
    return still;
  }, { intervals: [quietMs], timeout: 10_000, message: 'the control never held still' }).toBe(true);
  return last;
}

export function controlCenter(box: Box) {
  if (!box || ![box.x, box.y, box.width, box.height].every(Number.isFinite)
    || box.x < 0 || box.y < 0 || box.width <= 0 || box.height <= 0) {
    throw new Error('The control has invalid geometry.');
  }
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Reject an ambiguous touch before choosing one of two opposing actions. */
export function choiceCenter(choice: Box, other: Box) {
  const point = controlCenter(choice);
  controlCenter(other);
  if (other && point.x >= other.x && point.x <= other.x + other.width
    && point.y >= other.y && point.y <= other.y + other.height) {
    throw new Error('The two choices overlap at the touch point.');
  }
  return point;
}

/** iOS Capture takes touches above its frame. Leave a full target clear, as in account restore. */
export function trendsClearanceSwipe(control: Box, tab: Box, page: Box) {
  if (!tab || !page) throw new Error('Missing Trends navigation geometry.');
  const center = controlCenter(control);
  controlCenter(tab);
  controlCenter(page);
  const limit = tab.y - 44;
  if (center.y < limit) return null;
  const x = page.x + page.width * 0.85;
  const from = Math.min(limit, page.y + page.height) - 24;
  const to = Math.max(page.y + 64, from - (center.y - limit) - 80);
  if (to >= from) throw new Error('No room to scroll above Capture.');
  return { from: { x, y: from }, to: { x, y: to }, duration: 700 };
}

/** Scrolling back up stops as soon as a Trends row shows, sometimes still under the status bar
 * veil, which takes the tap. Pull the page down until the row's centre is below it. */
export function trendsVeilSwipe(control: Box, page: Box) {
  if (!control || !page) throw new Error('Missing Trends navigation geometry.');
  // Such a row can start above the screen, a place controlCenter refuses to tap.
  const center = control.y + control.height / 2;
  const limit = page.y + 64;
  if (center >= limit) return null;
  const x = page.x + page.width * 0.85;
  const from = page.y + page.height * 0.35;
  return { from: { x, y: from }, to: { x, y: from + (limit - center) + 60 }, duration: 700 };
}

/**
 * Taps a control once it holds still. iOS takes a tap on a page that still glides after a scroll
 * for a touch that only stops it, and agent-device refuses a control on an Android sheet still
 * sliding in as covered. The engine's transition budget counts from the last action, which a
 * scroll or a sheet that opens on its own has already spent. Not for controls that keep moving.
 */
export async function tapWhenStill(control: Locator, quietMs = 400) {
  await waitUntilStill(control, quietMs);
  await control.tap();
}

/** A long chat can still expose a folded topic behind the compact iOS
 * header. Pull down inside the thread until the whole toggle is reachable. */
export function chatTopicsSwipe(topics: Box, viewport: Box, back: Box, input: Box) {
  if (!viewport || !back || !input) throw new Error('Missing chat geometry.');
  const x = controlCenter(viewport).x;
  controlCenter(back);
  controlCenter(input);
  const top = Math.max(viewport.y, back.y + back.height) + 16;
  const bottom = Math.min(viewport.y + viewport.height, input.y) - 16;
  if (bottom <= top) throw new Error('No space to scroll the conversation.');
  if (topics && topics.height > 0 && topics.y >= top && topics.y + topics.height <= bottom) return null;
  const distance = bottom - top;
  return { from: { x, y: top + distance / 5 }, to: { x, y: bottom - distance / 5 }, duration: 600 };
}

/** Today can expose a sliver of the next tile behind the tab bar. Move one axis
 * at a time and let the caller measure the tile again after each swipe. */
export function homeTileSwipe(tile: Box, tab: Box, page: Box) {
  if (!tile || !tab || !page) throw new Error('Missing Home carousel geometry.');
  const center = controlCenter(tile);
  const x = controlCenter(page).x;
  controlCenter(tab);
  if (tile.y + tile.height > tab.y) {
    // Start above the nested carousel so the vertical scroll belongs to Today.
    const from = Math.min(tile.y, tab.y) - 48;
    const to = Math.max(page.y + 100, from - (tile.y + tile.height - tab.y) - 64);
    if (to >= from) throw new Error('No room above the Home carousel.');
    return { from: { x, y: from }, to: { x, y: to }, duration: 600 };
  }
  if (tile.x + tile.width >= page.x + page.width - 1) {
    // AX sometimes clips a tile at the right edge instead of giving its full width.
    const y = center.y;
    return { from: { x: x + page.width / 4, y }, to: { x: x - page.width / 6, y }, duration: 650 };
  }
  return null;
}

/** A disappearing iOS modal can still intercept taps after it leaves the tree. */
export async function waitForNativeDismissal(modal: Locator) {
  let hiddenSince: number | undefined;
  await expect.poll(async () => {
    if (await modal.isVisible()) hiddenSince = undefined;
    else hiddenSince ??= performance.now();
    return hiddenSince !== undefined && performance.now() - hiddenSince >= 1_000;
  }, { intervals: [100], timeout: 10_000, message: 'the native modal did not stay hidden' }).toBe(true);
}

/**
 * Taps a still control until what it opens appears, at most three times. Android swallowed the
 * first taps on the QA lab toggle right after a drawer closed (2026-11-05: three taps on
 * 3aa6da399, one tap never opened it on 41a230133). Each tap waits 3 s for the result before the
 * next, so a slow opening is not closed again by a second tap.
 */
export async function tapUntilShown(control: Locator, shown: Locator) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await shown.count() > 0) return;
    await tapWhenStill(control);
    try {
      await expect(shown).toBeAttached({ timeout: 3_000 });
      return;
    } catch (error) {
      if (attempt === 2) throw error;
    }
  }
}
