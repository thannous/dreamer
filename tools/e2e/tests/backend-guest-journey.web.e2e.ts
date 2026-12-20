import type { Page } from 'playwright/test';
import { test, expect, journal, type GuestApi } from '../backend-guest-fixtures';

// A guest on the real server path: session, server quota and analyses come from the
// local API (tools/dev-local/api-server.ts) on this run's disposable stack, not the mock.
// Each test is a new browser profile, so a new guest device.
const stories = [
  'I walked through a garden at night, and a lamp stayed lit at the end of the path.',
  'A night train crossed a forest of lanterns while I looked for my ticket.',
  'An hourglass counted down under the sea and nobody else could see it.',
  'I crossed a quiet wooden bridge as the first snow fell into the river.',
];

async function startAsNewGuest(page: Page) {
  await page.getByTestId('btn.onboarding.intro.next').click();
  await page.getByTestId('btn.onboarding.skip').click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
}

/** The AI consent is asked once, at the first AI use, wherever that comes. */
async function answerConsent(page: Page) {
  const accept = page.getByTestId('btn.aiConsent.accept').filter({ visible: true });
  if (await accept.count()) await accept.first().click({ timeout: 2_000 }).catch(() => undefined);
}

/**
 * Saves a dream through the capture seal and defers the reading when offered.
 * Returns whether the seal asked. An automatic reading opens without the question.
 */
async function saveDream(page: Page, story: string) {
  await page.getByTestId('input.dreamTranscript').fill(story);
  await page.getByTestId('btn.saveDream').click();
  const card = page.getByTestId('component.transcriptCard').filter({ visible: true });
  const readNow = page.getByTestId('btn.dreamCaptureSeal.readNow').filter({ visible: true });
  let asked = false;
  // The seal opens the dream by itself; it is never opened by hand here, so a stalled
  // hand-off fails the journey. It only pauses to ask about the reading.
  await expect.poll(async () => {
    await answerConsent(page);
    if (await readNow.count()) {
      asked = true;
      await page.getByTestId('btn.dreamCaptureSeal.readLater')
        .filter({ visible: true }).click({ timeout: 2_000 }).catch(() => undefined);
    }
    return card.count();
  }, { timeout: 60_000, intervals: [250] }).toBeGreaterThan(0);
  return { asked };
}

async function expectReading(page: Page) {
  const reading = page.getByTestId('component.dreamDetail.readingZone').filter({ visible: true });
  await expect.poll(async () => {
    await answerConsent(page);
    return ((await reading.first().textContent().catch(() => '')) ?? '').length;
  }, { timeout: 60_000, intervals: [250] }).toBeGreaterThan(100);
}

async function newDream(page: Page) {
  await journal(page);
  await page.getByTestId('tab.addDream').filter({ visible: true }).click();
  await expect(page.getByTestId('screen.recording')).toBeVisible();
}

async function openSettings(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await page.getByTestId('tab.home').filter({ visible: true }).click();
  await page.getByTestId('btn.header.home.settings').click();
  await page.getByTestId('quick-settings.all').click();
}

/** The guest's session and its server quota are known before its first dream, as on a phone. */
async function guestReady(page: Page, guestApi: GuestApi) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await startAsNewGuest(page);
  await expect.poll(() => guestApi.count('guest/session') && guestApi.count('quota/status'), { timeout: 30_000 }).toBeGreaterThan(0);
}

async function expectCompletedImages(guestApi: GuestApi, count: number) {
  await expect.poll(async () => {
    const jobs = await Promise.all(guestApi.calls.filter(call => call.route === 'image-jobs/status' && call.status === 200)
      .map(call => call.body as Promise<{ jobId?: string; status?: string; resultPayload?: { imageUrl?: string } } | null>));
    return new Set(jobs.filter(job => job?.status === 'succeeded' && job.resultPayload?.imageUrl).map(job => job?.jobId)).size;
  }, { timeout: 30_000 }).toBe(count);
}

async function latestQuota(guestApi: GuestApi) {
  const quota = guestApi.calls.filter(call => call.route === 'quota/status' && call.status === 200).at(-1);
  return await quota?.body as {
    guestFirstDreamBonusAvailable?: boolean;
    guestQuotaResetsAt?: string;
    usage?: { analysis?: { used?: number; limit?: number }; image?: { used?: number; limit?: number } };
  } | null | undefined;
}

async function expectMonthlyUsage(guestApi: GuestApi, used: number) {
  await expect.poll(async () => {
    const status = await latestQuota(guestApi);
    return {
      firstDreamBonusAvailable: status?.guestFirstDreamBonusAvailable,
      analysis: status?.usage?.analysis,
      image: status?.usage?.image,
    };
  }, { timeout: 30_000 }).toMatchObject({
    firstDreamBonusAvailable: false,
    analysis: { used, limit: 2 },
    image: { used, limit: 2 },
  });
}

