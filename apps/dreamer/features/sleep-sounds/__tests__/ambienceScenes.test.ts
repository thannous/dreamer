import { Platform } from 'react-native';

import { getRainfall, getSceneFrame, getSleepLayout, SLEEP_AMBIENCE_SCENES } from '../ambienceScenes';

/** The painted lights each scene is about, in the screen's points. */
const lights = (id: keyof typeof SLEEP_AMBIENCE_SCENES, width: number, height: number) => {
  const scene = SLEEP_AMBIENCE_SCENES[id];
  const frame = getSceneFrame(scene, width, height);
  return scene.lights.map(({ x, y }) => ({ x: frame.left + x * frame.scale, y: frame.top + y * frame.scale }));
};

it('keeps every moon and lantern in view, clear of the controls, on a tablet on its side', () => {
  for (const [width, height] of [[1133, 744], [1210, 834], [1280, 800], [1376, 1032], [951, 669]]) {
    expect(getSleepLayout(width, height).beside).toBe(true);
    for (const id of ['rain', 'ocean', 'brown-noise'] as const) {
      // The house on the cliff of the brown noise scene may lie under the controls.
      const shown = id === 'brown-noise' ? lights(id, width, height).slice(0, 1) : lights(id, width, height);
      for (const light of shown) {
        expect(light.x).toBeGreaterThan(width / 2);
        expect(light.x).toBeLessThan(width);
        expect(light.y).toBeGreaterThan(80);
        expect(light.y).toBeLessThan(height * 0.8);
      }
    }
  }
});

it('leaves a phone its framing and centred controls', () => {
  expect(getSleepLayout(402, 874)).toEqual({ beside: false, roomy: false });
  const small = getSceneFrame(SLEEP_AMBIENCE_SCENES['brown-noise'], 375, 667);
  expect(small.top).toBeCloseTo((667 - small.height) * 0.35);
  expect(getRainfall(402, 874)).toEqual({ count: 98, dropScale: 1 });
});

it('grows the controls only where a tall tablet has the height for them', () => {
  const os = Platform.OS;
  try {
    Platform.OS = 'ios';
    const roomy = ([width, height]: number[]) => getSleepLayout(width, height).roomy;
    expect([[834, 1210], [1032, 1376], [1376, 1032], [800, 1280]].map(roomy)).toEqual([true, true, true, true]);
    expect([[1210, 834], [1133, 744], [402, 874]].map(roomy)).toEqual([false, false, false]);
  } finally {
    Platform.OS = os;
  }
});

it('thickens a large screen of rain instead of adding drops', () => {
  const { count, dropScale } = getRainfall(1376, 1032);
  expect(count).toBe(150);
  expect(dropScale).toBeCloseTo(1.6);
});
