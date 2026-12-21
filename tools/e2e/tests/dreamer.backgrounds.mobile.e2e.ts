import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { afterEach, test } from '@e2e-dev/mobile';
import { expect } from 'e2e';
import { openApp } from '../test-support/open-app';
import { controlCenter, homeTileSwipe, readingScrollArea, tapWhenStill, waitForNativeDismissal, waitUntilStill } from '../native-settle';
import { type NativeBackgroundFixtures, FLEET_PHONE, PHONE_SETTINGS_SKIP, restore, restoreDeviceSettings, billingSettings, billingTap, leaveGuidedStories, acceptAiConsent, declineVoicePack, acceptDreamerLink, openBackgroundRoute, openFloatingTab, submitIosSearch, waitForIosTopics } from '../dreamer-native-fixtures';

// The play button can be live while the dialog has black icons on midnight.
// Inspect the clock and wireless signal separately on the portrait phone pool.
// Stay clear of the cutout, the coloured battery and the film's own header.
async function checkFilmIcons(file: string, platform: string) {
  if (platform !== 'ios' && platform !== 'android') throw new Error('Film bar checks require a native phone.');
  const sharp: typeof import('sharp').default = createRequire(import.meta.url)('sharp');
  const image = sharp(file);
  const { width, height } = await image.metadata();
  const strip = Math.floor(height * (platform === 'ios' ? 0.05 : 0.03));
  for (const [left, right] of [[0.02, 0.28], [0.75, 0.87]]) {
    const pixels = await image.clone().extract({
      left: Math.floor(width * left), top: 0, width: Math.floor(width * (right - left)), height: strip,
    }).removeAlpha().greyscale().raw().toBuffer();
    // Require both near-white strokes and the night background. A blank strip,
    // a uniform white image or a dark-on-dark bar must never qualify.
    expect(pixels.filter(value => value >= 200).length / pixels.length).toBeGreaterThan(0.005);
    expect(pixels.filter(value => value <= 50).length / pixels.length).toBeGreaterThan(0.5);
  }
}

// The runner's xcrun shim binds every UI operation to this exact lease.
function simulatorTextSize(size?: string) {
  const udid = process.env.E2E_DEVICE;
  if (FLEET_PHONE || !process.env.E2E_SIMLOCK_LEASE_ID || !udid?.match(/^[a-f0-9-]{36}$/i)) {
    throw new Error('Text sizing requires an owned iOS simulator.');
  }
  return execFileSync('xcrun', ['simctl', 'ui', udid, 'content_size', ...(size ? [size] : [])],
    { encoding: 'utf8', timeout: 15_000 }).trim();
}

afterEach(restoreDeviceSettings);

let originalSize: string | undefined;
afterEach(async () => {
  if (originalSize) {
    simulatorTextSize(originalSize);
    expect(simulatorTextSize()).toBe(originalSize);
    originalSize = undefined;
  }
});

function enlargeSimulatorText() {
  const current = simulatorTextSize();
  if (!current || current === 'unknown' || current === 'unsupported') throw new Error('Unknown text size.');
  originalSize = current;
  simulatorTextSize('extra-extra-large');
  expect(simulatorTextSize()).toBe('extra-extra-large');
}

async function prepareBackgrounds({ app, screen, platform }: NativeBackgroundFixtures, mode: 'light' | 'dark') {
  await openApp(app);
  await acceptDreamerLink({ screen });
  // The guarded runner owns a disposable simulator and this synthetic profile.
  await app.clearState();
  await screen.getByTestId('btn.onboarding.intro.next', { visible: true }).tap();
  await leaveGuidedStories(screen);
  await screen.getByTestId('btn.onboarding.skip', { visible: true }).tap();
  await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
  const settings = screen.getByRole('button', /^(Settings|Paramètres)$/, { visible: true }).first();
  await screen.scrollUntilVisible(settings, { direction: 'up' });
  await settings.tap();
  await screen.getByTestId('quick-settings.language', { visible: true }).tap();
  await screen.getByTestId('quick-settings.language.fr', { visible: true }).tap();
  // Declining the voice pack preserves the selected UI language and the measured fixture.
  await declineVoicePack(screen, platform);
  await expect(screen.getByRole('radio', 'Français', { visible: true })).toBeChecked();
  await screen.getByTestId('quick-settings.close', { visible: true }).tap();
  await settings.tap();
  await screen.getByTestId(`quick-settings.theme.${mode}`, { visible: true }).tap();
  await expect(screen.getByRole('radio', mode === 'dark' ? 'Sombre' : 'Clair', { visible: true })).toBeChecked();
  await screen.getByTestId('quick-settings.close', { visible: true }).tap();
}

