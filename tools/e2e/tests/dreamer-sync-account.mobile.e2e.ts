import { randomUUID } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { expect } from 'e2e';
import { controlCenter, tapWhenStill, waitForNativeDismissal, waitUntilStill } from '../native-settle';
import { test, nativeLogin, nativeSignOut, nativeJournal, nativeCapture, nativeDismissCaptureKeyboard, nativeSave, nativeTap, nativeTranscript,
  iosAccountAction, nativeRecordingAfterAuth, nativeSettings, type NativeFixtures } from '../native-backend-fixtures';

const options = { platforms: ['ios', 'android'], tags: ['native-real-backend'], timeout: 360_000 };
const IOS_TAB_TOUCH_CLEARANCE = 44;

test('Dreamer native offline creation and edit survive process restart and synchronize exactly once',
  { ...options, tags: [...options.tags, 'native-real-sync'] }, async ({ app, screen, device, platform, backend }) => {
    const fixtures = { app, screen, device, platform };
    await nativeLogin(fixtures);
    await nativeCapture(screen);
    const story = `Moon train ${randomUUID().slice(0, 8)} crosses a quiet lake.`;
    const revision = `${story} The door is blue.`;
    const blockedBefore = (await backend.transportState()).blocked;
    await backend.setOnline(false);
    try {
      await nativeSave(fixtures, story);
      const before = await backend.owner.from('dreams').select('id');
      expect(before.error).toBeNull();
      expect(before.data).toEqual([]);
      const edit = screen.getByTestId('btn.editDream', { visible: true });
      await screen.scrollUntilVisible(edit);
      // Native visibility does not establish that the fixed dock leaves the edit control
      // uncovered: XCTest and UIAutomator both call a covered control visible. Measure
      // before choosing a single scroll.
      const dock = screen.getByTestId('component.dreamDetail.actionDock', { visible: true });
      const geometry = async () => {
        const button = await edit.boundingBox();
        const hasDock = await dock.count();
        const overlay = hasDock ? await dock.boundingBox() : null;
        if (!button || (hasDock && !overlay)) throw new Error('Offline edit geometry is unavailable.');
        const covered = !!overlay && button.x < overlay.x + overlay.width
          && button.x + button.width > overlay.x && button.y < overlay.y + overlay.height
          && button.y + button.height > overlay.y;
        return { button, overlay, covered };
      };
      const beforeScroll = await geometry();
      console.info('[native-offline-edit-geometry]', JSON.stringify({ stage: 'before', ...beforeScroll }));
      if (beforeScroll.covered) {
        await screen.swipe({ direction: 'down', momentum: 'slow' });
        const afterScroll = await geometry();
        console.info('[native-offline-edit-geometry]', JSON.stringify({ stage: 'after', ...afterScroll }));
        if (afterScroll.covered) throw new Error('The fixed dock still covers Edit after one native scroll.');
      }
      await expect(edit).toBeEnabled();
      await edit.tap();
      await expect(screen.getByTestId('component.dreamEditor', { visible: true })).toBeVisible();
      const editorInput = screen.getByTestId('input.dreamTranscript', { visible: true });
      await expect(editorInput).toBeEnabled();
      await editorInput.fill(revision);
      if (platform === 'ios') await screen.getByTestId('btn.journal.dismissKeyboard', { visible: true }).tap();
      else await device.dismissKeyboard();
      await nativeTap(screen, 'btn.saveDreamEdit');
      await nativeTranscript(screen, revision);
      await app.restart();
      await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
      await nativeJournal(screen);
      const cards = screen.getByTestId(/^dream\.item\./, { visible: true });
      await expect(cards).toHaveCount(1);
      await cards.first().tap();
      await nativeTranscript(screen, revision);
      await expect.poll(async () => (await backend.transportState()).blocked).toBeGreaterThan(blockedBefore);
      expect((await backend.owner.from('dreams').select('id')).data).toEqual([]);
    } finally { await backend.setOnline(true); }
    // A process restart exercises durable queue replay after connectivity returns.
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await expect.poll(async () => {
      const result = await backend.owner.from('dreams').select('transcript');
      expect(result.error).toBeNull();
      return result.data?.map(row => row.transcript);
    }, { timeout: 60_000 }).toEqual([revision]);
    const first = await backend.owner.from('dreams').select('id,client_request_id').single();
    expect(first.error).toBeNull();
    expect(first.data!.client_request_id).toBeTruthy();
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await nativeJournal(screen);
    const cards = screen.getByTestId(/^dream\.item\./, { visible: true });
    await expect(cards).toHaveCount(1);
    await cards.first().tap();
    await nativeTranscript(screen, revision);
    const after = await backend.owner.from('dreams').select('id,client_request_id,transcript');
    expect(after.error).toBeNull();
    expect(after.data).toEqual([{ ...first.data!, transcript: revision }]);
  });

