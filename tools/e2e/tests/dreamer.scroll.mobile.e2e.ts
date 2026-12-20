import { afterEach, test } from '@e2e-dev/mobile';
import { expect } from 'e2e';
import { openApp } from '../test-support/open-app';
import { controlCenter, tapWhenStill, waitUntilStill } from '../native-settle';
import { FLEET_PHONE, PHONE_SETTINGS_SKIP, restore, openBackgroundRoute, openFloatingTab, restoreDeviceSettings } from '../dreamer-native-fixtures';

afterEach(restoreDeviceSettings);

// This journey retains the existing owned synthetic SQLite fixture. It never seeds,
// clears an account, starts audio, submits an analysis or opens a Store operation.
test('Dreamer Release scroll dogfood preserves its journal and painted resource screens', {
  tags: ['framerate'], timeout: 600_000,
  skip: process.env.E2E_SCROLL_DOGFOOD !== 'synthetic200'
    ? 'Requires the work package’s owned 200-dream Release fixture.' : FLEET_PHONE ? PHONE_SETTINGS_SKIP : false,
}, async ({ app, screen, device, platform }) => {
  const fixtures = { app, screen, device, platform };
  await openApp(app);
  await screen.getByTestId('tab.journal', { visible: true }).tap();
  const card = screen.getByTestId(/^dream\.item\./, { visible: true }).filter({ hasText: 'Noctalia performance 001' });
  await expect(card).toHaveCount(1);
  await app.screenshot('scroll-dogfood-journal');
  if (platform === 'ios') {
    // More than one painting can be on screen. Only touch the one inside 001.
    const button = card.getByRole('button', /^Noctalia performance 001,/, { visible: true });
    const painting = button.getByTestId(/^journal\.painting\.dream\.item\./, { visible: true });
    await expect(button).toHaveCount(1);
    await expect(button).toBeEnabled();
    await expect(painting).toHaveCount(1);
    const point = controlCenter(await waitUntilStill(painting));
    const box = await button.boundingBox();
    if (!box || point.x <= box.x || point.x >= box.x + box.width || point.y <= box.y || point.y >= box.y + box.height) {
      throw new Error('The painting is outside the first performance entry.');
    }
    await screen.tapAt(point);
  } else {
    await card.tap();
  }
  await expect(screen.getByTestId('screen.dreamDetail', { visible: true })).toBeVisible();
  if (platform === 'ios') {
    // XCTest exposes the header as nested static text on the painted cover.
    const cover = screen.getByTestId('component.journal.illustration', { visible: true });
    await expect(cover).toHaveCount(1);
    const title = cover.getByText('Noctalia performance 001', { exact: true, visible: true }).first();
    await expect(title).toBeVisible();
    await expect(title).toHaveText('Noctalia performance 001');
    await expect(cover.getByTestId('btn.journal.illustration.expand', { visible: true })).toBeVisible();
  } else {
    await expect(screen.getByRole('heading', 'Noctalia performance 001', { visible: true })).toBeVisible();
  }
  await app.screenshot('scroll-dogfood-detail');
  await screen.swipe({ direction: 'up', momentum: 'slow' });
  await screen.swipe({ direction: 'down', momentum: 'slow' });
  if (platform === 'ios') {
    const back = screen.getByTestId('btn.navigateJournal', { visible: true });
    await screen.scrollUntilVisible(back, { direction: 'up' });
    const tab = screen.getByTestId('journal.detail.returnTab', { visible: true });
    await tapWhenStill(await tab.isVisible() ? tab : back);
  } else {
    await device.back();
  }
  await expect(screen.getByTestId('screen.journal', { visible: true })).toBeVisible();
  await screen.scrollUntilVisible(card, { direction: 'up' });
  await expect(card).toHaveCount(1);
  for (const [tab, root, label] of [
    ['tab.home', 'screen.home', 'home'], ['tab.stats', 'screen.trends', 'trends'],
    ['tab.explore', 'screen.explore', 'explore'],
  ]) {
    if (tab === 'tab.stats' || tab === 'tab.explore') await openFloatingTab(screen, platform, tab);
    else await screen.getByTestId(tab, { visible: true }).tap();
    await expect(screen.getByTestId(root, { visible: true })).toBeVisible();
    await app.screenshot(`scroll-dogfood-${label}-top`);
    await screen.swipe({ direction: 'up', momentum: 'slow' });
    await screen.swipe({ direction: 'down', momentum: 'slow' });
    await expect(screen.getByTestId(root, { visible: true })).toBeVisible();
    if (label === 'trends') {
      const all = screen.getByTestId('trends.period.all');
      await screen.scrollUntilVisible(all, { direction: 'up' });
      await all.tap();
      await expect(screen.getByTestId('trends.figure.dreams.value')).toHaveText('200');
    }
    await app.screenshot(`scroll-dogfood-${label}-return`);
  }
  for (const [route, root] of [
    ['dream-guides', 'screen.dreamGuides'], ['symbol-dictionary', 'screen.symbolDictionary'],
  ]) {
    await openBackgroundRoute(fixtures, route);
    await expect(screen.getByTestId(root, { visible: true })).toBeVisible();
    await app.screenshot(`scroll-dogfood-${route}`);
  }
  // This production-apk profile leaves the audio feature disabled. Its direct
  // link must retain the existing safe return to Today, without starting audio.
  await openBackgroundRoute(fixtures, 'sleep-sounds');
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
  await openApp(app);
  await screen.getByTestId('tab.home', { visible: true }).tap();
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
  restore.portrait = true;
  await device.setOrientation('landscape-left');
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
  await app.screenshot('scroll-dogfood-landscape');
  await device.setOrientation('portrait');
  restore.portrait = false;
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
});