test('Dreamer native contextual backgrounds pilot captures both appearances', {
  tags: ['contextual-backgrounds'], timeout: 240_000,
  skip: process.env.E2E_NATIVE_MOCK_MODE !== 'true' ? 'Requires the owned synthetic Release profile.' : false,
}, async ({ app, screen, device, platform }) => {
  const fixtures = { app, screen, device, platform };
  for (const mode of ['light', 'dark'] as const) {
    await prepareBackgrounds(fixtures, mode);
    await screen.getByTestId('btn.recording.inputMode.text', { visible: true }).tap();
    await expect(screen.getByTestId('input.dreamTranscript', { visible: true })).toBeVisible();
    await app.screenshot(`native-pilot-capture-${mode}`);
    await screen.getByTestId('tab.home', { visible: true }).tap();
    await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
    await app.screenshot(`native-pilot-home-${mode}`);
    // Enter through the visible app action: an external URL can engage the
    // first-capture onboarding intent, which this synthetic guest has not completed.
    const sleepEntry = screen.getByTestId('btn.home.sleepSounds', { visible: true });
    await screen.scrollUntilVisible(sleepEntry);
    if (platform === 'ios') {
      const page = screen.getByTestId('screen.home', { visible: true });
      const tab = screen.getByTestId('tab.addDream', { visible: true });
      for (let move = 0; ; move += 1) {
        const swipe = homeTileSwipe(await waitUntilStill(sleepEntry), await tab.boundingBox(), await page.boundingBox());
        if (!swipe) break;
        if (move === 4) throw new Error('Sleep Sounds never cleared the Home carousel and tabs.');
        await screen.swipe(swipe);
      }
    }
    await sleepEntry.tap();
    await expect(screen.getByTestId('screen.sleepSounds', { visible: true })).toBeVisible();
    await app.screenshot(`native-pilot-sleep-${mode}`);
    await screen.getByTestId('sleep-sounds-back', { visible: true }).tap();
    await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
    await app.screenshot(`native-pilot-restored-bars-${mode}`);
  }
});

// Capture rises 16 points above the bar, whose cells are inset by another 7.
async function assertRitualClear(screen: NativeBackgroundFixtures['screen'], id: string) {
  const button = screen.getByTestId(id, { visible: true });
  await expect(button).toBeEnabled();
  const action = await waitUntilStill(button);
  const tab = await screen.getByTestId('tab.addDream', { visible: true }).boundingBox();
  if (!action || !tab) throw new Error('Missing Explorer action or navigation geometry.');
  expect(action.y).toBeGreaterThan(0);
  expect(action.y + action.height).toBeLessThanOrEqual(tab.y - 23);
}

