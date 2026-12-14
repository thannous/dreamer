// Exercises the real util-linux locks on Linux and on Macs equipped with flock.
// Every case has a private fleet file and controlled resource samples.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { holdsBrowserSlot, MAC_HOLDER, releaseTurn } from './verify-local.mjs';
import { scratch } from './test-support/verify-fixture.mjs';

function holders(t) {
  const dir = mkdtempSync(path.join(scratch, 'admission-'));
  const file = path.join(dir, 'fleet.lock');
  const owner = path.join(dir, 'live.owner');
  const take = (lane, probe = 'process.exit(0)', owner = '') => {
    const child = lane === 'legacy-build'
      ? spawn('flock', [file + '.noctalia-build', '/bin/sh', '-c', 'echo locked && exec cat >/dev/null'], { detached: true })
      : spawn('/bin/sh', ['-c', MAC_HOLDER, 'mac-lock', file, lane, process.execPath, probe, owner], { detached: true });
    t.after(() => {
      if (child.exitCode === null && !child.signalCode) try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    });
    const ready = new Promise((resolve, reject) => {
      child.stdout.once('data', data => resolve(String(data)));
      child.once('exit', () => reject(new Error('holder exited before admission')));
    });
    const closed = new Promise(resolve => child.once('close', resolve));
    return {
      admitted: async () => assert.equal(await ready, 'locked\n'),
      blocked: async () => assert.equal(await Promise.race([ready, new Promise(r => setTimeout(r, 150, 'waiting'))]), 'waiting'),
      release: async () => { child.stdin.end(); assert.equal(await closed, 0); },
    };
  };
  const legacy = () => spawnSync('flock', ['-n', file, 'true']).status;
  return { dir, file, owner, take, legacy };
}

test('shared holders respect PR priority, limits and transient CPU load', { timeout: 15000 }, async t => {
  const { dir, file, owner, take, legacy } = holders(t);
  const yieldToPr = lane => releaseTurn('release', { PATH: process.env.PATH }, () => {}, 30)(file, lane);
  assert.equal(holdsBrowserSlot(owner), false);
  assert.equal(existsSync(owner), false);
  writeFileSync(owner, process.pid + ' ' + hostname() + ' nonce pr');
  assert.equal(holdsBrowserSlot(owner), false);
  const browser = take('browser', undefined, owner);
  await browser.admitted();
  assert.equal(holdsBrowserSlot(owner), true);
  assert.equal(yieldToPr('build'), undefined);
  assert.equal(yieldToPr('site'), undefined);
  assert.equal(spawnSync('flock', ['-n', file + '.noctalia-browser', 'true']).status, 1);
  assert.ok(yieldToPr('browser') > 0);
  writeFileSync(path.join(dir, 'legacy.owner'), readFileSync(owner));
  assert.ok(yieldToPr('build') > 0);
  const second = take('browser');
  await second.blocked();
  const a = take('build');
  await a.admitted();
  const next = take('build');
  await next.blocked();
  const b = take('quick');
  await b.admitted();
  assert.equal(legacy(), 1);
  const third = take('quick');
  await third.blocked();
  await browser.release();
  assert.equal(holdsBrowserSlot(owner), false);
  await second.admitted();
  await b.release();
  await third.admitted();
  await a.release();
  await next.admitted();
  await next.release();
  const busy = take('build', 'process.exit(75)');
  await busy.blocked();
  await third.release();
  const light = take('quick');
  await light.admitted();
  await light.release();
  await second.release();
  await busy.admitted();
  assert.equal(legacy(), 1);
  const recovered = take('quick');
  await recovered.admitted();
  await recovered.release();
  await busy.release();
  assert.equal(legacy(), 0);
});

test('memory pressure keeps the fleet exclusive and clears the invitation to share', { timeout: 15000 }, async t => {
  const { file, owner, take } = holders(t);
  writeFileSync(owner, process.pid + ' ' + hostname() + ' nonce pr');
  const active = take('browser');
  await active.admitted();
  const pressure = take('quick', 'process.exit(1)');
  await pressure.blocked();
  await active.release();
  await pressure.admitted();
  assert.equal(spawnSync('flock', ['-s', '-n', file, 'true']).status, 1);
  await pressure.release();
  const alone = take('browser', 'process.exit(1)', owner);
  await alone.admitted();
  assert.equal(holdsBrowserSlot(owner), false, 'an exclusive fallback cannot invite shared work');
  await alone.release();
});

test('either heavy slot admits the next compatible job, even if the site shard arrived first', { timeout: 15000 }, async t => {
  const { file, owner, take, legacy } = holders(t);
  writeFileSync(owner, process.pid + ' ' + hostname() + ' nonce pr');
  const app = take('browser');
  await app.admitted();
  const site = take('site');
  await site.admitted();
  const build = take('build');
  await build.blocked();
  const otherSite = take('site');
  await otherSite.blocked();
  await app.release();
  await otherSite.blocked();
  await site.release();
  await build.admitted();
  await otherSite.admitted();
  assert.equal(spawnSync('flock', ['-n', file + '.noctalia-browser', 'true']).status, 1);
  await build.release();
  // The slot vacated by a build can now take a browser, even with a
  // long-running site shard in the other slot. Either exit frees room.
  const following = take('browser');
  await following.admitted();
  const waitingBuild = take('build');
  await waitingBuild.blocked();
  await following.release();
  await waitingBuild.admitted();
  assert.equal(spawnSync('flock', ['-n', file + '.noctalia-build', 'true']).status, 1);
  await waitingBuild.release();
  await otherSite.release();
  const siteFirst = take('site');
  await siteFirst.admitted();
  const appNext = take('browser', undefined, owner);
  await appNext.admitted();
  assert.equal(holdsBrowserSlot(owner), true);
  assert.equal(spawnSync('flock', ['-n', file + '.noctalia-build', 'true']).status, 1);
  const thirdRole = take('build');
  await thirdRole.blocked();
  await siteFirst.release();
  await thirdRole.admitted();
  await appNext.release();
  assert.equal(holdsBrowserSlot(owner), false);
  await thirdRole.release();
  assert.equal(legacy(), 0);
});

test('a legacy build can share with one browser but never a second heavy job', { timeout: 15000 }, async t => {
  const { take } = holders(t);
  const old = take('legacy-build');
  await old.admitted();
  const app = take('browser');
  await app.admitted();
  const site = take('site');
  await site.blocked();
  await app.release();
  await site.admitted();
  const next = take('build');
  await next.blocked();
  await old.release();
  await next.admitted();
  await next.release();
  await site.release();
});
