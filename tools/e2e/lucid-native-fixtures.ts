import type { Device } from '@e2e-dev/mobile';
import { expect, type TestFixtures } from 'e2e';
import { controlCenter, tapWhenStill, waitUntilStill } from './native-settle';

export type LucidNativeFixtures = Pick<TestFixtures, 'app' | 'screen' | 'platform'> & { device: Device };

export async function activateLucid({ app, screen, platform }: LucidNativeFixtures) {
  await app.open();
  await app.clearState();
  await screen.getByTestId('lucid-intro-skip', { visible: true }).tap();
  const next = screen.getByTestId('lucid-onboarding-continue', { visible: true });
  await expect(next).toBeDisabled();
  await screen.getByTestId('lucid-goal-improve_recall', { visible: true }).tap();
  await screen.scrollUntilVisible(screen.getByTestId('lucid-experience-beginner', { visible: true }));
  await screen.getByTestId('lucid-experience-beginner', { visible: true }).tap();
  // The button is mounted again when its missing-choice reason goes away. Until the new one
  // settles, the iOS probe finds « Continuer » covered by itself.
  await expect(next).toBeEnabled();
  await tapWhenStill(next);
  await expect(next).toBeDisabled();
  for (const field of ['lucid-sleep-bedtime', 'lucid-sleep-wake-time']) {
    await screen.getByTestId(field, { visible: true }).tap();
    // The dialog can also expose an input-mode button. Confirm by the localized text
    // inside the unnamed button, independent of the system dialog's order.
    const done = /^(Done|Terminé|Listo|Fertig|Fatto)$/;
    if (platform === 'android') {
      const confirm = screen.getByText(done, { visible: true });
      await expect(confirm).toHaveCount(1);
      await confirm.tap();
      await expect(screen.getByTestId(field, { visible: true })).toBeVisible();
    }
    else await screen.getByRole('button', done, { visible: true }).tap();
  }
  await screen.scrollUntilVisible(screen.getByTestId('lucid-wake-sensitivity-not_sensitive', { visible: true }));
  await screen.getByTestId('lucid-wake-sensitivity-not_sensitive', { visible: true }).tap();
  await expect(next).toBeEnabled();
  await next.tap();
  await expect(screen.getByTestId('lucid-onboarding-plan', { visible: true })).toBeVisible();
  await next.tap();
  await expect(screen.getByTestId('lucid-onboarding-local-first', { visible: true })).toBeVisible();
  await next.tap();
  await expect(screen.getByTestId('lucid-today', { visible: true })).toBeVisible();
}

/** Inside the suite, the iOS probe sometimes takes the shortcut's own icon, over its centre, for an
 * obstruction (2 of 2 on 7bcff750b, never by hand). Tap that point, as for a dream card's painting
 * in Dreamer: the page that opens is the proof. */
export async function openLucidNight({ screen, platform }: Pick<LucidNativeFixtures, 'screen' | 'platform'>) {
  const night = screen.getByTestId('lucid-tab-night', { visible: true });
  if (platform === 'ios') await screen.tapAt(controlCenter(await waitUntilStill(night)));
  else await night.tap();
  await expect(screen.getByTestId('lucid-night', { visible: true })).toBeVisible();
}

// The capture is confirmed by a native alert, which the web build cannot show.
export async function captureWrittenDream({ screen, device, platform }: LucidNativeFixtures, note: string) {
  await screen.getByTestId('lucid-tab-journal', { visible: true }).tap();
  await screen.getByTestId('lucid-journal-capture', { visible: true }).tap();
  await screen.getByTestId('lucid-morning-recall-text', { visible: true }).fill(note);
  if (platform === 'android') await device.dismissKeyboard();
  else {
    // The iPhone keyboard stays open over Save: the page must scroll it clear.
    const page = await screen.getByTestId('lucid-morning', { visible: true }).boundingBox();
    if (!page) throw new Error('The morning page has no geometry.');
    const x = page.x + page.width / 2;
    await screen.swipe({ from: { x, y: page.y + page.height * 0.4 }, to: { x, y: page.y + 60 }, duration: 700 });
  }
  await tapWhenStill(screen.getByTestId('lucid-morning-save', { visible: true }));
  // Android's alert shows its buttons in capitals (« DONE »).
  await screen.getByRole('button', /^(Terminé|Done)$/i, { visible: true }).tap();
  await expect(screen.getByTestId('lucid-morning', { visible: true })).toHaveCount(0);
}
