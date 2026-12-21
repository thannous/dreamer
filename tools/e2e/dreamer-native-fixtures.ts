import { type Device } from '@e2e-dev/mobile';
import { expect, type TestFixtures } from 'e2e';
import { chatTopicsSwipe, choiceCenter, controlCenter, readingScrollArea, sameBox, tapWhenStill, waitForNativeDismissal, waitUntilStill } from './native-settle';
import { openApp } from './test-support/open-app';

export type NativeBackgroundFixtures = Pick<TestFixtures, 'app' | 'screen' | 'platform'> & { device: Device };

export async function waitForIosTopics(screen: NativeBackgroundFixtures['screen']) {
  const topics = screen.getByTestId('btn.chat.quickTopics', { visible: true });
  const chat = screen.getByTestId('component.chat.viewport', { visible: true });
  const back = screen.getByRole('button', 'Retour', { exact: true, visible: true });
  const input = screen.getByTestId('chat.input.message', { visible: true });
  await expect(screen.getByTestId('chat.loading')).toBeHidden();
  for (let moves = 0; ; moves += 1) {
    const area = await waitUntilStill(chat);
    const toggle = await topics.count() ? await waitUntilStill(topics) : null;
    const swipe = chatTopicsSwipe(toggle, area, await back.boundingBox(), await input.boundingBox());
    if (!swipe) break;
    if (moves === 10) throw new Error('Quick topics never cleared the chat header.');
    await screen.swipe(swipe);
  }
  // The composer unlocks and the thinking indicator disappears on the first
  // chunk. A suggested reply can still be streaming and moving the toggle.
  await expect(topics).toHaveAccessibleName('Une piste à explorer');
  await waitUntilStill(topics);
  if (await topics.inputValue() === 'collapsed') await topics.tap();
  await expect(topics).toHaveValue('expanded');
  await expect(screen.getByTestId('quick-category-symbols', { visible: true })).toBeEnabled();
  await expect(screen.getByRole('button', 'Symboles', { exact: true, visible: true })).toBeVisible();
}

// A fleet phone is someone's device and its release only uninstalls apps: a journey that
// changes a device-wide setting (airplane mode, appearance, orientation) runs on emulators and
// simulators only, so a lost lease cannot leave the phone changed.
export const FLEET_PHONE = process.env.E2E_SIMLOCK_PHYSICAL_GRANT === '1';

export const PHONE_SETTINGS_SKIP = 'Changes a device-wide setting; not on a fleet phone.';

// A failed or timed-out journey must not hand the next one a rotated or offline device. A
// finally block cannot promise that: a timed-out body's device calls are cancelled, while
// afterEach runs with its own budget. A journey sets its flag before it changes the state.
export const restore = { portrait: false, airplane: false, appearance: false };
export async function restoreDeviceSettings({ device }: { device: Device }) {
  if (restore.appearance) {
    restore.appearance = false;
    await device.setAppearance('light');
  }
  if (restore.portrait) {
    restore.portrait = false;
    await device.setOrientation('portrait');
  }
  if (restore.airplane) {
    restore.airplane = false;
    await device.setAirplaneMode(false);
  }
}

export async function billingTap(screen: TestFixtures['screen'], id: string, direction: 'up' | 'down' = 'down') {
  const target = screen.getByTestId(id, { visible: true });
  await screen.scrollUntilVisible(target, { direction });
  // The page can still glide when the target comes into view.
  await tapWhenStill(target);
}

export async function billingHome(screen: TestFixtures['screen']) {
  const recordingHome = screen.getByTestId('btn.recording.home', { visible: true });
  const home = screen.getByTestId('tab.home', { visible: true });
  if (await recordingHome.count()) await recordingHome.tap();
  else if (await home.count()) await home.tap();
  else {
    await billingTap(screen, 'settings.back', 'up');
    if (await recordingHome.count()) await recordingHome.tap();
    else await home.tap();
  }
  await expect(screen.getByTestId('screen.home', { visible: true })).toBeVisible();
}

/** iOS lists content behind the floating tab bar as the receiver of the tab's tap. */
export async function openFloatingTab(screen: TestFixtures['screen'], platform: TestFixtures['platform'],
  id: 'tab.home' | 'tab.journal' | 'tab.stats' | 'tab.explore') {
  const tab = screen.getByTestId(id, { visible: true });
  if (platform !== 'ios') return tab.tap();
  const to = { 'tab.home': 'screen.home', 'tab.journal': 'screen.journal', 'tab.stats': 'screen.trends', 'tab.explore': 'screen.explore' };
  const page = screen.getByTestId(to[id], { visible: true });
  const capture = screen.getByTestId('tab.addDream', { visible: true });
  await expect(page).toHaveCount(0);
  await expect(capture).toHaveCount(1);
  await expect(tab).toHaveCount(1);
  await expect(tab).toBeEnabled();
  await screen.tapAt(choiceCenter(await waitUntilStill(tab), await capture.boundingBox()));
  await expect(page).toBeVisible();
}

