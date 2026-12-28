import { ARTWORK, getLiftedNightSky, getNightSkyFrame, MOON } from '../story/nightSkyFrame';

/** Large windows: tablets both ways, the open foldable, a square one. */
const WINDOWS = [
  [744, 1133], [1133, 744], [834, 1210], [1210, 834], [1032, 1376], [1376, 1032],
  [800, 1280], [1280, 800], [600, 960], [673, 841], [700, 700],
] as const;

describe('getNightSkyFrame', () => {
  it.each(WINDOWS)('shows the whole moon above the title at %i x %i', (width, height) => {
    const frame = getNightSkyFrame(width, height);
    const moon = { top: frame.top + (MOON.y - MOON.r) * frame.scale, bottom: frame.top + (MOON.y + MOON.r) * frame.scale };
    expect(moon.top).toBeGreaterThanOrEqual(0);
    expect(moon.bottom).toBeLessThan(height * 0.53);
  });

  it.each(WINDOWS)('covers its frame at %i x %i', (width, height) => {
    const frame = getNightSkyFrame(width, height);
    expect(frame.left).toBeLessThanOrEqual(0);
    expect(frame.left + ARTWORK.width * frame.scale).toBeGreaterThanOrEqual(width);
    expect(frame.top).toBeLessThanOrEqual(0);
    expect(frame.top + ARTWORK.height * frame.scale).toBeGreaterThanOrEqual(frame.height - 0.001);
  });

  it('keeps the painting centred on a phone', () => {
    const frame = getNightSkyFrame(375, 667);
    expect(frame.top).toBeCloseTo((frame.height - ARTWORK.height * frame.scale) / 2);
  });
});

describe('getLiftedNightSky', () => {
  it.each(WINDOWS)('sends the moon out by the top and uncovers no edge at %i x %i', (width, height) => {
    const frame = getNightSkyFrame(width, height);
    const { translateY, scale } = getLiftedNightSky(frame, width, height);
    const middle = frame.height / 2;
    const seen = (y: number) => middle + (frame.top + y * frame.scale - middle) * scale + translateY;
    expect(seen(MOON.y + MOON.r)).toBeLessThan(0);
    expect(seen(0)).toBeLessThan(0);
    expect(seen(ARTWORK.height)).toBeGreaterThanOrEqual(height - 0.001);
    // A closer look, never a jump.
    expect(scale).toBeLessThan(1.1);
  });

  it('only looks down on a phone, whose sheet covers its width', () => {
    const frame = getNightSkyFrame(402, 874);
    const moonBottom = frame.top + (MOON.y + MOON.r) * frame.scale;
    expect(getLiftedNightSky(frame, 402, 874)).toEqual({ translateY: -(moonBottom + 28), scale: 1 });
  });
});
