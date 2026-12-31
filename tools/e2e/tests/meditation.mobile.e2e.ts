import { openNativeLink } from '../native-links';
import { controlCenter, tapWhenStill, waitUntilStill } from '../native-settle';
import { recordAndroidMemory } from '../test-support/android-memory';
import { test } from '@e2e-dev/mobile';
import { expect, type Screen, type TestFixtures } from 'e2e';
import { meditationJourney } from '../journeys';
import { setTimeout as elapse } from 'node:timers/promises';

async function openFirstSearchSession({ screen, platform }: Pick<TestFixtures, 'screen' | 'platform'>) {
  const search = screen.getByTestId('tab.search', { visible: true });
  await search.tap();
  const session = screen.getByTestId('option.session.sleep-descent', { visible: true });
  await screen.scrollUntilVisible(session);
  // Both platforms can report the first card as visible under the floating tabs.
  if (platform === 'ios') await screen.swipe({ direction: 'down' });
  else {
    const card = await session.boundingBox();
    const tab = await search.boundingBox();
    if (card && tab && card.y + card.height >= tab.y) {
      await screen.swipe({ direction: 'down', momentum: 'slow' });
    }
  }
  await session.tap();
  await expect(screen.getByTestId('screen.session', { visible: true })).toBeVisible();
}

// By the lake the controls leave after five quiet seconds, and a hidden control is
// not in the native tree. As a listener would, touch the screen when they are gone.
async function showControls(screen: Screen) {
  const reveal = screen.getByTestId('btn.player.reveal');
  if (await reveal.count()) await reveal.tap();
}

test('Meditation release persists saving and removing a favourite across restarts', { tags: ['library', 'persistence'] }, async ({ app, screen, platform, device }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
  await openNativeLink({ device, screen, platform }, 'noctaliameditation:///session/sleep-descent');
  const favorite = screen.getByTestId('btn.session.favorite', { visible: true });
  await favorite.tap();
  await expect(screen.getByRole('button', /^(Saved|Enregistrée)$/, { visible: true })).toBeVisible();
  await app.restart();
  await openNativeLink({ device, screen, platform }, 'noctaliameditation:///favorites');
  const saved = screen.getByTestId('favorites.session.sleep-descent', { visible: true });
  await expect(saved).toHaveCount(1);
  // The iOS probe takes the card's own title, over its centre, for an obstruction. Tap that
  // point: the saved session that opens is the proof.
  if (platform === 'ios') await screen.tapAt(controlCenter(await waitUntilStill(saved)));
  else await saved.tap();
  await expect(screen.getByRole('button', /^(Saved|Enregistrée)$/, { visible: true })).toBeVisible();
  await favorite.tap();
  await expect(screen.getByRole('button', /^(Save|Enregistrer)$/, { visible: true })).toBeVisible();
  await app.restart();
  await openNativeLink({ device, screen, platform }, 'noctaliameditation:///favorites');
  await expect(screen.getByText(/^(Nothing saved yet|Rien d’enregistré)$/, { visible: true }).first()).toBeVisible();
  await expect(saved).toHaveCount(0);
  await app.screenshot('meditation-native-favourite-removal');
});

test('Meditation release keeps playback across background and records one session and a one-day streak', { tags: ['audio', 'recovery', 'persistence'], timeout: 450_000 }, async ({ app, screen, platform, device }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await expect(screen.getByTestId('profile.empty-glass', { visible: true })).toBeVisible();
  await expect(screen.getByTestId('text.profile.streak', { visible: true })).toHaveCount(0);
  await screen.getByTestId('tab.home', { visible: true }).tap();
  await openNativeLink({ device, screen, platform }, 'noctaliameditation:///session/sleep-quick-fall');
  await screen.getByTestId('btn.session.play', { visible: true }).tap();
  const position = screen.getByTestId('text.player.position', { visible: true });
  await expect(position).not.toHaveText('0:00');
  const seconds = (text: string | null) => {
    const [minutes, remainder] = (text ?? '').split(':').map(Number);
    return minutes * 60 + remainder;
  };
  await showControls(screen);
  const before = seconds(await position.textContent());
  const started = performance.now();
  await device.home();
  // This interval is the behavior under test, not a readiness sleep: a player
  // that pauses in background and resumes in foreground must fail this check.
  await elapse(8_000);
  await device.openApp('com.noctalia.meditation');
  await expect(screen.getByTestId('screen.player', { visible: true })).toBeVisible();
  await expect(screen.getByRole('button', 'Pause', { visible: true })).toBeVisible();
  const after = seconds(await position.textContent());
  const elapsedSeconds = Math.floor((performance.now() - started) / 1_000);
  expect(after - before).toBeGreaterThanOrEqual(elapsedSeconds - 2);
  // The full five-minute audio, including its background interval, must count once.
  await expect(screen.getByTestId('screen.sessionComplete', { visible: true })).toBeVisible({ timeout: 330_000 });
  await tapWhenStill(screen.getByTestId('btn.complete.home', { visible: true }));
  for (let restart = 0; restart <= 2; restart++) {
    if (restart > 0) await app.restart();
    await screen.getByTestId('tab.profile', { visible: true }).tap();
    const streak = screen.getByTestId('text.profile.streak', { visible: true });
    await screen.scrollUntilVisible(streak);
    await expect(streak).toHaveText(/· 1$/);
    const history = screen.getByTestId('btn.history.open', { visible: true });
    await screen.scrollUntilVisible(history);
    await history.tap();
    await expect(screen.getByTestId(/^history\.entry\./, { visible: true })).toHaveCount(1);
  }
  await app.screenshot('meditation-native-completion-once');
});

