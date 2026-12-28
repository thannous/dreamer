import { Platform } from 'react-native';

import { getJournalSpread } from '@/shared/design/layout';
import { getSealJournalWidth, getSealLanding } from '../sealLanding';

jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const platform = Platform.OS;
beforeAll(() => { Platform.OS = 'ios'; });
afterAll(() => { Platform.OS = platform; });

const landingAt = (width: number, height: number, top: number) => getSealLanding({
  width, top, fontScale: 1, spread: getJournalSpread({ width, height, windowWidth: width, leftInset: 0, web: false }),
});

// The dream page's own places: the seal hands over to that page as it is.
it.each([
  ['a phone', 402, 874, 62, { left: 24, top: 138, width: 354 }, { x: 201, y: 366 }],
  ['a tablet upright', 834, 1210, 32, { left: 121, top: 108, width: 592 }, { x: 417, y: 336 }],
  ['two facing pages', 1210, 834, 32, { left: 24, top: 108, width: 545 }, { x: 913.5, y: 228 }],
  ['two wide facing pages', 1376, 1032, 32, { left: 42, top: 108, width: 592 }, { x: 1038, y: 228 }],
] as const)('lands the name and the seal where the dream page sets them on %s', (_, width, height, top, name, ring) => {
  const landing = landingAt(width, height, top);
  expect(landing.name).toEqual(name);
  expect(landing.ring).toEqual(ring);
});

it('opens the journal across a tablet, and leaves the dive some way to go', () => {
  const pageShare = 0.4;
  expect(getSealJournalWidth({ width: 402, height: 874, pageWidth: 402, pageShare })).toBe(390);
  expect(getSealJournalWidth({ width: 874, height: 402, pageWidth: 437, pageShare })).toBe(460);
  for (const [width, height] of [[834, 1210], [1210, 834], [1376, 1032]] as const) {
    const pageWidth = landingAt(width, height, 32).page.width;
    const journal = getSealJournalWidth({ width, height, pageWidth, pageShare });
    expect(journal).toBeGreaterThan(460);
    expect(journal).toBeLessThan(width);
    expect(pageWidth / (journal * pageShare)).toBeGreaterThanOrEqual(2);
  }
});
