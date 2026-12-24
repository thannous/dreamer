import type { Page } from 'playwright/test';
import { webEngine } from '../web-engine';
import { surfaceOf, test } from '@e2e-dev/web';
import { expect, type Screen } from 'e2e';
import { isolateWeb } from '../web-fixtures';
import { meditationJourney } from '../journeys';

test('Meditation compact navigation keeps every destination reachable with reduced motion', { tags: ['accessibility'] }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await browser.setViewport({ width: 320, height: 740 });
  await browser.emulateMedia({ reducedMotion: 'reduce' });
  await app.open();
  await meditationJourney(app, screen);
  for (const width of [320, 390, 768]) {
    await browser.setViewport({ width, height: 844 });
    for (const tab of ['search', 'breathe', 'profile', 'home']) {
      const control = screen.getByTestId(`tab.${tab}`, { visible: true });
      const bounds = await control.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
      expect(bounds!.height).toBeGreaterThanOrEqual(44);
      await control.tap();
      await expect(screen.getByTestId(`screen.${tab}`, { visible: true })).toBeVisible();
    }
  }
  await app.screenshot('meditation-compact-navigation');
});

// SDK taps round to whole CSS pixels: stay 2 px inside the bar's right edge, or the
// tap can land just past it and miss the seek.
// By the lake the controls leave after five quiet seconds. As a listener would,
// touch the screen first when they are gone.
async function showControls(screen: Screen) {
  const reveal = screen.getByTestId('btn.player.reveal');
  if (await reveal.count()) await reveal.tap();
}

async function seekNearEnd(screen: Screen) {
  await showControls(screen);
  const slider = screen.getByRole('slider', 'Playback position', { visible: true });
  const bounds = await slider.boundingBox();
  if (!bounds) throw new Error('Playback seek control is not visible.');
  await slider.tap({ position: { x: bounds.width - 2, y: bounds.height / 2 } });
}

// CI probes Metro /status before the first static route compiles. The 180s test
// and config.timeout lifecycle budgets cover cold app.open() and restart;
// app methods use config.timeout, capped by the remaining test budget.
test('Meditation onboarding persists and tabs, editorial path, history and world settings remain reachable', { timeout: 180_000 }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen);
  // The merged editorial path and supporting pages must remain reachable.
  await screen.getByTestId('btn.journey.open', { visible: true }).tap();
  await expect(screen.getByTestId('screen.journey', { visible: true })).toBeVisible();
  await expect(screen.getByTestId('journey.step.sleep-descent')).toBeVisible();
  await screen.getByTestId('btn.journey.session.sleep-descent').tap();
  await expect(screen.getByTestId('screen.session', { visible: true })).toBeVisible();
  await app.open('/');
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await screen.getByTestId('btn.history.open').tap();
  await expect(screen.getByTestId('screen.history', { visible: true })).toBeVisible();
  await app.open('/settings');
  await expect(screen.getByTestId('screen.settings', { visible: true })).toBeVisible();
  await screen.getByTestId('btn.settings.world').tap();
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
  await app.screenshot('editorial-path-history-and-world-settings');
});

test('Meditation simulates a one-time universe purchase and keeps access after restart', { tags: ['purchases', 'persistence'] }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen, false, false);

  const worldName = screen.getByTestId('home.world.name', { visible: true });
  const worldToggle = screen.getByTestId('home.world-switcher.toggle', { visible: true });
  const tide = screen.getByRole('radio', 'Deep tide', { exact: true, visible: true });
  await worldToggle.tap();
  await expect(tide.getByText('0,99 €', { exact: true })).toBeVisible();
  await tide.tap();
  await screen.getByTestId('home.journey.cta', { visible: true }).tap();
  await expect(screen.getByTestId('screen.worldPurchase', { visible: true })).toBeVisible();
  const buy = screen.getByTestId('btn.worldPurchase.buy', { visible: true });
  await expect(buy).toHaveText(/Get · 0,99\s€/);
  await buy.tap();

  await expect(worldName).toHaveText('Deep tide');
  const owned = screen.getByTestId('home.world.owned', { visible: true });
  await expect(owned).toBeVisible();
  await app.restart();
  await expect(owned).toBeVisible();
  await screen.getByTestId('home.journey.details', { visible: true }).tap();
  await expect(screen.getByTestId('screen.session', { visible: true })).toBeVisible();
  await app.screenshot('meditation-purchased-universe-session');
});

