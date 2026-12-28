import { Platform } from 'react-native';

import { getCaptureMeasure, getCaptureStage } from '../captureLayout';

const PHONES = [[320, 568], [375, 667], [402, 874], [440, 956], [874, 402]] as const;
/** Tablets both ways; on its side the navigation stands beside the page. */
const TABLETS = [
  [744, 1133], [1133, 744], [834, 1210], [1210, 834], [1032, 1376], [1376, 1032], [800, 1280], [1280, 800],
] as const;

const platform = Platform.OS;
beforeAll(() => { Platform.OS = 'ios'; });
afterAll(() => { Platform.OS = platform; });

describe('getCaptureMeasure', () => {
  it('widens the column on a tablet only', () => {
    for (const [width, height] of PHONES) expect(getCaptureMeasure(width, height)).toBe(512);
    for (const [width, height] of TABLETS) expect(getCaptureMeasure(width, height)).toBe(640);
  });
});

describe('getCaptureStage', () => {
  it.each(PHONES)('keeps the opening of a phone at %i x %i', (width, height) => {
    for (const hasReplies of [false, true]) {
      const { opening, painting } = getCaptureStage({ width, height, hasReplies, barAtBottom: true });
      expect(opening).toBe(Math.round(Math.min(hasReplies ? 212 : 350, height * 0.34, height - 536)));
      expect(painting).toBe(opening);
    }
  });

  it.each(TABLETS)('shows the microphone and leaves room to write at %i x %i', (width, height) => {
    const barAtBottom = height > width;
    const { opening, painting } = getCaptureStage({ width, height, hasReplies: false, barAtBottom });
    // The painting covers the width of a 3:2 image: its foot alone shows no subject.
    expect(painting).toBeGreaterThanOrEqual(Math.round(width * 0.42));
    expect(painting).toBeGreaterThanOrEqual(opening);
    expect(opening).toBeGreaterThan(230);
    expect(height - opening).toBeGreaterThanOrEqual(barAtBottom ? 536 : 440);
    expect(getCaptureStage({ width, height, hasReplies: true, barAtBottom }).opening).toBeLessThan(opening);
  });
});