test('Dreamer native guest dream and draft survive real sign-in, reconnect and account isolation',
  { ...options, tags: [...options.tags, 'native-real-account'] }, async ({ app, screen, device, platform, backend }) => {
    const fixtures = { app, screen, device, platform };
    const marker = randomUUID().slice(0, 8);
    const story = `Guest lighthouse ${marker} over the sea.`;
    const draft = `Draft garden ${marker} behind a blue door.`;
    await nativeSave(fixtures, story);
    await nativeCapture(screen);
    await screen.getByTestId('input.dreamTranscript', { visible: true }).fill(draft);
    await nativeDismissCaptureKeyboard(fixtures);
    // Leave capture normally: its lifecycle flush makes the draft durable before Auth changes.
    await nativeLogin(fixtures);
    await expect.poll(async () => {
      const result = await backend.owner.from('dreams').select('transcript');
      expect(result.error).toBeNull();
      return result.data?.map(row => row.transcript);
    }).toEqual([story]);
    await nativeCapture(screen);
    await expect(screen.getByTestId('input.dreamTranscript', { visible: true })).toHaveValue(draft);
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await expect(screen.getByTestId('input.dreamTranscript', { visible: true })).toHaveValue(draft);
    await nativeSave(fixtures, draft);
    await expect.poll(async () => {
      const result = await backend.owner.from('dreams').select('transcript');
      expect(result.error).toBeNull();
      return result.data?.map(row => row.transcript).sort();
    }).toEqual([story, draft].sort());
    const ids = await backend.owner.from('dreams').select('id').order('id');
    expect(ids.error).toBeNull();
    expect(ids.data).toHaveLength(2);
    await nativeSignOut(fixtures);
    await nativeJournal(screen);
    await expect(screen.getByTestId(/^dream\.item\./, { visible: true })).toHaveCount(0);
    await nativeLogin(fixtures, 'other');
    await nativeJournal(screen);
    await expect(screen.getByTestId(/^dream\.item\./, { visible: true })).toHaveCount(0);
    const foreign = await backend.other.from('dreams').select('id').in('id', ids.data!.map(row => row.id));
    expect(foreign.error).toBeNull();
    expect(foreign.data).toEqual([]);
    await nativeSignOut(fixtures);
    await nativeLogin(fixtures);
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await nativeJournal(screen);
    for (const transcript of [draft, story]) {
      await nativeJournal(screen);
      // This account journey verifies the two restored dreams directly. Search
      // has its own journeys and is not a prerequisite for opening these cards.
      // Native accessibility exposes only the mounted rows of this virtualized
      // list. Visit both unique titles; the server assertions count exactly two.
      const title = transcript.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // DreamCard labels start with the complete short title, followed by date
      // and status. Assert one exact title, excluding its Favorite/Share actions.
      const card = screen.getByRole('button', new RegExp(`^${title},`), { visible: true });
      await screen.scrollUntilVisible(card);
      await expect(card).toHaveCount(1);
      await expect(card).toBeEnabled();
      // Native visibility includes a card partly behind the fixed navigation.
      // Keep its tap point above Capture, including its raised Android surface.
      const navigation = screen.getByTestId('tab.addDream', { visible: true });
      const overhang = screen.getByTestId('tab.addDream.overhang', { visible: true });
      const geometry = async () => {
        const button = await card.boundingBox();
        const tab = await navigation.boundingBox();
        const hasOverhang = await overhang.count();
        const raised = hasOverhang ? await overhang.boundingBox() : null;
        if (!button || !tab || (hasOverhang && !raised)) {
          throw new Error('Restored dream card geometry is unavailable.');
        }
        const centerY = button.y + button.height / 2;
        // iOS exposes no overhang node, yet its Capture tab takes touches above
        // its reported frame: a card centred 16 pt above it opened Capture
        // (e2e 0.21.3, mobile 0.12.4). Keep one 44 pt touch target clear there.
        const navigationTop = Math.min(tab.y, raised?.y ?? tab.y) - (platform === 'ios' ? IOS_TAB_TOUCH_CLEARANCE : 0);
        return { button, tab, raised, centerY, navigationTop, covered: centerY >= navigationTop };
      };
      const beforeScroll = await geometry();
      console.info('[native-account-card-geometry]', JSON.stringify({ stage: 'before', ...beforeScroll }));
      if (beforeScroll.covered) {
        await screen.swipe({ direction: 'down', momentum: 'slow' });
        const afterScroll = await geometry();
        console.info('[native-account-card-geometry]', JSON.stringify({ stage: 'after', ...afterScroll }));
        if (afterScroll.covered) throw new Error('Navigation still covers the restored dream card after one native scroll.');
      }
      if (platform === 'ios' && beforeScroll.covered) {
        // After the scroll, XCTest reports this button clipped to the
        // viewport, with its longer cover "in front" of the button.
        const cover = card.getByTestId(/^journal\.cover\.dream\.item\.\d+$/, { visible: true });
        await expect(card).toHaveCount(1);
        await expect(card).toBeEnabled();
        await expect(cover).toHaveCount(1);
        await waitUntilStill(card);
        const box = await waitUntilStill(cover);
        const current = await geometry();
        const point = controlCenter(current.button);
        if (!box || current.covered || point.x <= box.x || point.x >= box.x + box.width
            || point.y <= box.y + IOS_TAB_TOUCH_CLEARANCE || point.y >= box.y + box.height) {
          throw new Error('The restored story has no clear touch point inside its own cover.');
        }
        await screen.tapAt(point);
      } else {
        await card.tap();
      }
      await nativeTranscript(screen, transcript);
    }
    const after = await backend.owner.from('dreams').select('id,transcript').order('id');
    expect(after.error).toBeNull();
    expect(after.data?.map(row => row.id)).toEqual(ids.data!.map(row => row.id));
    expect(after.data?.map(row => row.transcript).sort()).toEqual([story, draft].sort());
    // Restart directly after verifying both restored dreams: the saved draft
    // must not resurrect. Returning to Journal can refocus its iOS search field
    // and hide the tabs, which is unrelated to this durable-draft assertion.
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    const restoredDraft = screen.getByTestId('input.dreamTranscript', { visible: true });
    await expect(restoredDraft).toBeEnabled();
    await expect(restoredDraft).toHaveValue('');
  });