export async function billingSettings(screen: TestFixtures['screen']) {
  await billingHome(screen);
  await screen.getByTestId('btn.header.home.settings', { visible: true }).tap();
  await billingTap(screen, 'quick-settings.all');
  await expect(screen.getByTestId('screen.settings', { visible: true })).toBeVisible();
}

export type Control = ReturnType<TestFixtures['screen']['getByTestId']>;

/**
 * The keyboard's own Search key submits; a synthesized Enter can leave the driver waiting.
 * Once the simulator has seen a hardware key, iOS shows only its minimized bar, which has no
 * Search key and covers no result: the list already filters as the words are typed.
 */
export async function submitIosSearch(screen: TestFixtures['screen']) {
  const key = screen.getByTestId('Search', { visible: true });
  if (await key.count()) await key.tap();
}

/**
 * On iOS a synthesized scroll up in Settings can move nothing at all: just after the AI sheet
 * fades, and from the end of the page. A drag that starts just under the header, as a finger
 * does, moves the list every time. Android scrolls as asked.
 */
export async function settingsScrollUp({ screen, platform }: Pick<NativeBackgroundFixtures, 'screen' | 'platform'>, target: Control) {
  if (platform !== 'ios') {
    await screen.scrollUntilVisible(target, { direction: 'up' });
    return;
  }
  const page = await screen.getByTestId('screen.settings', { visible: true }).boundingBox();
  const header = await screen.getByTestId('settings.back', { visible: true }).boundingBox();
  if (!page || !header) throw new Error('Settings or their header have no geometry.');
  const x = page.x + page.width / 2;
  const from = header.y + header.height + 24;
  const to = from + Math.round(page.height * 0.35);
  for (let drag = 0; drag < 12 && await target.count() === 0; drag += 1) {
    await screen.swipe({ from: { x, y: from }, to: { x, y: to }, duration: 700 });
  }
  await expect(target).toBeVisible();
  // What just came in can still sit under the header: bring it fully below.
  const box = await target.boundingBox();
  if (box && box.y < from) await screen.swipe({ from: { x, y: from }, to: { x, y: 2 * from - box.y + 8 }, duration: 500 });
}

export async function billingGuest({ app, screen, platform }: NativeBackgroundFixtures) {
  await openApp(app);
  // The profile and device are owned synthetic QA data, checked by run.mjs.
  await app.clearState();
  await screen.getByTestId('btn.onboarding.intro.next', { visible: true }).tap();
  await leaveGuidedStories(screen);
  await screen.getByTestId('btn.onboarding.skip', { visible: true }).tap();
  await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
  await billingHome(screen);
  await screen.getByTestId('btn.header.home.settings', { visible: true }).tap();
  await billingTap(screen, 'quick-settings.language');
  await billingTap(screen, 'quick-settings.language.en');
  // A freshly reset Simlock emulator offers the English voice pack over the drawer.
  await declineVoicePack(screen, platform);
  await expect(screen.getByRole('radio', 'English', { visible: true })).toBeChecked();
  const close = screen.getByTestId('quick-settings.close', { visible: true });
  // Scrolled down to English, the drawer's own close sits under the iOS status bar, where a
  // tap only scrolls back up; the backdrop beside the drawer closes it the same way.
  if (platform === 'ios') await screen.getByRole('button', 'Close quick settings', { visible: true }).first().tap();
  else if (await close.count() === 1) await close.tap();
  else await screen.getByRole('button', 'Close quick settings', { visible: true }).tap();
  await expect(screen.getByTestId('quick-settings.drawer', { visible: true })).toHaveCount(0);
}

