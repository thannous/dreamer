import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, isE2EError, type EngineHandle, type LaunchApp, type Screen, type Session, type SessionControls } from '@e2e-dev/core';
import { createAgent, type StepCacheInfo } from '@e2e-dev/core/agent';
import { mobile } from '@e2e-dev/mobile/engine';
import { chatgpt } from 'e2e/oauth/chatgpt';
import { z } from 'zod';
import { PERSONA_ACT_MODEL, PERSONA_PROVIDER } from '../persona-models.mjs';
import { openApp } from '../test-support/open-app.ts';
import { webEngine, webLocale } from '../web-engine.ts';
import { guardNetwork } from '../web-fixtures.ts';
import { dreamerMockServer } from './dreamer-mock-server.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const e2eDirectory = fileURLToPath(new URL('../', import.meta.url));
const bundleId = 'com.tanuki75.noctalia';
const schema = z.strictObject({ reminderEnabled: z.boolean(), weeklyRecapEnabled: z.boolean() });
type Settings = z.infer<typeof schema>;
type Platform = 'web' | 'android' | 'ios';
type Cleanup = 'not-opened' | 'not-applicable' | 'closed' | 'failed';

const state = JSON.parse(readFileSync(join(resolve(e2eDirectory, process.env.E2E_OUTPUT ?? ''), 'evidence.json'), 'utf8')) as {
  command: string[]; platform: Platform; revision: string; device: string | null; pins: Record<string, string>;
  release: { profile: { name: string } } | null; binary: { sha256: string } | null;
};
const { platform, device, pins } = state;
const output = resolve(e2eDirectory, process.env.E2E_OUTPUT!);
if (state.command[2] !== 'dreamer' || state.command[4] !== 'diagnostic-settings') throw new Error('USE_TESTERARMY_DIAGNOSTIC');
const [mode = 'deterministic'] = process.argv.slice(2);
const featureSheets = process.env.EXPO_PUBLIC_ONBOARDING_FEATURE_SHEETS_ENABLED === 'true';
const controller = new AbortController();
const interrupt = () => controller.abort();
const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(300_000)]);
const cleanup: Record<'session' | 'host' | 'server', Cleanup> = {
  session: 'not-opened', host: 'not-opened', server: platform === 'web' ? 'not-opened' : 'not-applicable',
};
const receipt = {
  schemaVersion: 1, revision: state.revision, runtime: process.version, pins, platform, device, mode, featureSheets,
  profile: state.release?.profile.name ?? 'mock-persistent', binarySha256: state.binary?.sha256 ?? null,
  origin: null as string | null, locale: null as string | null, capture: null as string | null,
  states: null as Settings | null, extracted: null as Settings | null, extractionRequested: mode === '--extract',
  navigationMs: null as number | null, navigationModelCalls: 0, replay: null as StepCacheInfo | null,
  stage: 'prepare', error: null as string | null, cleanup,
};

function errorCode(error: unknown) {
  if (isE2EError(error)) return error.code;
  if (signal.aborted) return 'CANCELLED';
  if (error instanceof Error && /^[A-Z][A-Z0-9_]+$/.test(error.message)) return error.message;
  if (error && typeof error === 'object' && 'code' in error && error.code === 'EADDRINUSE') return 'APP_PORT_IN_USE';
  return 'DIAGNOSTIC_FAILED';
}

function recordFailure(error: unknown) {
  receipt.error ??= errorCode(error);
  if (isE2EError(error) && error.code === 'ENGINE_FAILURE') console.error(`${receipt.stage}: ${error.message}`);
}

async function close(part: keyof typeof cleanup, resource?: Pick<SessionControls, 'close'>) {
  if (!resource) return;
  try { await resource.close(); cleanup[part] = 'closed'; }
  catch { cleanup[part] = 'failed'; receipt.error ??= 'DIAGNOSTIC_CLEANUP_FAILED'; }
}

const visible = { visible: true } as const;
const byId = (screen: Screen, id: string) => screen.getByTestId(id, visible);