test('Meditation applies the selected free universe theme and restores it after restart', { tags: ['appearance', 'persistence'] }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen, false, false);

  const worldName = screen.getByTestId('home.world.name', { visible: true });
  const worldNameColor = () => browser.evaluate(() => {
    const heading = document.querySelector('[data-testid="home.world.name"]');
    return heading ? getComputedStyle(heading).color : null;
  });
  await expect(worldName).toHaveText('Constellation');
  await expect.poll(worldNameColor).toBe('rgb(255, 249, 239)');
  await screen.getByTestId('home.world-switcher.toggle', { visible: true }).tap();
  await screen.getByRole('radio', 'Inner dawn', { exact: true, visible: true }).tap();

  await expect(worldName).toHaveText('Inner dawn');
  await expect.poll(worldNameColor).toBe('rgb(50, 35, 50)');
  await app.restart();
  await expect(worldName).toHaveText('Inner dawn');
  await expect.poll(worldNameColor).toBe('rgb(50, 35, 50)');
  await app.screenshot('meditation-inner-dawn-theme');
});

test('Meditation finds a session, persists its favourite after restart and persists its removal', { tags: ['library', 'persistence'] }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen);
  await screen.getByTestId('tab.search', { visible: true }).tap();
  await screen.getByTestId('btn.search.duration.10', { visible: true }).tap();
  await expect(screen.getByText('7 sessions', { exact: true })).toBeVisible();
  await expect(screen.getByText('Falling asleep in five', { exact: true })).toHaveCount(0);
  await expect(screen.getByText('The body settling', { exact: true })).toHaveCount(0);
  await screen.getByTestId('option.session.sleep-descent', { visible: true }).tap();
  const favorite = screen.getByTestId('btn.session.favorite', { visible: true });
  await favorite.tap();
  await expect(screen.getByRole('button', 'Saved', { exact: true, visible: true })).toBeVisible();
  await app.restart();
  await app.open('/favorites');
  const saved = screen.getByTestId('favorites.session.sleep-descent', { visible: true });
  await expect(saved).toHaveCount(1);
  await saved.tap();
  await expect(screen.getByRole('button', 'Saved', { exact: true, visible: true })).toBeVisible();
  await favorite.tap();
  await expect(screen.getByRole('button', 'Save', { exact: true, visible: true })).toBeVisible();
  await app.restart();
  await app.open('/favorites');
  await expect(saved).toHaveCount(0);
  await expect(screen.getByText('Nothing saved yet', { exact: true, visible: true })).toBeVisible();
  await app.screenshot('favourite-removal-persisted');
});