test('a guest gets a first dream bonus, then two monthly readings and illustrations', {
  tags: ['guest'], timeout: 300_000,
}, async ({ page, guestApi }) => {
  await guestReady(page, guestApi);

  expect((await saveDream(page, stories[0])).asked).toBe(false);
  await expectReading(page);
  expect(guestApi.count('analyzeDream')).toBe(1);
  await expectCompletedImages(guestApi, 1);
  await expectMonthlyUsage(guestApi, 0);

  for (const [index, story] of stories.slice(1, 3).entries()) {
    await newDream(page);
    expect((await saveDream(page, story)).asked).toBe(true);
    const savedMoment = page.getByTestId('component.dreamDetail.savedMoment').filter({ visible: true });
    const analyze = savedMoment.getByTestId('btn.dream.primaryCta');
    await expect(analyze).toBeEnabled();
    expect(guestApi.count('analyzeDream')).toBe(index + 1);
    expect(guestApi.count('image-jobs', 202)).toBe(index + 1);
    await analyze.click();
    await expectReading(page);
    expect(guestApi.count('analyzeDream')).toBe(index + 2);
    await expectCompletedImages(guestApi, index + 2);
    await expectMonthlyUsage(guestApi, index + 1);
  }

  await newDream(page);
  expect((await saveDream(page, stories[3])).asked).toBe(false);
  await expectMonthlyUsage(guestApi, 2);
  // The server provides the next renewal, so this guest sees the dated balance.
  const reset = Date.parse((await latestQuota(guestApi))?.guestQuotaResetsAt ?? '');
  expect(reset).toBeGreaterThan(Date.now());
  const date = new Intl.DateTimeFormat('en-US', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(reset);
  await expect(page.getByTestId('text.dreamDetail.actionMessage').filter({ visible: true }))
    .toHaveText(`Analyses left · 0 of 2 · Renews on ${date}`, { timeout: 60_000 });
  await expect(page.getByTestId('btn.dream.primaryCta').filter({ visible: true })).toContainText('Create account');
  const plus = page.getByTestId('btn.savedDream.discoverPlus').filter({ visible: true });
  await expect(plus).toContainText('Discover Plus');
  await expect(plus).toBeEnabled();
  expect(guestApi.calls.filter(call => call.route === 'analyzeDream')).toHaveLength(3);
  expect(guestApi.calls.filter(call => call.route === 'image-jobs')).toHaveLength(3);
});

test('« Nouvel invité » waits for an empty guest journal, then the device reads its first dream at once again', {
  tags: ['guest'], timeout: 300_000,
}, async ({ page, guestApi }) => {
  await guestReady(page, guestApi);
  expect((await saveDream(page, stories[0])).asked).toBe(false);
  await expectReading(page);

  // No guest dream is ever erased: the reset is refused while one remains.
  await openSettings(page);
  await page.getByTestId('guest-local-new-guest-button').click();
  await expect(page.getByTestId('guest-recording-qa-reset-result'))
    .toContainText('Supprime d’abord le rêve invité du journal');
  expect(guestApi.count('dev-local/guest-reset')).toBe(0);

  await journal(page);
  await page.getByTestId(/^dream\.item\./).filter({ visible: true }).first().click();
  await page.getByTestId('btn.dream.delete').filter({ visible: true }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(page.getByTestId('screen.journal').filter({ visible: true })).toHaveCount(1);
  await expect(page.getByTestId(/^dream\.item\./).filter({ visible: true })).toHaveCount(0);

  await openSettings(page);
  await page.getByTestId('guest-local-new-guest-button').click();
  await expect(page.getByTestId('btn.onboarding.intro.next')).toBeVisible({ timeout: 60_000 });
  expect(guestApi.count('dev-local/guest-reset')).toBe(1);

  // The server forgot this device's analysis: its quota is read again before the first
  // dream, which is then read at once instead of being offered a reading.
  const reset = guestApi.calls.findIndex(call => call.route === 'dev-local/guest-reset');
  await startAsNewGuest(page);
  await expect.poll(() => guestApi.calls.slice(reset + 1)
    .some(call => call.route === 'quota/status' && call.status === 200), { timeout: 30_000 }).toBe(true);
  expect((await saveDream(page, stories[1])).asked).toBe(false);
  await expectReading(page);
  expect(guestApi.count('analyzeDream')).toBe(2);

  // The welcome skipped after the reset is saved, as on a first launch.
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await journal(page);
  await expect(page.getByTestId('btn.onboarding.intro.next')).toHaveCount(0);
});
