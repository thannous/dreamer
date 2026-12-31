import { getSessionArtwork } from '@/constants/catalogArtwork';
import { WORLD_BY_ID, WORLD_IDS } from '@/constants/worlds';

it('keeps the same 14 paintings on paper and at night', () => {
  const sessions = [
    'sleep-descent', 'sleep-night-return', 'stress-shoulders', 'stress-unclench',
    'stress-day-close', 'focus-one-thing', 'focus-thread', 'focus-deep', 'anxiety-wave',
    'anxiety-chest', 'dream-threshold', 'dream-lucid', 'gratitude-three', 'gratitude-year',
  ];
  const paintings = sessions.map(id => getSessionArtwork(id, 'dark'));
  expect(new Set(paintings).size).toBe(sessions.length);
  sessions.forEach((id, i) => {
    expect(paintings[i]).toBeDefined();
    expect(getSessionArtwork(id, 'light')).toBe(paintings[i]);
  });
});

it('gives both stories their own cover and every timer the same hourglass', () => {
  const covers = ['story-forest', 'story-tide', 'free-10'].map(id => getSessionArtwork(id));
  expect(covers).not.toContain(undefined);
  expect(new Set(covers).size).toBe(3);
  expect(getSessionArtwork('free-1', 'light')).toBe(covers[2]);
  expect(getSessionArtwork('free-60')).toBe(covers[2]);
  for (const id of WORLD_IDS) {
    const { artwork, thumbnail } = WORLD_BY_ID[id];
    expect(covers).not.toContain(artwork.journey);
    expect(artwork.purchase).toBe(artwork.journey);
    expect(new Set([thumbnail, artwork.journey, artwork.trainer]).size).toBe(3);
  }
});
