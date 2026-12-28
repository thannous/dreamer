import { expect, it } from '@jest/globals';

import { getChatPaintingHeight, getDreamPagePaintingHeight } from '../paintingHeight';

it('shows more of the upright painting above a tablet conversation, and leaves phones alone', () => {
  expect(getChatPaintingHeight(402, 874)).toBe(320);
  expect(getChatPaintingHeight(874, 402)).toBe(320);
  expect(getChatPaintingHeight(744, 1133)).toBe(476);
  expect(getChatPaintingHeight(834, 1210)).toBe(508);
  // Never shorter than on a phone.
  expect(getChatPaintingHeight(700, 700)).toBe(320);
});

it("lets the painting fill the dream's page and keeps room for the text under it", () => {
  expect(getDreamPagePaintingHeight(388, { width: 1210, height: 834 })).toBe(375);
  expect(getDreamPagePaintingHeight(324, { width: 1032, height: 1376 })).toBe(486);
  // The open iPhone Duo on its side is too short for more.
  expect(getDreamPagePaintingHeight(294, { width: 951, height: 669 })).toBe(220);
});