test('Dreamer Explorer keeps both ritual actions reachable with enlarged text', {
  platforms: ['ios'], tags: ['contextual-backgrounds', 'explorer-ritual'], timeout: 240_000,
  skip: process.env.E2E_NATIVE_MOCK_MODE !== 'true' ? 'Requires the owned synthetic Release profile.'
    : FLEET_PHONE ? PHONE_SETTINGS_SKIP : false,
}, async ({ app, screen, device, platform }) => {
  enlargeSimulatorText();
  await prepareBackgrounds({ app, screen, device, platform }, 'light');
  const visible = (id: string) => screen.getByTestId(id, { visible: true });
  await visible('tab.home').tap();
  await expect(visible('screen.home')).toBeVisible();
  await openFloatingTab(screen, platform, 'tab.explore');
  const page = await waitUntilStill(visible('screen.explore'));
  const capture = await waitUntilStill(visible('tab.addDream'));
  if (!page || !capture) throw new Error('Missing Explorer viewport.');
  const x = page.x + page.width / 2;
  const height = capture.y - page.y;
  await screen.swipe({ from: { x, y: page.y + height * 0.8 }, to: { x, y: page.y + height * 0.2 }, duration: 700 });
  await assertRitualClear(screen, 'btn.explorer.ritual');
  await assertRitualClear(screen, 'explorer-change-ritual');
  await app.screenshot('native-explorer-large-text');
  await tapWhenStill(visible('explorer-change-ritual'));
  const close = visible('ritual-picker-close');
  // As in leaveGuidedStories, the iOS driver can mistake the sheet's
  // dimmer for an overlay. Send one touch to the measured close button.
  await expect(close).toHaveCount(1);
  await expect(close).toBeEnabled();
  await screen.tapAt(controlCenter(await waitUntilStill(close)));
  await waitForNativeDismissal(close);
  await expect(visible('screen.explore')).toBeVisible();
  await tapWhenStill(visible('btn.explorer.ritual'));
  await expect(screen.getByText('Rêver', { exact: true, visible: true }).first()).toBeVisible();
});

