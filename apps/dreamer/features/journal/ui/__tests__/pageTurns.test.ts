import { expect, it } from '@jest/globals';

import { turnPerspective } from '../pageTurns';

it.each([
  [402, { width: 402, height: 874 }, 1600],
  [874, { width: 874, height: 402 }, 1600], // a phone on its side
  [476, { width: 951, height: 669 }, 1600], // a leaf of the iPhone Duo, on its side
  [834, { width: 834, height: 1210 }, 3336],
  [605, { width: 1210, height: 834 }, 2420],
])('sees a page %i wide from a depth that suits it', (pageWidth: number, window: { width: number; height: number }, depth: number) => {
  expect(turnPerspective(pageWidth, window)).toBe(depth);
});
