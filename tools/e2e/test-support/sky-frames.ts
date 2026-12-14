import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { TestFixtures } from 'e2e';

/** Optional local probe inside the mock Release tour, on its own leased emulator only. */
export async function recordSkyFrames(screen: TestFixtures['screen']) {
  const device = process.env.E2E_DEVICE;
  const output = process.env.E2E_OUTPUT;
  const lease = process.env.E2E_SIMLOCK_LEASE_ID;
  if (!device?.match(/^emulator-\d+$/) || !output || !lease || process.env.E2E_NATIVE_MOCK_MODE !== 'true') {
    throw new Error('Sky frame timing requires a Simlock emulator and the seeded mock Release.');
  }
  const folder = join(output, 'sky-frames');
  mkdirSync(folder, { recursive: true });
  const gfx = (action: string) => execFileSync('adb', [
    '-s', device, 'shell', 'dumpsys', 'gfxinfo', 'com.tanuki75.noctalia', action,
  ], { encoding: 'utf8', timeout: 15_000 });
  const sample = async (label: string, perform: () => Promise<void>) => {
    gfx('reset'); // Reset just this process's frame counters.
    await perform();
    const data = gfx('framestats');
    writeFileSync(join(folder, label + '.txt'), data);
    if (!data.includes('---PROFILEDATA---')) throw new Error('Missing frame statistics for ' + label);
  };
  const scene = screen.getByTestId('trends.orbit.scene', { visible: true });
  const rect = await scene.boundingBox();
  if (!rect) throw new Error('Planetarium is outside the viewport');
  const at = (fraction: number) => ({ x: rect.x + rect.width * fraction, y: rect.y + rect.height / 2 });
  // Keep the initial arrival and the spring after a gesture outside the idle samples.
  for (let pass = 1; pass <= 3; pass++) {
    await wait(1200);
    await sample(`idle-${pass}`, () => wait(2000));
    await sample(`swipe-${pass}`, async () => {
      await screen.swipe({ from: at(0.7), to: at(0.3), duration: 900 });
      await screen.swipe({ from: at(0.3), to: at(0.65), duration: 800 });
    });
  }
}