test('Meditation release persists onboarding and opens every main tab', async ({ app, screen, platform }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
});

test('Meditation release breathing starts, pauses, resumes and leaves the exercise', async ({ app, screen, platform }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
  await screen.getByTestId('tab.breathe', { visible: true }).tap();
  await screen.getByTestId('option.breathe.calm', { visible: true }).tap();
  await expect(screen.getByTestId('screen.breathe.exercise', { visible: true })).toBeVisible();
  const phase = screen.getByTestId('text.breathe.phase', { visible: true });
  await expect(phase).toBeVisible();
  const readyPhase = await phase.textContent();
  const guidance = screen.getByTestId('btn.breathe.guidance', { visible: true });
  await guidance.tap();
  for (const option of ['sound', 'voice', 'haptic']) {
    await expect(screen.getByTestId(`btn.breathe.${option}`, { visible: true })).toBeEnabled();
  }
  await guidance.tap();
  const control = screen.getByTestId('btn.breathe.start', { visible: true });
  await control.tap();
  await expect(phase).not.toHaveText(readyPhase ?? '');
  await expect(screen.getByRole('button', /^(Pause|Mettre en pause)$/, { visible: true })).toBeVisible();
  await control.tap();
  await expect(screen.getByRole('button', /^(Resume|Reprendre)$/, { visible: true })).toBeVisible();
  await app.screenshot('release-breathing-paused');
  await control.tap();
  await expect(screen.getByRole('button', /^(Pause|Mettre en pause)$/, { visible: true })).toBeVisible();
  await control.tap();
  await screen.getByTestId('btn.breathe.close', { visible: true }).tap();
  await expect(screen.getByTestId('screen.breathe', { visible: true })).toBeVisible();
  await app.screenshot('release-breathing-return');
});

test('Meditation release switches languages immediately and persists the choice after restart', async ({ app, screen, platform }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await screen.scrollUntilVisible(screen.getByTestId('btn.profile.settings', { visible: true }));
  await screen.getByTestId('btn.profile.settings', { visible: true }).tap();
  await expect(screen.getByTestId('screen.settings', { visible: true })).toBeVisible();
  await screen.scrollUntilVisible(screen.getByTestId('btn.settings.language', { visible: true }));
  await screen.getByTestId('btn.settings.language', { visible: true }).tap();
  await screen.getByTestId('lang.de', { visible: true }).tap();
  await expect(screen.getByText('Sprache', { visible: true })).toBeVisible();
  await screen.getByTestId('lang.fr', { visible: true }).tap();
  await expect(screen.getByText('Langue', { visible: true })).toBeVisible();
  await app.screenshot('release-language-french');
  await app.restart();
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await screen.scrollUntilVisible(screen.getByTestId('btn.profile.settings', { visible: true }));
  await screen.getByTestId('btn.profile.settings', { visible: true }).tap();
  await screen.scrollUntilVisible(screen.getByTestId('btn.settings.language', { visible: true }));
  await screen.getByTestId('btn.settings.language', { visible: true }).tap();
  await expect(screen.getByText('Langue', { visible: true })).toBeVisible();
  await app.screenshot('release-language-persisted');
});

// Nine spaced samples and two return screenshots can take this journey
// past the normal two minutes. Keep every playback assertion on its own deadline.
const measureAndroidMemory = process.env.E2E_PLATFORM === 'android' && process.env.E2E_ANDROID_MEMORY === '1';

