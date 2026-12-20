import { afterEach, test } from '@e2e-dev/mobile';
import { expect, type TestFixtures } from 'e2e';
import { controlCenter, waitForNativeDismissal, waitUntilStill } from '../native-settle';
import { type NativeBackgroundFixtures, FLEET_PHONE, PHONE_SETTINGS_SKIP, restore, billingTap, billingSettings, billingGuest, chooseReadLater, openFloatingTab, restoreDeviceSettings } from '../dreamer-native-fixtures';

afterEach(restoreDeviceSettings);

// PR #633: actual native collection UI and the Android cold/offline fallback.
// Accessible image assertions alone do not prove artwork pixels: qualification also
// requires inspection of these captures and the exact CDN image in the native cache.
// The guarded runner permits this synthetic profile only on owned QA targets.
async function collection633Start(fixtures: NativeBackgroundFixtures) {
  const { screen } = fixtures;
  await billingGuest(fixtures);
  await billingSettings(screen);
  await billingTap(screen, 'settings-account-open-signin', 'up');
  await screen.getByTestId('btn.mockProfile.new', { visible: true }).tap();
  const story = 'PR633 native: a glass beach under an enormous moon.';
  await screen.getByTestId('input.dreamTranscript', { visible: true }).fill(story);
  await screen.getByTestId('btn.saveDream', { visible: true }).tap();
  await chooseReadLater(screen, fixtures.platform);
  await expect(screen.getByTestId('screen.dreamDetail', { visible: true })).toBeVisible();
  // iOS exposes a separate drop cap and an object-replacement marker in the transcript.
  await expect(screen.getByTestId('text.dreamDetail.transcript')).toContainText(story.slice(1));
  await screen.getByTestId('btn.savedDream.returnToJournal', { visible: true }).tap();
  await expect(screen.getByTestId('screen.journal', { visible: true })).toBeVisible();
}

async function collection633Open({ screen, platform }: Pick<TestFixtures, 'screen' | 'platform'>) {
  await openFloatingTab(screen, platform, 'tab.explore');
  await screen.getByTestId('btn.explore.collection', { visible: true }).tap();
  await expect(screen.getByTestId('screen.collection', { visible: true })).toBeVisible();
  await expect(screen.getByTestId('collection.summary.count')).toHaveText('1 card of 43');
  const bounds = await screen.getByTestId('screen.collection', { visible: true }).boundingBox();
  if (!bounds) throw new Error('Native collection frame is missing');
  return bounds;
}

for (const offline of [false, true]) {
  test(`PR633 native collection: grid, reveal and retained detail ${offline ? 'offline with cold cache' : 'online'}`, {
    tags: ['pr633-collection'], timeout: 240_000,
    platforms: offline ? ['android'] : ['ios', 'android'],
    skip: process.env.E2E_NATIVE_MOCK_MODE !== 'true' ? 'Requires owned mock-persistent Release.'
      : offline && FLEET_PHONE ? PHONE_SETTINGS_SKIP : false,
  }, async ({ app, screen, device, platform }) => {
    const fixtures = { app, screen, device, platform };
    // collection633Start begins with app.open() through billingGuest.
    await collection633Start(fixtures);
    if (offline) {
      restore.airplane = true;
      await device.setAirplaneMode(true);
    }
    const collectionFrame = await collection633Open(fixtures);
    await expect(screen.getByRole('button', 'New Bronze card: Night Journal. Ready to reveal.', { visible: true })).toBeVisible();
    await app.screenshot(`pr633-${offline ? 'offline' : 'online'}-grid`);
    await screen.getByTestId('collection.summary.new', { visible: true }).tap();
    await screen.getByTestId('collection.detail.reveal', { visible: true }).tap();
    await expect(screen.getByTestId('collection.detail.tier.bronze', { visible: true })).toBeVisible();
    await expect(screen.getByRole('image', 'Night Journal, Bronze', { visible: true })).toBeVisible();
    await app.screenshot(`pr633-${offline ? 'offline' : 'online'}-revealed`);
    const close = screen.getByTestId('collection.detail.close', { visible: true });
    const closeFrame = await close.boundingBox();
    if (!closeFrame) throw new Error('Card close control frame is missing');
    expect(closeFrame.x).toBeGreaterThanOrEqual(collectionFrame.x);
    expect(closeFrame.x + closeFrame.width).toBeLessThanOrEqual(collectionFrame.x + collectionFrame.width);
    await close.tap();
    await expect(screen.getByTestId('collection.detail', { visible: true })).toHaveCount(0);
    await expect(screen.getByTestId('collection.summary.new')).toHaveCount(0);
    const card = screen.getByTestId('collection.card.night-journal', { visible: true });
    if (platform === 'ios') {
      // The first row can extend below the screen. The artwork itself is reported
      // as covering its button. Read the entire earned card before tapping it once.
      await waitForNativeDismissal(screen.getByTestId('collection.detail'));
      const x = collectionFrame.x + collectionFrame.width / 2;
      const bottom = collectionFrame.y + collectionFrame.height;
      await screen.swipe({ from: { x, y: bottom - 96 },
        to: { x, y: collectionFrame.y + collectionFrame.height / 2 }, duration: 650 });
      await expect(card).toHaveCount(1);
      await expect(card).toBeEnabled();
      await expect(screen.getByRole('button', 'Night Journal. Bronze earned. 1 of 10 toward Silver', { visible: true })).toHaveCount(1);
      const frame = await waitUntilStill(card);
      if (!frame || frame.y < collectionFrame.y || frame.y + frame.height > bottom
        || frame.x < collectionFrame.x || frame.x + frame.width > collectionFrame.x + collectionFrame.width) {
        throw new Error('The earned Night Journal card is not fully on the collection page.');
      }
      await screen.tapAt(controlCenter(frame));
    } else {
      await screen.scrollUntilVisible(card);
      await card.tap();
    }
    await expect(screen.getByTestId('collection.detail', { visible: true })).toBeVisible();
    await expect(screen.getByRole('image', 'Night Journal, Bronze', { visible: true })).toBeVisible();
    await expect(screen.getByTestId('collection.detail.reveal')).toHaveCount(0);
    await app.screenshot(`pr633-${offline ? 'offline' : 'online'}-reopened`);
  });
}
