import { getNoctaliaPalette } from '@/shared/design/noctaliaPalette';
import { lucidArtworkFade, lucidArtworkShade, lucidCardShade } from '../artworkFade';

describe('Lucid artwork', () => {
  const { background } = getNoctaliaPalette('dark');

  it.each(['landscape', 'scene', 'edge'] as const)('blends the %s into the night without a hard stop', (placement) => {
    const { colors, locations } = lucidArtworkFade(placement);
    expect(colors).toHaveLength(locations.length);
    expect(colors[0]).toMatch(/^#[0-9A-F]{6}00$/i);
    expect(colors.at(-1)).toBe(background);
    expect(locations[0]).toBeGreaterThanOrEqual(0);
    expect(locations.at(-1)).toBeLessThanOrEqual(1);

    // Check the actual opacity change per unit of height. More stops alone
    // would still allow all the contrast to land in the final 16% of a scene.
    const opacity = colors.map(color => color.length === 7 ? 1 : parseInt(color.slice(7), 16) / 255);
    for (let i = 1; i < locations.length; i++) {
      const distance = locations[i] - locations[i - 1];
      expect(distance).toBeGreaterThan(0);
      expect(opacity[i]).toBeGreaterThan(opacity[i - 1]);
      expect((opacity[i] - opacity[i - 1]) / distance).toBeLessThan(2.5);
    }
  });

  it.each([lucidArtworkShade, lucidCardShade])('only uses night ink over the artwork', ({ colors }) => {
    for (const color of colors) expect(color.slice(0, 7)).toBe(background);
  });
});