test('Meditation release plays a bundled session, seeks exactly fifteen seconds and keeps its resume position',
  measureAndroidMemory ? { timeout: 210_000 } : {}, async ({ app, screen, platform, device }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
  const openSession = () => openFirstSearchSession({ screen, platform });
  await openSession();
  await screen.getByTestId('btn.session.play', { visible: true }).tap();
  await expect(screen.getByTestId('screen.player', { visible: true })).toBeVisible();
  await expect(screen.getByRole('button', 'Pause', { visible: true })).toBeVisible();
  const position = screen.getByTestId('text.player.position', { visible: true });
  await expect(position).not.toHaveText('0:00');
  const toggle = screen.getByTestId('btn.player.toggle', { visible: true });
  await showControls(screen);
  if (platform === 'android') await tapWhenStill(toggle);
  else await toggle.tap();
  await expect(screen.getByRole('button', /^(Play|Lecture)$/, { visible: true })).toBeVisible();
  const elapsed = () => position.textContent().then(text => {
    const parts = (text ?? '').split(':').map(Number);
    return parts.length === 2 ? parts[0] * 60 + parts[1] : Number.NaN;
  });
  const paused = await elapsed();
  await screen.getByTestId('btn.player.forward', { visible: true }).tap();
  await expect.poll(elapsed).toBe(paused + 15);
  await app.screenshot('release-audio-paused-after-seek');
  await screen.getByTestId('btn.player.close', { visible: true }).tap();
  await expect(screen.getByTestId('screen.session', { visible: true })).toBeVisible();
  await app.restart();
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
  await openSession();
  await screen.getByTestId('btn.session.play', { visible: true }).tap();
  await expect(screen.getByRole('button', 'Pause', { visible: true })).toBeVisible();
  await expect.poll(elapsed).toBeGreaterThanOrEqual(paused + 15);
  await expect.poll(elapsed).toBeLessThan(paused + 30);
  await app.screenshot('release-audio-resumed');
  if (measureAndroidMemory) {
    await showControls(screen);
    const before = await elapsed();
    const duration = await recordAndroidMemory(device, 'meditation');
    await expect(screen.getByRole('button', 'Pause', { visible: true })).toBeVisible();
    // Resuming a paused track would still show Pause. Check that the time
    // spent on the Android home screen also counted as playback.
    await showControls(screen);
    const after = await elapsed();
    expect(after - before).toBeGreaterThanOrEqual(Math.floor(duration) - 2);
    await app.screenshot('release-player-after-background');
    await showControls(screen);
    await screen.getByTestId('btn.player.close', { visible: true }).tap();
    await expect(screen.getByTestId('screen.session', { visible: true })).toBeVisible();
    // Let the artwork fade in and verify the mini-player still advances.
    const remaining = screen.getByTestId('mini.remaining', { visible: true });
    await expect(remaining).toHaveText(/\d+:\d{2}/);
    for (let tick = 0; tick < 2; tick++) {
      const previous = await remaining.textContent();
      await expect(remaining).not.toHaveText(previous ?? '');
    }
    await app.screenshot('release-session-after-background');
  }
});

// Erase cleared storage only: the saved session stayed in memory, showed again
// right after a new onboarding and was written back by the next change.
test('Meditation release erases its data and a new onboarding starts from nothing', { tags: ['persistence'] }, async ({ app, screen, platform }) => {
  await app.open();
  await app.clearState();
  await meditationJourney(app, screen, platform === 'ios');
  await openFirstSearchSession({ screen, platform });
  await screen.getByTestId('btn.session.favorite', { visible: true }).tap();
  // The iOS Simulator runs Méditation in French, the Android emulator in English.
  await expect(screen.getByRole('button', /^(Saved|Enregistrée)$/, { visible: true })).toBeVisible();
  await app.restart();
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  const savedLabel = /^(Favorites|Favourites|Favoris)$/;
  const saved = screen.getByRole('button', /^(Favorites|Favourites|Favoris)/, { visible: true });
  await screen.scrollUntilVisible(saved);
  await expect(saved).toHaveText(/^(Favorites|Favourites|Favoris) · 1$/);
  await screen.scrollUntilVisible(screen.getByTestId('btn.profile.settings', { visible: true }));
  await screen.getByTestId('btn.profile.settings', { visible: true }).tap();
  await screen.getByRole('button', /^(Your profile|Ton profil)/, { visible: true }).tap();
  const erase = screen.getByRole('button', /^(Erase my data|Effacer mes données)$/, { visible: true });
  await screen.scrollUntilVisible(erase);
  await erase.tap();
  await expect(screen.getByText(/^(Erase everything\?|Tout effacer\s\?)$/, { visible: true })).toBeVisible();
  await screen.getByRole('button', /^(erase|effacer)$/i, { visible: true }).tap();
  await expect(screen.getByTestId('screen.welcome', { visible: true })).toBeVisible();
  // No restart: what the app still holds in memory is the point.
  await meditationJourney(app, screen, platform === 'ios', false);
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await screen.scrollUntilVisible(saved);
  await expect(saved).toHaveText(savedLabel);
  await app.restart();
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await screen.scrollUntilVisible(saved);
  await expect(saved).toHaveText(savedLabel);
  await app.screenshot('release-erase-starts-from-nothing');
});