export async function leaveGuidedStories(screen: TestFixtures['screen']) {
  if (process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED !== 'true') return;
  const close = screen.getByTestId('btn.onboarding.feature.close', { visible: true });
  const leave = screen.getByRole('button', /^(Quitter|Leave|Sair|Salir|Esci|Verlassen)$/i, { visible: true });
  if (process.env.E2E_PLATFORM === 'ios') {
    // agent-device 0.22.7 reports the SwiftUI dimmer over this close button.
    // Send one real touch to its stable center and require the confirmation.
    await expect(close).toHaveCount(1);
    await expect(close).toBeEnabled();
    await expect(leave).toHaveCount(0);
    await screen.tapAt(controlCenter(await waitUntilStill(close)));
  } else {
    await tapWhenStill(close);
  }
  await expect(leave).toBeVisible();
  await leave.tap();
  await expect(close).toHaveCount(0);
  await expect(screen.getByTestId('btn.onboarding.skip', { visible: true })).toBeVisible();
}

/**
 * Dreamer's root layout mounts the Noctalia consent host, so this is `modal.aiConsent`, not `Alert.alert`.
 * Android asks nothing since 2026-10-29: the AI action itself records the grant.
 */
export async function acceptAiConsent(screen: TestFixtures['screen'], platform: TestFixtures['platform']) {
  if (platform === 'android') {
    await expect(screen.getByTestId('modal.aiConsent', { visible: true })).toHaveCount(0);
    return;
  }
  const modal = screen.getByTestId('modal.aiConsent', { visible: true });
  await expect(modal).toBeVisible();
  await expect(screen.getByTestId('component.aiConsent.card', { visible: true })).toBeVisible();
  // agent-device 0.22.7 rejects the exposed button on this iOS modal before dispatch.
  // Never swipe the backdrop (it declines). The caller also checks the requested AI result.
  await tapIosChoice(screen, 'btn.aiConsent.accept');
  await expect(modal).toHaveCount(0);
  await waitForNativeDismissal(modal);
}

async function tapIosChoice(screen: TestFixtures['screen'], id: 'btn.aiConsent.accept' | 'btn.dreamCaptureSeal.readLater') {
  const otherId = id === 'btn.aiConsent.accept' ? 'btn.aiConsent.decline' : 'btn.dreamCaptureSeal.readNow';
  const choice = screen.getByTestId(id, { visible: true });
  const other = screen.getByTestId(otherId, { visible: true });
  await expect(choice).toHaveCount(1);
  await expect(choice).toBeEnabled();
  await expect(other).toHaveCount(1);
  const otherFrame = await waitUntilStill(other);
  const frame = await waitUntilStill(choice);
  await expect(choice).toBeEnabled();
  expect(sameBox(otherFrame, await other.boundingBox())).toBe(true);
  await screen.tapAt(choiceCenter(frame, otherFrame));
}

export async function chooseReadLater(screen: TestFixtures['screen'], platform: TestFixtures['platform']) {
  if (platform === 'ios') {
    // The seal exposes the "Later" text as a separate receiver over its own button.
    await tapIosChoice(screen, 'btn.dreamCaptureSeal.readLater');
    await expect(screen.getByTestId('btn.dreamCaptureSeal.readLater', { visible: true })).toHaveCount(0);
  } else {
    await screen.getByTestId('btn.dreamCaptureSeal.readLater', { visible: true }).tap();
  }
}

/**
 * A fresh Android target offers the voice pack of a newly chosen language. The sheet opens
 * just after the tap, so it is awaited briefly rather than counted at once; iOS never shows it.
 * Counts, not waitFor: a waitFor that times out stays a failed step, which disqualifies the run.
 */
export async function declineVoicePack(screen: TestFixtures['screen'], platform: TestFixtures['platform']) {
  if (platform !== 'android') return;
  const cancel = screen.getByTestId('btn.offline-model.cancel', { visible: true });
  for (let wait = 0; wait < 10 && await cancel.count() === 0; wait += 1) await new Promise(resolve => setTimeout(resolve, 300));
  if (await cancel.count() === 0) return;
  await cancel.tap();
  await expect(cancel).toHaveCount(0);
}

export async function acceptDreamerLink({ screen }: Pick<TestFixtures, 'screen'>, destinationTestID?: string) {
  // iOS can show its confirmation after openLink returns. A link can also go straight to its destination.
  const prompt = screen.getByText(/^(Ouvrir dans|Open in).*Noctalia/, { visible: true });
  if (destinationTestID) {
    const destination = screen.getByTestId(destinationTestID, { visible: true });
    await expect.poll(async () => (await prompt.count()) + (await destination.count())).toBeGreaterThan(0);
  }
  if (await prompt.count() > 0) {
    await screen.getByRole('button', /^(Ouvrir|Open)$/, { visible: true }).tap();
  }
}

export async function openBackgroundRoute(fixtures: NativeBackgroundFixtures, route: string) {
  await fixtures.device.openLink(`noctalia:///${route}`);
  await acceptDreamerLink(fixtures);
}