for (const mode of ['light', 'dark'] as const) {
  test(`Dreamer native contextual backgrounds matrix in ${mode}`, {
    tags: ['contextual-backgrounds'], timeout: 600_000,
    skip: process.env.E2E_NATIVE_MOCK_MODE !== 'true' ? 'Requires the owned synthetic Release profile.' : false,
  }, async ({ app, screen, device, platform }) => {
    const fixtures = { app, screen, device, platform };
    await prepareBackgrounds(fixtures, mode);
    await screen.getByTestId('btn.recording.inputMode.text', { visible: true }).tap();
    await expect(screen.getByTestId('input.dreamTranscript', { visible: true })).toBeVisible();
    await app.screenshot(`native-capture-${mode}`);
    for (const [tab, root, label] of [
      ['home', 'screen.home', 'home'],
      ['explore', 'screen.explore', 'explorer'],
    ]) {
      if (tab === 'explore') await openFloatingTab(screen, platform, 'tab.explore');
      else await screen.getByTestId(`tab.${tab}`, { visible: true }).tap();
      await expect(screen.getByTestId(root, { visible: true })).toBeVisible();
      if (tab === 'explore' && platform === 'ios') {
        // Shorter phones can require scrolling. Check the original portrait
        // regression before any swipe on this and larger iPhone layouts.
        const page = await waitUntilStill(screen.getByTestId(root, { visible: true }));
        if (!page) throw new Error('Missing Explorer viewport.');
        if (page.width >= 402 && page.height >= 874) await assertRitualClear(screen, 'btn.explorer.ritual');
      }
      await app.screenshot(`native-${label}-${mode}`);
    }
    await openFloatingTab(screen, platform, 'tab.stats');
    await expect(screen.getByTestId('screen.trends', { visible: true })).toBeVisible();
    await app.screenshot(`native-trends-${mode}`);
    // These are the installed app's supported routes, including the notification
    // entry and native-only audio screen. No private data or injected UI is used.
    for (const [route, root, label] of [
      ['dream-guides', 'screen.dreamGuides', 'guides'],
      ['symbol-dictionary', 'screen.symbolDictionary', 'symbols'],
      ['sleep-sounds', 'screen.sleepSounds', 'sleep'],
      ['weekly-recap', 'screen.weeklyRecap', 'weekly-recap'],
      ['auth/reset-password', 'screen.auth.resetPassword', 'reset-password'],
      ['settings', 'screen.settings', 'settings'],
    ]) {
      await openBackgroundRoute(fixtures, route);
      await expect(screen.getByTestId(root, { visible: true })).toBeVisible();
      await app.screenshot(`native-${label}-${mode}`);
    }
    const subscription = screen.getByTestId('settings-section-subscription', { visible: true });
    await screen.scrollUntilVisible(subscription); await subscription.tap();
    await expect(screen.getByTestId('screen.paywall', { visible: true })).toBeVisible();
    await app.screenshot(`native-paywall-${mode}`);
    await screen.getByTestId('btn.paywall.close', { visible: true }).tap();
    for (const [id, label] of [['starter', 'Rêver'], ['memory', 'Se souvenir'], ['lucid', 'Rêve lucide']]) {
      await openBackgroundRoute(fixtures, `ritual/${id}`);
      await expect(screen.getByText(label, { visible: true }).first()).toBeVisible();
      await app.screenshot(`native-ritual-${id}-${mode}`);
    }
    await openBackgroundRoute(fixtures, 'settings');
    await expect(screen.getByTestId('screen.settings', { visible: true })).toBeVisible();
    const signin = screen.getByTestId('settings-account-open-signin', { visible: true });
    await screen.scrollUntilVisible(signin, { direction: 'up' }); await signin.tap();
    await screen.getByTestId('btn.mockProfile.plus', { visible: true }).tap();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await openFloatingTab(screen, platform, 'tab.journal');
    await expect(screen.getByTestId('screen.journal', { visible: true })).toBeVisible();
    await app.screenshot(`native-journal-${mode}`);
    // The first French showcase entry already has exchanges and resumes Chat
    // directly. Pick an analysed entry without exchanges to exercise Reflection.
    const frenchShowcase = await screen.getByTestId(/^dream\.item\./, { visible: true })
      .filter({ hasText: 'La maison aux pièces inconnues' }).count() > 0;
    const title = frenchShowcase ? 'Je volais au-dessus des nuages' : 'The Infinite Library';
    const search = screen.getByTestId('input.searchDreams', { visible: true });
    await search.fill(title);
    if (platform === 'ios') await submitIosSearch(screen);
    else await device.dismissKeyboard();
    await expect(search).toHaveValue(title);
    const library = screen.getByTestId(/^dream\.item\./, { visible: true }).filter({
      hasText: title,
    });
    await expect(library).toHaveCount(1); await library.tap();
    const reflection = screen.getByTestId('component.dreamDetail.actionCard', { visible: true });
    await screen.scrollUntilVisible(reflection); await reflection.tap();
    await expect(screen.getByTestId('screen.dreamCategories', { visible: true })).toBeVisible();
    await app.screenshot(`native-reflection-${mode}`);
    await screen.getByTestId('btn.dreamCategory.symbols', { visible: true }).tap();
    await expect(screen.getByTestId('chat.input.message', { visible: true })).toHaveValue('Quelle image de ce rêve mérite un deuxième regard ?');
    await expect(screen.getByTestId('modal.aiConsent', { visible: true })).toHaveCount(0);
    await screen.getByTestId('chat.button.send', { visible: true }).tap();
    await acceptAiConsent(screen, platform);
    // The suggestions collapse after a choice and can be reopened.
    await expect(screen.getByTestId('chat.input.message', { visible: true })).toBeEnabled();
    if (platform === 'ios') {
      await waitForIosTopics(screen);
    } else {
      const topics = screen.getByTestId('btn.chat.quickTopics', { visible: true });
      await screen.scrollUntilVisible(topics, { direction: 'up' });
      await topics.tap();
      await expect(screen.getByTestId('quick-category-symbols', { visible: true })).toBeEnabled();
    }
    await app.screenshot(`native-dialogue-${mode}`);
  });
}