async function guestCapture(screen: Screen, confirmStoryExit: (tap: () => Promise<void>) => Promise<void>) {
  const intro = byId(screen, 'btn.onboarding.intro.next');
  await intro.waitFor({ state: 'visible' }); // A new local guest must start at onboarding.
  // The native intro text distinguishes the effective UI language, including on
  // devices that inherit different system languages from the same pool.
  receipt.locale = platform === 'web' ? webLocale : (await intro.textContent())?.normalize('NFC').trim()
    || await intro.getAttribute('label');
  await intro.tap();
  if (featureSheets) await confirmStoryExit(() => byId(screen, 'btn.onboarding.feature.close').tap());
  await byId(screen, 'btn.onboarding.skip').tap();
  const capture = byId(screen, 'screen.recording');
  const journal = byId(screen, 'screen.journal');
  await capture.or(journal).first().waitFor({ state: 'visible' });
  if (await journal.isVisible()) await byId(screen, 'tab.addDream').tap();
  await capture.waitFor({ state: 'visible' });
}

async function openSettings(screen: Screen) {
  const home = byId(screen, 'btn.recording.home').or(byId(screen, 'tab.home')).first();
  await home.tap();
  await byId(screen, 'btn.header.home.settings').tap();
  const allSettings = byId(screen, 'quick-settings.all');
  await byId(screen, 'quick-settings.drawer').scrollUntilVisible(allSettings);
  await allSettings.tap();
}

const agentOptions = {
  system: 'Use only visible Dreamer controls. This is a read-only settings inspection. Leave all preferences and account state as they are.',
  maxSteps: 16, maxModelCalls: 12, maxInputTokens: 32_000,
};

async function navigateWithAgent(session: Session) {
  if (!receipt.locale) throw new Error('DIAGNOSTIC_LANGUAGE_UNAVAILABLE');
  const replayOnly = mode === '--replay-only';
  let blockedCall = false;
  const refuseCall = async (): Promise<never> => { blockedCall = true; throw new Error('DIAGNOSTIC_REPLAY_MISSING'); };
  const replayModel: ReturnType<typeof chatgpt> = { specificationVersion: 'v4', provider: PERSONA_PROVIDER,
    modelId: PERSONA_ACT_MODEL, supportedUrls: {}, doGenerate: refuseCall, doStream: refuseCall };
  const cached = createAgent(session, {
    ...agentOptions, model: replayOnly ? replayModel : chatgpt(PERSONA_ACT_MODEL),
    cache: { dir: join(e2eDirectory, '.e2e', 'cache', 'diagnostic-settings'),
      mode: replayOnly ? 'read-only' : 'read-write', strict: replayOnly },
  });
  try {
    // The last recorded action should reach the new screen. An additional
    // scroll there makes Core measure the replay against the already-open route.
    const result = await cached.act('From Capture, use the quick settings menu to open the full Dreamer Settings (All settings / Tous les paramètres). Stop as soon as the full settings screen opens, without scrolling or changing any setting there.', {
      cacheKey: JSON.stringify(['dreamer-settings-1', platform, receipt.locale, featureSheets, pins['@e2e-dev/core']]),
    });
    receipt.navigationModelCalls = result.modelCalls;
    receipt.replay = result.cache ?? null;
    if (replayOnly && (result.modelCalls !== 0 || result.cache?.mode !== 'self-finalized')) throw new Error('DIAGNOSTIC_REPLAY_MISSING');
  } catch (error) {
    if (blockedCall) throw new Error('DIAGNOSTIC_REPLAY_MISSING');
    if (isE2EError(error) && error.code === 'REPLAY_STALE') console.error(error.message);
    throw error;
  }
}

