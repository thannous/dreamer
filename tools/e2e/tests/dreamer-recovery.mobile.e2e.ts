import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, type TestFixtures } from 'e2e';
import { controlCenter, waitUntilStill } from '../native-settle';
import { acceptAiConsent } from '../dreamer-native-fixtures';
import { test, nativeLogin, nativeJournal } from '../native-backend-fixtures';

// These journeys run in an identified local-backend Release. They use real
// Auth/Postgres, app HTTP, persisted native storage, API handlers and atomic
// quota/job/chat RPCs. Only paid provider replies are deterministic fixtures.
const recoveryOptions = { platforms: ['ios', 'android'], tags: ['native-recovery'], timeout: 300_000 };
const analysisText = 'A lighthouse can be a point of orientation. What does this particular lighthouse bring to mind for you?';
const chatText = 'The blue door is the detail you chose. What association does that door have for you?';
type RecoveryState = {
  analysisProviderCalls: number; imageProviderCalls: number; chatProviderCalls: number; droppedChatCompletions: number; analysisDispatches: number;
  analysisRequests: string[]; chatRequests: string[]; blockedExternalRequests: number; workerFailures: number; pendingWorkers: number;
};

async function control<T = RecoveryState>(token: string, command?: Record<string, unknown>): Promise<T> {
  const port = Number(process.env.E2E_NATIVE_RECOVERY_PORT ?? 31284);
  if (!Number.isSafeInteger(port) || port < 20000 || port > 32767) throw new Error('Invalid recovery control port');
  const response = await fetch(`http://127.0.0.1:${port}/${command ? '__control' : '__state'}`, {
    method: command ? 'POST' : 'GET', headers: { 'X-E2E-Control-Token': token, 'Content-Type': 'application/json' },
    ...(command ? { body: JSON.stringify(command) } : {}),
  });
  if (!response.ok) throw new Error(`Recovery control failed (${response.status})`);
  return response.json() as Promise<T>;
}

async function tap(screen: TestFixtures['screen'], id: string) {
  const target = screen.getByTestId(id, { visible: true });
  await screen.scrollUntilVisible(target);
  await expect(target).toBeEnabled();
  await target.tap();
}

async function openDream(screen: TestFixtures['screen'], journalId: number, recoveredTitle?: string) {
  await nativeJournal(screen);
  const card = screen.getByTestId(`dream.item.${journalId}`, { visible: true });
  await expect(card).toHaveCount(1);
  const painting = card.getByTestId(`journal.painting.dream.item.${journalId}`, { visible: true });
  if (recoveredTitle && await painting.count()) {
    // The recovered image is inside this entry. On iOS its child view
    // intercepts the driver's actionability check for the outer card.
    const button = card.getByRole('button', new RegExp(`^${recoveredTitle},`), { visible: true });
    await expect(button).toHaveCount(1);
    await expect(button).toBeEnabled();
    await expect(painting).toHaveCount(1);
    await expect(card.getByTestId(`journal.title.dream.item.${journalId}`, { visible: true })).toHaveText(recoveredTitle);
    const point = controlCenter(await waitUntilStill(painting));
    const box = await button.boundingBox();
    if (!box || point.x <= box.x || point.x >= box.x + box.width || point.y <= box.y || point.y >= box.y + box.height) {
      throw new Error('The recovery painting is outside the saved dream button.');
    }
    await screen.tapAt(point);
  } else {
    await card.tap();
  }
  await expect(screen.getByTestId('screen.dreamDetail', { visible: true })).toBeVisible();
}

