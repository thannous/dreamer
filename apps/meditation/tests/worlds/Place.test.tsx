import { act, render, screen } from '@testing-library/react-native-legacy';
import React from 'react';
import { Text } from 'react-native';

import { Place } from '@/components/place';
import { LAKE_SHADER, moonOffset, PLACE_SHOTS } from '@/components/place/lakeShader';
import { WorldScene } from '@/components/worlds';
import { WORLD_BY_ID } from '@/constants/worlds';
import { PlaceProvider, usePlace } from '@/context/PlaceContext';
import { resolveSoundProfile } from '@/content/worldSounds';
import { SESSIONS } from '@/content/sessions';

let mockAllowed = true;
let mockFocused = true;
jest.mock('@/components/atmosphere/VideoBackground', () => ({
  VideoBackground: () => null,
  useBackgroundMotion: () => ({ allowed: mockAllowed, enabled: mockAllowed && mockFocused, isFocused: mockFocused }),
}));
jest.mock('uniwind', () => ({
  ScopedTheme: ({ children }: React.PropsWithChildren) => children,
  useUniwind: () => ({ theme: 'dark' }),
  withUniwind: (Component: React.ComponentType<object>) => Component,
}));
const mockLiving = jest.fn();
jest.mock('@/components/place/LivingLake', () => ({
  LivingLake: (props: object) => { mockLiving(props); return null; },
}));

const world = WORLD_BY_ID.constellation;
const seen: { place?: ReturnType<typeof usePlace> } = {};
function Probe() {
  const place = usePlace();
  React.useEffect(() => { seen.place = place; }, [place]);
  return null;
}

beforeEach(() => { mockAllowed = true; mockFocused = true; mockLiving.mockClear(); });

it('makes one world a place for now, and leaves the five others as they are', () => {
  expect(Object.values(WORLD_BY_ID).filter(item => 'place' in item).map(item => item.id)).toEqual(['constellation']);
});

it('keeps the still painting under the living lake, and alone when motion is reduced', () => {
  const view = render(<PlaceProvider><Place world={world} shot="home" /></PlaceProvider>);
  const painting = () => view.root.findAllByProps({ testID: 'place.painting' })[0].props.source;
  expect(painting()).toBe(world.artwork.journey);
  expect(mockLiving).toHaveBeenLastCalledWith(expect.objectContaining({ live: true }));
  mockLiving.mockClear();
  mockAllowed = false;
  view.rerender(<PlaceProvider><Place world={world} shot="session" /></PlaceProvider>);
  expect(painting()).toBe(world.artwork.journey);
  expect(mockLiving).not.toHaveBeenCalled();
});

it('stops drawing once covered, and lets only the visible screen move the camera and the moon', () => {
  const scene = (moon: number) => (
    <PlaceProvider><Probe /><Place world={world} shot="return" moon={moon} /></PlaceProvider>
  );
  const view = render(scene(1));
  const place = seen.place!;
  expect(place.x.get()).toBe(PLACE_SHOTS.return.x);
  expect(place.moon.get()).toBe(1);
  mockFocused = false;
  view.rerender(scene(0));
  expect(place.moon.get()).toBe(1);
  expect(mockLiving).toHaveBeenLastCalledWith(expect.objectContaining({ live: false }));
  act(() => place.moveMoon(Number.NaN));
  expect(place.moon.get()).toBe(0);
});

it('replaces the session painting in the scene, and says nothing to a screen reader', () => {
  render(
    <WorldScene world={world} artwork="trainer" painting={1} paintingTestID="player.artwork" shot="session">
      <Text>words</Text>
    </WorldScene>
  );
  expect(screen.queryByTestId('player.artwork', { includeHiddenElements: true })).toBeNull();
  expect(screen.queryByTestId('place')).toBeNull();
  expect(screen.getByTestId('place', { includeHiddenElements: true })).toBeTruthy();
  expect(screen.getByText('words')).toBeTruthy();
});

it('crosses the sky from left to right, above the mountains and between the constellations', () => {
  const way = [0, 0.25, 0.5, 0.75, 1].map(moonOffset);
  way.slice(1).forEach(([x], i) => expect(x).toBeGreaterThan(way[i][0]));
  // Painted at 528,334: the peaks begin near 400, and the disc is about 40 wide.
  way.forEach(([, y]) => expect(334 + y).toBeLessThan(370));
  // Its crescent, 46 to each side, stays clear of the stars drawn at 372 and 765.
  way.forEach(([x]) => { expect(528 + x - 46).toBeGreaterThan(372); expect(528 + x + 46).toBeLessThan(765); });
});

it('gives the shader every value it declares', () => {
  const declared = [...LAKE_SHADER.matchAll(/^uniform \w+ (\w+);/gm)].map(match => match[1]);
  expect(declared).toEqual(expect.arrayContaining(
    ['painting', 'moonlight', 'map', 'size', 'time', 'breath', 'tilt', 'moon', 'glow', 'camera']));
});

it('sounds like the lake in every session', () => {
  for (const session of SESSIONS) {
    const { primary, secondary } = resolveSoundProfile('constellation', undefined, session.id);
    expect([primary.assetId, secondary?.assetId]).toEqual(['lake-shore', 'lake-night']);
  }
});