async function readSettings(session: Session) {
  const { screen } = session;
  receipt.stage = 'navigate to Settings';
  const start = performance.now();
  if (mode === '--agent' || mode === '--replay-only') await navigateWithAgent(session);
  else await openSettings(screen);
  await byId(screen, 'screen.settings').waitFor({ state: 'visible' });
  await byId(screen, 'quick-settings.drawer').waitFor({ state: 'hidden' });
  receipt.stage = 'read Rituals';
  const section = byId(screen, 'settings-section-notifications');
  const reminder = byId(screen, 'settings-notifications-reminder-toggle');
  const recap = byId(screen, 'settings-notifications-weekly-recap-toggle');
  if (platform === 'web') await recap.scrollIntoView();
  else await screen.scrollUntilVisible(recap, { direction: 'down' });
  await section.waitFor({ state: 'visible' });
  await reminder.waitFor({ state: 'visible' });
  await recap.waitFor({ state: 'visible' });
  receipt.navigationMs = Math.round(performance.now() - start);
  receipt.states = { reminderEnabled: await reminder.isChecked(), weeklyRecapEnabled: await recap.isChecked() };
  receipt.capture = relative(output, await section.screenshot('dreamer-rituals'));
  if (receipt.extractionRequested) {
    receipt.stage = 'extract switch states';
    const agent = createAgent(session, { ...agentOptions, model: chatgpt(PERSONA_ACT_MODEL) });
    receipt.extracted = await agent.extract('Read whether the Dream Journal reminders and Weekly recap switches are enabled in the Rituals settings. Read their checked states or appearance, in that order. Return the two booleans for those exact switches.', { schema, vision: true });
    if (receipt.extracted.reminderEnabled !== receipt.states.reminderEnabled
      || receipt.extracted.weeklyRecapEnabled !== receipt.states.weeklyRecapEnabled) throw new Error('DIAGNOSTIC_EXTRACTION_MISMATCH');
  }
}

async function withSession<Fixtures extends object>(engine: EngineHandle<Fixtures>, app: LaunchApp,
  prepare: (session: Session<Fixtures>) => Promise<void>) {
  const host = await launch(engine, { app, artifactsDir: output, cwd: e2eDirectory, signal, handleSignals: false });
  let session: Session<Fixtures> | undefined;
  try {
    session = await host.newSession();
    receipt.stage = 'open the app';
    await prepare(session);
    await readSettings(session);
    receipt.stage = 'complete';
  } catch (error) { recordFailure(error); }
  finally {
    await close('session', session);
    await close('host', host);
  }
}

process.on('SIGINT', interrupt);
process.on('SIGTERM', interrupt);
let server: Awaited<ReturnType<typeof dreamerMockServer>> | undefined;
try {
  if (platform === 'web') {
    server = await dreamerMockServer(root, output, signal);
    receipt.origin = server.url;
    await server.ready();
    await withSession(webEngine, { url: server.url, identity: 'noctalia-dreamer-rituals-mock' }, async session => {
      await guardNetwork(session.browser, session.app);
      await session.browser.emulateMedia({ reducedMotion: 'reduce' });
      await session.app.open('/');
      receipt.stage = 'open a fresh guest';
      await guestCapture(session.screen, async tap => {
        const unsubscribe = await session.browser.onDialog('accept');
        try { await tap(); } finally { unsubscribe(); }
      });
    });
  } else {
    const installed = JSON.parse(readFileSync(join(output, 'installed-start.json'), 'utf8'));
    if (state.release?.profile.name !== 'mock-persistent' || !device || installed.device !== device
      || installed.bundle !== bundleId || installed.binarySha256 !== state.binary?.sha256 || !installed.hashMatches) {
      throw new Error('DIAGNOSTIC_RELEASE_UNVERIFIED');
    }
    await withSession(mobile({ platform, device, session: process.env.E2E_AGENT_SESSION, transition: platform === 'ios' ? 800 : undefined }), {
      bundleId, identity: 'noctalia-dreamer-rituals-mock',
    }, async session => {
      await openApp(session.app);
      receipt.stage = 'open a fresh guest';
      await guestCapture(session.screen, async tap => {
        await tap();
        await session.screen.getByRole('button', /^(Quitter|Leave|Sair|Salir|Esci|Verlassen)$/i, visible).tap();
      });
    });
  }
} catch (error) { recordFailure(error); }
finally {
  await close('server', server);
  process.off('SIGINT', interrupt);
  process.off('SIGTERM', interrupt);
  writeFileSync(join(output, 'diagnostic.json'), JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  if (receipt.error) { console.error(receipt.error); process.exitCode = 1; }
}