test('Dreamer queued real analysis survives process restart and completes once with one quota claim', recoveryOptions, async ({ app, screen, device, platform, backend }) => {
  const fixtures = { app, screen, device, platform };
  const token = backend.state.proxy.controlToken;
  await control(token, { reset: true, analysisHold: true });
  const admin = createClient(backend.state.status.API_URL, backend.state.status.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const title = `Recovery lighthouse ${randomUUID().slice(0, 8)}`;
  const transcript = 'I walked to a lighthouse. Its door was blue and I could hear the sea.';
  const inserted = await backend.owner.from('dreams').insert({
    user_id: backend.state.accounts.owner.id, title, transcript, interpretation: '', shareable_quote: '',
    dream_type: 'Everyday Dream', theme: 'calm', client_request_id: randomUUID(),
    analysis_status: 'none', is_analyzed: false,
  }).select('id,created_at').single();
  expect(inserted.error).toBeNull();
  const dreamId = inserted.data!.id;
  // Journal cards use the persisted creation timestamp as their local identity.
  const journalId = Date.parse(inserted.data!.created_at);
  expect(Number.isFinite(journalId)).toBe(true);
  const before = await backend.owner.rpc('get_authenticated_quota_snapshot', { p_target_dream_id: dreamId });
  expect(before.error).toBeNull();
  try {
    await nativeLogin(fixtures);
    await openDream(screen, journalId);
    await tap(screen, 'btn.dream.primaryCta');
    await acceptAiConsent(screen, platform);
    await expect.poll(async () => (await control(token)).analysisDispatches, { timeout: 30_000 }).toBeGreaterThan(0);
    const pending = await admin.from('ai_jobs').select('id,job_type,status,client_request_id,quota_claimed').eq('dream_id', dreamId);
    expect(pending.error).toBeNull();
    expect(pending.data).toHaveLength(1);
    expect(pending.data![0]).toMatchObject({ job_type: 'analyze_dream', status: 'queued', quota_claimed: true });
    expect(await control(token)).toMatchObject({ analysisProviderCalls: 0, imageProviderCalls: 0 });
    // A process restart is the interruption. No simulated React reload, storage
    // injection or completed-result fixture substitutes for it.
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await control(token, { analysisHold: false });
    await expect.poll(async () => {
      const result = await admin.from('ai_jobs').select('status').eq('id', pending.data![0].id).single();
      expect(result.error).toBeNull(); return result.data?.status;
    }, { timeout: 45_000 }).toBe('succeeded');
    await openDream(screen, journalId, platform === 'ios' ? title : undefined);
    // A classified dream keeps its stored title. Its actual reading proves recovery.
    // Android keeps the Journal page behind in its tree, and that page quotes the same reading
    // (73ae0652: two matches, one under journal.page.opening). An iPhone lists the open page only.
    const reading = platform === 'android'
      ? screen.getByTestId('screen.dreamDetail', { visible: true }).getByText(analysisText, { visible: true })
      : screen.getByText(analysisText, { visible: true });
    await screen.scrollUntilVisible(reading);
    await expect(reading).toHaveCount(1);
    // Reopening again must retain the completed result without buying another
    // analysis, even though the original caller was destroyed mid-request.
    await app.restart();
    await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
    await openDream(screen, journalId, platform === 'ios' ? title : undefined);
    await screen.scrollUntilVisible(reading);
    await expect(reading).toHaveCount(1);
    const after = await backend.owner.rpc('get_authenticated_quota_snapshot', { p_target_dream_id: dreamId });
    expect(after.error).toBeNull();
    expect(after.data.usage.analysis.used).toBe(before.data.usage.analysis.used + 1);
    // Either worker can finish first. Check the image published on the dream,
    // then the complete job pair, including any duplicates across restarts.
    const publishedImage = async () => {
      const result = await backend.owner.from('dreams').select('image_url').eq('id', dreamId).single();
      expect(result.error).toBeNull();
      return result.data?.image_url;
    };
    await expect.poll(publishedImage, { timeout: 45_000 }).toContain('/dream-images/');
    const completed = await admin.from('ai_jobs')
      .select('id,job_type,status,client_request_id,attempt_count,request_payload,result_payload')
      .eq('dream_id', dreamId).order('job_type');
    expect(completed.error).toBeNull();
    expect(completed.data).toHaveLength(2);
    const [analysis, image] = completed.data!;
    const once = { status: 'succeeded', client_request_id: pending.data![0].client_request_id, attempt_count: 1 };
    expect(analysis).toMatchObject({ ...once, id: pending.data![0].id, job_type: 'analyze_dream' });
    expect(analysis.request_payload.transcript_sha256).toBeTruthy();
    expect(image).toMatchObject({
      ...once, job_type: 'generate_image',
      request_payload: { analysisTranscriptSha256: analysis.request_payload.transcript_sha256 },
      result_payload: { imageUrl: await publishedImage() },
    });
    await expect.poll(async () => (await control(token)).pendingWorkers, { timeout: 30_000 }).toBe(0);
    const state = await control(token);
    expect(state.analysisProviderCalls).toBe(1);
    expect(state.imageProviderCalls).toBe(1);
    expect(new Set(state.analysisRequests).size).toBe(1);
    expect(state.blockedExternalRequests).toBe(0);
    expect(state.workerFailures).toBe(0);
  } finally {
    await control(token, { analysisHold: false });
    await expect.poll(async () => (await control(token)).pendingWorkers, { timeout: 30_000 }).toBe(0);
  }
});

test('Dreamer real chat retries a lost completion without duplicate messages or message quota', recoveryOptions, async ({ app, screen, device, platform, backend }) => {
  const fixtures = { app, screen, device, platform };
  const token = backend.state.proxy.controlToken;
  await control(token, { reset: true, chatDropDone: true });
  const title = `Recovery conversation ${randomUUID().slice(0, 8)}`;
  const analyzedAt = new Date().toISOString();
  const inserted = await backend.owner.from('dreams').insert({
    user_id: backend.state.accounts.owner.id, title,
    transcript: 'I walked to a lighthouse. Its door was blue and I could hear the sea.',
    interpretation: analysisText, shareable_quote: '', dream_type: 'Everyday Dream', theme: 'calm',
    client_request_id: randomUUID(), analysis_status: 'done', is_analyzed: true, analyzed_at: analyzedAt, chat_history: [],
  }).select('id,created_at,is_analyzed,analysis_status,analyzed_at').single();
  expect(inserted.error).toBeNull();
  expect(inserted.data).toMatchObject({ is_analyzed: true, analysis_status: 'done' });
  expect(Date.parse(inserted.data!.analyzed_at)).toBe(Date.parse(analyzedAt));
  const dreamId = inserted.data!.id;
  // Journal cards use the persisted creation timestamp as their local identity.
  const journalId = Date.parse(inserted.data!.created_at);
  expect(Number.isFinite(journalId)).toBe(true);
  const before = await backend.owner.rpc('get_authenticated_quota_snapshot', { p_target_dream_id: dreamId });
  expect(before.error).toBeNull();
  const question = 'The blue door stayed in my memory.';
  await nativeLogin(fixtures);
  await openDream(screen, journalId);
  await tap(screen, 'component.dreamDetail.actionCard');
  await expect(screen.getByTestId('screen.dreamCategories', { visible: true })).toBeVisible();
  await tap(screen, 'btn.dreamCategory.freeChat');
  const input = screen.getByTestId('chat.input.message', { visible: true });
  await expect(input).toBeEnabled();
  await input.fill(question);
  // The iPhone composer keeps Send above its open keyboard.
  if (platform === 'android') await device.dismissKeyboard();
  await tap(screen, 'chat.button.send');
  await acceptAiConsent(screen, platform);
  const retry = screen.getByRole('button', 'Try again', { visible: true });
  await expect(retry).toBeVisible({ timeout: 45_000 });
  const interrupted = await control(token);
  expect(interrupted.droppedChatCompletions).toBe(1);
  expect(interrupted.chatProviderCalls).toBe(1);
  const committed = await backend.owner.from('dreams').select('chat_history').eq('id', dreamId).single();
  expect(committed.error).toBeNull();
  expect(committed.data!.chat_history).toHaveLength(2);
  await retry.tap();
  const answer = screen.getByText(chatText, { visible: true });
  await expect(answer).toHaveCount(1, { timeout: 30_000 });
  await expect(screen.getByText(question, { visible: true })).toHaveCount(1);
  await expect(retry).toHaveCount(0);
  const final = await backend.owner.from('dreams').select('chat_history').eq('id', dreamId).single();
  expect(final.error).toBeNull();
  expect(final.data!.chat_history).toEqual(committed.data!.chat_history);
  const after = await backend.owner.rpc('get_authenticated_quota_snapshot', { p_target_dream_id: dreamId });
  expect(after.error).toBeNull();
  expect(after.data.usage.messages.used).toBe(before.data.usage.messages.used + 1);
  const recovered = await control(token);
  expect(recovered.chatRequests).toHaveLength(2);
  expect(new Set(recovered.chatRequests).size).toBe(1);
  expect(recovered.chatProviderCalls).toBe(1);
  expect(recovered.blockedExternalRequests).toBe(0);
  await app.restart();
  await expect(screen.getByTestId('screen.recording', { visible: true })).toBeVisible();
  await openDream(screen, journalId);
  await tap(screen, 'component.dreamDetail.actionCard');
  await expect(answer).toHaveCount(1);
  await expect(screen.getByText(question, { visible: true })).toHaveCount(1);
});