for (const mode of ['light', 'dark'] as const) {
  test(`Dreamer saved title stays readable on the way back in ${mode}`, {
    tags: ['contextual-backgrounds', 'reading-contrast'], timeout: 240_000,
    skip: process.env.E2E_NATIVE_MOCK_MODE !== 'true' ? 'Requires the owned synthetic Release profile.'
      : FLEET_PHONE ? PHONE_SETTINGS_SKIP : false,
  }, async ({ app, screen, device, platform }) => {
    // Reproduce the original light page at its usual size, then stress the same
    // crossing in dark mode with Dynamic Type two steps above the default.
    if (platform === 'ios' && mode === 'dark') {
      enlargeSimulatorText();
    }
    await prepareBackgrounds({ app, screen, device, platform }, mode);
    const visible = (id: string) => screen.getByTestId(id, { visible: true });
    await billingSettings(screen);
    await billingTap(screen, 'settings-account-open-signin', 'up');
    await visible('btn.mockProfile.existing').tap();
    await expect(visible('screen.recording')).toBeVisible();

    // A long title and an exhausted allowance reproduce the original saved page
    // without an illustration, an analysis or a purchase.
    const story = 'Je marche sur le sable. Le mot <lune> apparaît dans le ciel.';
    await visible('btn.recording.inputMode.text').tap();
    const editor = visible('input.dreamTranscript');
    await editor.fill(story);
    if (platform === 'ios') await screen.getByText('Noctalia', { exact: true, visible: true }).tap();
    else await device.dismissKeyboard();
    await expect(editor).toHaveValue(story);
    await billingTap(screen, 'btn.saveDream');
    await expect(visible('screen.dreamDetail')).toBeVisible();
    await tapWhenStill(visible('btn.dream.primaryCta'));
    await expect(visible('screen.paywall')).toBeVisible();
    await tapWhenStill(visible('btn.paywall.close'));
    await expect(screen.getByTestId('screen.paywall')).toBeHidden();
    const page = visible('journal.detail.readingScroll');
    const heading = visible('component.metadataCard');
    const original = visible('btn.navigateJournal');
    const floating = visible('journal.detail.returnTab');
    const dock = visible('component.dreamDetail.actionDock');
    const prose = visible('text.dreamDetail.transcript');
    await expect(page).toBeVisible();
    await expect(original).toBeEnabled();
    await expect(heading).toBeVisible();
    await expect(floating).toHaveCount(0);
    await app.screenshot(`native-reading-${mode}-top`);

    // Scale drags from measured controls, not iOS points or Android pixels.
    // First prove the return button actually reappears below the heading.
    const back = await waitUntilStill(original);
    if (!back || back.height <= 0) throw new Error('Missing header geometry.');
    const drag = async (heights: number, duration: number) => {
      const { x, top, bottom } = await readingScrollArea(page, dock);
      const middle = (top + bottom) / 2;
      const half = Math.sign(heights) * Math.min(Math.abs(heights) * back.height / 2, (bottom - top) / 4);
      await screen.swipe({ from: { x, y: middle - half }, to: { x, y: middle + half }, duration });
    };
    await drag(-7, 950);
    await expect(prose).toBeVisible();
    await waitUntilStill(prose);
    expect((await prose.textContent())?.replace(/\uFFFC/g, '')).toBe(story);
    await drag(1.5, 650);
    await expect(floating).toBeEnabled();
    const tab = await waitUntilStill(floating);
    if (!tab) throw new Error('Missing floating return geometry.');
    await app.screenshot(`native-reading-${mode}-return`);

    // A long title's last line can enter the status fade well before the first
    // line reaches the return control. Stop with its top inside the old button.
    for (let move = 0; ; move += 1) {
      const title = await heading.count() ? await waitUntilStill(heading) : null;
      if (title && title.x < tab.x + tab.width && title.x + title.width > tab.x
        && title.y >= tab.y && title.y < tab.y + tab.height * 0.6) break;
      if (move === 16 || (title && title.y >= tab.y + tab.height * 0.6)) {
        throw new Error('The first line never crossed the measured return button.');
      }
      // Leave room for the gesture's touch slop, including on high-density Android.
      const distance = title ? (tab.y - title.y + tab.height * 0.3) / back.height : 1.25;
      await drag(Math.max(0.5, Math.min(1.25, distance)), 600);
      await waitUntilStill(prose);
    }
    await expect(floating).toHaveCount(0);
    await app.screenshot(`native-reading-${mode}-heading`);
    await drag(5, 650);
    await expect(original).toBeEnabled();
    await expect(floating).toHaveCount(0);

    // Reopen the saved card via the Journal. Angle brackets belong to the
    // dreamer, even when they look like a tag to a Markdown renderer.
    await tapWhenStill(original);
    await expect(visible('screen.journal')).toBeVisible();
    const search = visible('input.searchDreams');
    const words = 'Je marche sur le sable';
    await search.fill(words);
    if (platform === 'ios') await submitIosSearch(screen);
    else await device.dismissKeyboard();
    await expect(search).toHaveValue(words);
    const card = screen.getByTestId(/^dream\.item\./, { visible: true }).filter({ hasText: words });
    await expect(card).toHaveCount(1);
    await tapWhenStill(card);
    await expect(visible('screen.dreamDetail')).toBeVisible();
    await screen.scrollUntilVisible(prose);
    const text = await waitUntilStill(prose);
    if (text && text.y + text.height > (await readingScrollArea(page, dock)).bottom) await drag(-3, 750);
    const reopened = await waitUntilStill(prose);
    const { top, bottom } = await readingScrollArea(page, dock);
    if (!reopened || reopened.y < top || reopened.y + reopened.height > bottom) {
      throw new Error('Part of the reopened story is outside the visible reading area.');
    }
    // Remove only the native object marker after the drop cap, preserving <lune>.
    expect((await prose.textContent())?.replace(/\uFFFC/g, '')).toBe(story);
    await app.screenshot(`native-reading-${mode}-reopened`);
  });
}