// A seek changes the playhead, never the number of seconds practised.
test('Meditation starts in one tap and skips do not earn a practice', { tags: ['journey', 'persistence'], timeout: 180_000 }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen);
  const ritual = screen.getByTestId('home.journey.ritual-title', { visible: true });
  await expect(ritual).toHaveText('Bringing the breath down');
  await expect(screen.getByTestId('home.place.name')).toHaveText('By the lake');
  await expect(screen.getByTestId('home.journey.cue')).toBeVisible();
  await screen.getByTestId('home.journey.cta', { visible: true }).tap();
  await expect(screen.getByTestId('player.arrival')).toHaveText('Here you are, by the lake.');
  await expect(screen.getByTestId('narration.voice')).toBeVisible();
  await expect(screen.getByTestId('btn.player.reveal')).toBeVisible();
  await showControls(screen);
  await expect(screen.getByTestId('btn.player.reveal')).toHaveCount(0);
  await screen.getByTestId('btn.player.guide').tap();
  await expect(screen.getByTestId('player.arrival')).toHaveCount(0);
  await expect(screen.getByTestId('narration.text')).toHaveCount(0);
  await expect(screen.getByTestId('narration.voice')).toHaveCount(0);
  await expect(screen.getByTestId('text.player.position', { visible: true })).not.toHaveText('0:00');
  await seekNearEnd(screen);
  await expect(screen.getByTestId('screen.sessionComplete', { visible: true })).toBeVisible();
  await expect(screen.getByTestId('btn.complete.reminder')).toHaveCount(0);
  await screen.getByTestId('btn.complete.home', { visible: true }).tap();
  await app.restart();
  await expect(ritual).toHaveText('Bringing the breath down');
  await screen.getByTestId('tab.profile', { visible: true }).tap();
  await screen.getByTestId('btn.history.open').tap();
  await expect(screen.getByTestId('history.empty')).toBeVisible();
  await expect(screen.getByTestId(/^history\.entry\./)).toHaveCount(0);
  await app.screenshot('no-practice-after-seek');
});

test('Meditation resumes audio after restart, completes it and records history and streak only once', { tags: ['audio', 'recovery', 'persistence'], timeout: 180_000 }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen);
  await screen.getByTestId('tab.search', { visible: true }).tap();
  await screen.getByTestId('option.session.sleep-descent', { visible: true }).tap();
  await screen.getByTestId('btn.session.play', { visible: true }).tap();
  const position = screen.getByTestId('text.player.position', { visible: true });
  await expect(position).not.toHaveText('0:00');
  const timer = screen.getByTestId('btn.player.timer', { visible: true });
  const timerOptions = screen.getByTestId('player.timer.options');
  await expect(timerOptions).toHaveCount(0);
  await showControls(screen);
  await timer.tap();
  await screen.getByRole('button', 'In 5 min', { exact: true, visible: true }).tap();
  await expect(timer).toHaveText(/5 min/);
  await expect(timerOptions).toHaveCount(0);
  await showControls(screen);
  await timer.tap();
  await screen.getByRole('button', 'End of session', { exact: true, visible: true }).tap();
  await expect(timer).toHaveText(/End of session/);
  await showControls(screen);
  await screen.getByTestId('btn.player.toggle', { visible: true }).tap();
  await expect(screen.getByRole('button', 'Play', { exact: true, visible: true })).toBeVisible();
  const elapsed = () => position.textContent().then(text => {
    const [minutes, seconds] = (text ?? '').split(':').map(Number);
    return minutes * 60 + seconds;
  });
  const paused = await elapsed();
  await screen.getByTestId('btn.player.forward', { visible: true }).tap();
  await expect.poll(elapsed).toBe(paused + 15);
  await screen.getByTestId('btn.player.close', { visible: true }).tap();
  // Returning from the detail button resumes a paused handle, without a second tap.
  await screen.getByTestId('btn.session.play', { visible: true }).tap();
  await expect.poll(elapsed).toBeGreaterThan(paused + 15);
  await app.restart();
  await app.open('/session/sleep-descent');
  // Run the mock audio interval under the page clock, preserving every
  // playback tick. Seeking to the last seconds can no longer earn a streak.
  const clock = (surfaceOf(webEngine)!.page() as unknown as Page).clock;
  await clock.install();
  await screen.getByTestId('btn.session.play', { visible: true }).tap();
  await expect.poll(elapsed).toBeGreaterThanOrEqual(paused + 15);
  await expect.poll(elapsed).toBeLessThan(paused + 30);
  for (let ran = 0; ran < 600_000; ran += 5_000) await clock.runFor(5_000);
  await expect(screen.getByTestId('screen.sessionComplete', { visible: true })).toBeVisible();
  await expect(screen.getByTestId('btn.complete.reminder')).toBeVisible();
  await screen.getByTestId('btn.complete.home', { visible: true }).tap();
  await screen.getByTestId('btn.journey.open', { visible: true }).tap();
  await expect(screen.getByTestId('journey.step.sleep-descent')).toContainText('Already practised');
  await expect(screen.getByTestId('journey.complete')).toContainText('1 of 3');
  for (let restart = 0; restart < 2; restart++) {
    await app.restart();
    await screen.getByTestId('tab.profile', { visible: true }).tap();
    await expect(screen.getByTestId('text.profile.streak', { visible: true })).toHaveText(/· 1$/);
    await screen.getByTestId('btn.history.open', { visible: true }).tap();
    await expect(screen.getByTestId(/^history\.entry\./, { visible: true })).toHaveCount(1);
    await expect(screen.getByTestId('history.entry.0')).toContainText('Bringing the breath down');
  }
  await app.screenshot('one-completion-history-after-two-restarts');
});