/** The fixed panel can intercept the first viewport scroll before Edit even mounts. */
export async function openReadingEditor(screen: TestFixtures['screen'], platform: TestFixtures['platform']) {
  const dream = screen.getByTestId('screen.dreamDetail', { visible: true });
  await expect(dream).toBeVisible();
  const edit = screen.getByTestId('btn.editDream', { visible: true });
  const dock = screen.getByTestId('component.dreamDetail.actionDock', { visible: true });
  for (let scroll = 0; scroll <= 6; scroll += 1) {
    const { top, bottom, x } = await readingScrollArea(dream, dock);
    const rect = await edit.count() ? await edit.boundingBox() : null;
    if (rect && rect.y >= top && rect.y + rect.height <= bottom) break;
    if (scroll === 6) throw new Error('Edit never entered the clear reading area.');
    // Without a dock, starting near the bottom can trigger Android Home.
    const fromY = platform === 'android' ? bottom - (bottom - top) / 4 : bottom - 24;
    const toY = top + 100;
    if (fromY - toY < 80) throw new Error('Journal has no clear scroll region above its dock.');
    await screen.swipe({ from: { x, y: fromY }, to: { x, y: toY }, duration: 350 });
  }
  await expect(edit).toBeVisible();
  await expect(edit).toBeEnabled();
  await tapWhenStill(edit);
  await expect(screen.getByTestId('component.dreamEditor', { visible: true })).toBeVisible();
}

/**
 * Native visibility does not prove the dream page's fixed action dock leaves a control
 * uncovered: XCTest and UIAutomator both call a covered control visible, and a tap there
 * lands on the dock. When the dock overlaps it, drag the reading up by the overlap, then tap.
 */
export async function tapClearOfActionDock(screen: TestFixtures['screen'], control: ReturnType<TestFixtures['screen']['getByTestId']>) {
  await screen.scrollUntilVisible(control);
  const dock = screen.getByTestId('component.dreamDetail.actionDock', { visible: true });
  const overlap = async () => {
    const box = await control.boundingBox();
    const overlay = await dock.count() ? await dock.boundingBox() : null;
    if (!box) throw new Error('The control has no geometry.');
    const covered = !!overlay && box.x < overlay.x + overlay.width && box.x + box.width > overlay.x
      && box.y < overlay.y + overlay.height && box.y + box.height > overlay.y;
    return covered && overlay ? { box, top: overlay.y } : null;
  };
  for (let drag = 0; drag < 2; drag += 1) {
    const hidden = await overlap();
    if (!hidden) break;
    // A tall dock (a next step) can cover the middle of the screen, where a viewport swipe
    // starts and moves nothing: the finger goes down on the reading just above the dock.
    const x = hidden.box.x + hidden.box.width / 2;
    const from = hidden.top - 24;
    const to = Math.max(64, from - (hidden.box.y + hidden.box.height - hidden.top) - 48);
    await screen.swipe({ from: { x, y: from }, to: { x, y: to }, duration: 900 });
  }
  if (await overlap()) throw new Error('The fixed action dock still covers the control after scrolling the reading.');
  await control.tap();
}

// The iOS keyboard has no key that hides it, so a person taps Capture's title instead.
export async function dismissCaptureKeyboard({ screen, device, platform }: Pick<NativeBackgroundFixtures, 'screen' | 'device' | 'platform'>) {
  if (platform !== 'ios') {
    await device.dismissKeyboard();
    return;
  }
  const input = screen.getByTestId('input.dreamTranscript', { visible: true });
  const keyboardReturn = screen.getByTestId('Return', { visible: true });
  const title = screen.getByText(/^(Capture|Capturer|Capturar|Cattura|Aufnehmen|Registrar)$/, { visible: true }).first();
  // Once the simulator has seen a hardware key (the driver clears a field with Command-A), iOS
  // shows only its minimized bar, without Return: the focused story is what both states share.
  await expect(input).toBeFocused();
  const softKeyboard = await keyboardReturn.count() > 0;
  // Just after typing, the editor can still be scrolling into view, and a tap then only stops it.
  await title.tap();
  for (let tap = 1; tap < 3 && await keyboardReturn.count() > 0; tap += 1) await title.tap();
  await expect(keyboardReturn).toBeHidden();
  // React Native's scroll view ends editing on a touch outside only once a soft keyboard has
  // shown; with the minimized bar, as with any hardware keyboard, the story keeps its focus
  // and no keyboard covers the page.
  if (softKeyboard) await expect(input).not.toBeFocused();
}