// Deletion accounts are created by this journey alone: a run stopped midway leaves none behind.
async function removeDeletionAccounts(admin: SupabaseClient) {
  const listed = await admin.auth.admin.listUsers({ perPage: 1000 });
  if (listed.error) throw listed.error;
  for (const user of listed.data.users.filter(user => user.email?.startsWith('native-delete-'))) {
    await admin.from('quota_usage').delete().eq('user_id', user.id);
    await admin.auth.admin.deleteUser(user.id);
  }
}

// iOS lists the alert's buttons; Android's dialog answers to the device's own accept and dismiss.
async function answerAlert({ screen, device, platform }: NativeFixtures, button: RegExp, action: 'accept' | 'dismiss') {
  if (platform === 'ios') {
    const target = screen.getByRole('button', button, { visible: true });
    await expect(target).toHaveCount(1);
    await expect(target).toBeEnabled();
    await tapWhenStill(target);
  } else await device.alert(action);
}

// App Store guideline 5.1.1(v): an account made in the app can be deleted in the app. A mock
// build would send this DELETE to production, so it runs against the local server only.
test('Dreamer native account deletion asks twice, then removes the new account and its dreams from the server',
  { ...options, tags: [...options.tags, 'native-account-deletion'] }, async ({ app, screen, device, platform, backend }) => {
    const fixtures = { app, screen, device, platform };
    const { status } = backend.state;
    const session = { auth: { persistSession: false, autoRefreshToken: false } };
    const admin = createClient(status.API_URL, status.SERVICE_ROLE_KEY, session);
    await removeDeletionAccounts(admin);
    const email = `native-delete-${randomUUID()}@example.test`;
    const password = `Native!${randomUUID()}`;
    try {
      // The app's own sign-up; local Auth confirms new addresses at once.
      await nativeSettings(screen);
      await nativeTap(screen, 'settings-account-open-signin', 'up');
      await screen.getByTestId('input.auth.email', { visible: true }).fill(email);
      await screen.getByTestId('input.auth.password', { visible: true }).fill(password);
      await device.dismissKeyboard();
      await nativeTap(screen, 'btn.auth.signUp');
      await nativeRecordingAfterAuth(screen, platform);
      const listed = await admin.auth.admin.listUsers({ perPage: 1000 });
      expect(listed.error).toBeNull();
      const userId = listed.data.users.find(user => user.email === email)?.id;
      if (!userId) throw new Error('The sign-up created no account on the local server.');
      const dreams = async () => {
        const result = await admin.from('dreams').select('id').eq('user_id', userId);
        expect(result.error).toBeNull();
        return result.data?.length;
      };
      await nativeSave(fixtures, `Deletion lantern ${randomUUID().slice(0, 8)} over a river.`);
      await expect.poll(dreams).toBe(1);

      await nativeSettings(screen);
      const row = platform === 'ios' ? await iosAccountAction(screen, 'settings-delete-account')
        : screen.getByTestId('settings-delete-account', { visible: true });
      if (platform !== 'ios') await screen.scrollUntilVisible(row);
      const confirm = screen.getByText(/^This action is irreversible\./, { visible: true });
      await tapWhenStill(row);
      await expect(confirm).toBeVisible();
      await answerAlert(fixtures, /^Cancel$/i, 'dismiss');
      await expect(confirm).toHaveCount(0);
      // The dismissed iOS alert can still absorb the next tap after leaving the tree.
      if (platform === 'ios') await waitForNativeDismissal(confirm);
      expect((await admin.auth.admin.getUserById(userId)).data.user?.id).toBe(userId);

      await tapWhenStill(row);
      await expect(confirm).toBeVisible();
      await answerAlert(fixtures, /^Delete permanently$/i, 'accept');
      // Both alerts have an identically labelled destructive button. Let the
      // first one finish dismissing before identifying the next one. No retry.
      if (platform === 'ios') await waitForNativeDismissal(confirm);
      // The second question warns that a Store subscription goes on until cancelled there; each platform names its own store.
      await expect(screen.getByText(/^Deleting your account doesn.t cancel your (?:App Store|Google Play|store) subscription/, { visible: true })).toBeVisible();
      await answerAlert(fixtures, /^Delete permanently$/i, 'accept');
      await expect(screen.getByText(/^Your account and your data have been deleted\.$/, { visible: true })).toBeVisible();
      await app.screenshot('native-account-deleted');
      await answerAlert(fixtures, /^OK$/i, 'accept');
      await nativeRecordingAfterAuth(screen, platform);

      // The device is a guest again, with nothing left to delete.
      await nativeSettings(screen);
      const signIn = screen.getByTestId('settings-account-open-signin', { visible: true });
      await screen.scrollUntilVisible(signIn, { direction: 'up' });
      await expect(signIn).toBeVisible();
      await expect(screen.getByTestId('text.auth.email')).toHaveCount(0);
      await expect(screen.getByTestId('btn.auth.signOut')).toHaveCount(0);
      await expect(screen.getByTestId('settings-delete-account')).toHaveCount(0);
      // On the server: no Auth user, no dream, and the old password opens nothing.
      expect((await admin.auth.admin.getUserById(userId)).data.user ?? null).toBeNull();
      expect(await dreams()).toBe(0);
      const again = await createClient(status.API_URL, status.ANON_KEY, session).auth.signInWithPassword({ email, password });
      expect(again.error).not.toBeNull();

      await app.restart();
      await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
      await nativeSettings(screen);
      await screen.scrollUntilVisible(signIn, { direction: 'up' });
      await expect(signIn).toBeVisible();
      await expect(screen.getByTestId('text.auth.email')).toHaveCount(0);
    } finally {
      await removeDeletionAccounts(admin);
    }
  });
