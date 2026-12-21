import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { Device } from '@e2e-dev/mobile';

const packages = {
  dreamer: 'com.tanuki75.noctalia',
  lucid: 'com.tanuki75.noctalia.lucid',
  meditation: 'com.noctalia.meditation',
};

// Local snapshots of a single process. Android vitals aggregates real devices over seven days.
export async function recordAndroidMemory(device: Device, product: keyof typeof packages) {
  const serial = process.env.E2E_DEVICE;
  const output = process.env.E2E_OUTPUT;
  if (!serial?.match(/^emulator-\d+$/) || !process.env.E2E_SIMLOCK_LEASE_ID || !output
    || process.env.E2E_PRODUCT !== product || process.env.E2E_NATIVE_MOCK_MODE !== 'true') {
    throw new Error('Android memory sampling requires the matching mock Release on a leased emulator.');
  }
  const folder = join(output, 'android-memory');
  mkdirSync(folder, { recursive: true });
  const shell = (command: string) => execFileSync('adb', ['-s', serial, 'shell', command],
    { encoding: 'utf8', timeout: 20_000 });
  const bundle = packages[product];
  const pid = shell('pidof ' + bundle).trim();
  if (!/^\d+$/.test(pid)) throw new Error('Missing or ambiguous main process');
  const sample = async (phase: string) => {
    for (let i = 1; i <= 3; i++) {
      await wait(2_000);
      // Some user images restrict /proc. Keep missing counters distinct from zero.
      const data = shell([
        'date -u', 'getprop ro.build.version.sdk', 'grep MemTotal /proc/meminfo',
        'grep -E "^(RssAnon|VmSwap|VmRSS):" /proc/' + pid + '/status 2>/dev/null',
        'dumpsys activity processes ' + bundle + ' | grep -E "curProcState|setProcState|hasShownUi|pendingUiClean|curState="',
        'dumpsys meminfo -a ' + pid,
      ].join('; '));
      writeFileSync(join(folder, phase + '-' + i + '.txt'), data, { flag: 'wx' });
      if (!data.includes('[' + bundle + ']') || !data.includes('TOTAL PSS:') || shell('pidof ' + bundle).trim() !== pid) {
        throw new Error('Incomplete memory sample or process restart during ' + phase);
      }
    }
  };
  // A busy emulator can advance more slowly than the host. Measure playback
  // against Android's elapsed time, including time spent off screen.
  const uptimeSeconds = () => Number.parseFloat(shell('cat /proc/uptime'));
  const started = uptimeSeconds();
  await sample('foreground');
  await device.home();
  await sample('home');
  await device.openApp(bundle);
  await sample('return');
  return uptimeSeconds() - started;
}
