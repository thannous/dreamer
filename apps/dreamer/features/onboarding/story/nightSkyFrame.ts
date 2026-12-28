import { TABLET_BREAKPOINT } from '@/shared/design/layout';

/** Intrinsic size of the painting and its moon, in source pixels. */
export const ARTWORK = { width: 887, height: 1774 } as const;
export const MOON = { x: 548, y: 274, r: 140 } as const;
/** The painting is drawn taller than the screen so the camera can tilt toward the lake. */
const OVERSCAN = 1.1;
/** On a wide window, where the moon's centre sits: whole, above the opening's title. */
const MOON_HEIGHT = 0.26;
/** How far past the frame's top the moon goes when the story sheet brings its own. */
const MOON_CLEARANCE = 28;

/** Where the painting lies: its scale and top left corner in a frame taller than the screen. */
export type NightSkyFrame = { height: number; scale: number; left: number; top: number };

/**
 * The painting covers its frame. A phone shows nearly all its height, so it is centred; a
 * wider window shows a band of it, which keeps the moon in view instead of the lake's middle.
 */
export function getNightSkyFrame(width: number, height: number): NightSkyFrame {
  const frameHeight = height * OVERSCAN;
  const scale = Math.max(width / ARTWORK.width, frameHeight / ARTWORK.height);
  const lowest = frameHeight - ARTWORK.height * scale;
  return {
    height: frameHeight,
    scale,
    left: (width - ARTWORK.width * scale) / 2,
    top: width < TABLET_BREAKPOINT ? lowest / 2
      : Math.min(0, Math.max(lowest, height * MOON_HEIGHT - MOON.y * scale)),
  };
}

/**
 * How the camera looks down when the story sheet opens, far enough for the moon to leave by
 * the top. The sheet covers a phone's width and hides what this uncovers under the painting;
 * a wider window shows it beside the sheet, so the view comes just close enough to fill it.
 */
export function getLiftedNightSky(frame: NightSkyFrame, width: number, height: number): { translateY: number; scale: number } {
  const moonBottom = frame.top + (MOON.y + MOON.r) * frame.scale;
  const bottom = frame.top + ARTWORK.height * frame.scale;
  const scale = width < TABLET_BREAKPOINT ? 1 : Math.max(1, (height + MOON_CLEARANCE) / (bottom - moonBottom));
  // The view scales around the middle of the frame.
  const middle = frame.height / 2;
  return { translateY: -(middle + (moonBottom - middle) * scale + MOON_CLEARANCE), scale };
}