for (const mode of ['light', 'dark'] as const) {
  test(`Dreamer restores the guide after the memory film in ${mode}`, {
    tags: ['contextual-backgrounds', 'film-contrast'], timeout: 240_000,
    skip: process.env.E2E_NATIVE_MOCK_MODE !== 'true' ? 'Requires the owned synthetic Release profile.'
      : FLEET_PHONE ? PHONE_SETTINGS_SKIP : false,
  }, async ({ app, screen, device, platform }) => {
    const fixtures = { app, screen, device, platform };
    await prepareBackgrounds(fixtures, mode);
    // Exercise both mismatches between an explicit app choice and the host OS.
    restore.appearance = true;
    await device.setAppearance(mode === 'light' ? 'dark' : 'light');
    await openBackgroundRoute(fixtures, 'dream-guides');
    const catalogue = screen.getByTestId('screen.dreamGuides', { visible: true });
    const guide = screen.getByTestId('screen.dreamGuideDetail', { visible: true });
    const open = screen.getByTestId('film.open.memory', { visible: true });
    const close = screen.getByTestId('film.close', { visible: true });
    await expect(catalogue).toBeVisible();
    await billingTap(screen, 'dream-guide-remember-dreams');
    await expect(guide).toBeVisible();
    await screen.scrollUntilVisible(open);
    await waitUntilStill(open);
    await app.screenshot(`native-film-${mode}-before`);
    await open.tap();
    await expect(close).toBeVisible();
    // Require a loaded film, not the loading mask or the fallback text.
    await expect(screen.getByTestId('film.toggle', { visible: true })).toBeEnabled({ timeout: 30_000 });
    await expect(screen.getByRole('button', 'Mettre en pause', { visible: true })).toBeVisible();
    const playing = await app.screenshot(`native-film-${mode}-playing`);
    await checkFilmIcons(playing, platform);
    await tapWhenStill(close);
    await expect(close).toHaveCount(0);
    await expect(guide).toBeVisible();
    await expect(open).toBeEnabled();
    await waitUntilStill(open);
    await app.screenshot(`native-film-${mode}-restored`);
  });
}