test('Meditation free timer previews and edits a mix without resuming paused playback', { tags: ['audio', 'journey'], timeout: 180_000 }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen);
  const control = (id: string) => screen.getByTestId(id, { visible: true });
  await control('btn.home.studio.open').tap();
  await control('btn.studio.minutes.5').tap();
  await control('btn.studio.more').tap();
  await expect(control('studio.minutes')).toHaveText('6');
  await control('btn.studio.primary').tap();
  await control('btn.studio.sound.embers').tap();
  await control('btn.studio.secondary').tap();
  await control('btn.studio.sound.rain').tap();
  await control('btn.studio.preview').tap();
  await expect(control('btn.studio.preview')).toHaveText(/Stop preview/);
  await control('btn.studio.start').tap();
  const elapsed = control('text.player.position');
  await expect(elapsed).not.toHaveText('0:00');
  await showControls(screen);
  await control('btn.player.toggle').tap();
  const paused = await elapsed.textContent();
  await control('btn.player.mix').tap();
  await expect(control('btn.studio.primary')).toHaveText(/Wood fire/);
  await control('btn.studio.secondary').tap();
  await control('btn.studio.sound.none').tap();
  await control('btn.mix.apply').tap();
  await expect(screen.getByTestId('player.mix')).toHaveCount(0);
  await control('btn.player.mix').tap();
  await expect(control('btn.studio.secondary')).toHaveText(/None/);
  await control('btn.mix.close').tap();
  await expect(elapsed).toHaveText(paused!);
  await control('btn.player.toggle').tap();
  await expect(elapsed).not.toHaveText(paused!);
  await app.screenshot('custom-timer-resumed');
});

test('Meditation discovers guidance, reads a bedtime story and resumes a seven-day program', { tags: ['journey', 'persistence'], timeout: 180_000 }, async ({ app, screen, browser }) => {
  await isolateWeb(browser, app);
  await app.open();
  await meditationJourney(app, screen);
  const control = (id: string) => screen.getByTestId(id, { visible: true });
  await control('tab.search').tap();
  await control('btn.search.guided').tap();
  await expect(screen.getByText('12 sessions', { exact: true })).toBeVisible();
  await control('btn.search.clear').tap();
  await control('btn.search.stories.open').tap();
  await control('btn.stories.story-tide').tap();
  await control('btn.session.play').tap();
  await expect(control('narration.text')).toBeVisible();
  await showControls(screen);
  await control('narration.transcript').tap();
  await expect(control('narration.book')).toBeVisible();
  await control('narration.close').tap();
  await app.open('/');
  await control('btn.programs.open').tap();
  await control('btn.programs.night').tap();
  await expect(control('btn.programs.day.7')).toBeVisible();
  await control('btn.programs.start').tap();
  await control('btn.programs.pause').tap();
  await expect(control('btn.programs.resume')).toBeVisible();
  await app.restart();
  await app.open('/programs?program=night');
  await control('btn.programs.resume').tap();
  await control('btn.programs.session').tap();
  await control('btn.session.play').tap();
  // The place speaks for the first seventeen seconds, then the guidance does.
  await expect(control('player.arrival')).toBeVisible();
  await expect(control('narration.text')).toHaveText(/hollow your head/, { timeout: 30_000 });
  await app.screenshot('program-guided-day');
});
