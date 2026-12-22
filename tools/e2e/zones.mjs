/**
 * Homemade zone map for the PR gate, without a model. Paths are
 * repository-relative POSIX paths, the same spelling `git diff --name-only`
 * and e2e's `--changed-since` use. A zone's tests run only when one of its sources
 * changed, unless the optional decision model below keeps them. Docs and
 * other non-app paths match nothing here.
 */

import { SMOKE_STACK } from '../../verify-local.config.mjs';
export { SMOKE_STACK };

export const SMOKE_TAG = 'smoke';
export const BUGBASH_TAG = 'bugbash';
/** Why the zones leave out a parcours: the only reason the decision model may overturn. */
export const UNTOUCHED = 'le diff ne touche pas ce parcours';

/**
 * Optional decision model (the TesterArmy Filters API with OpenAI's Decisions
 * API). It judges only the parcours the zones leave out, so the zones stay the
 * floor. It needs an OpenAI key in the environment; without one the gate is
 * the zones alone, as before.
 */
export const DECISION_KEY_ENV = 'OPENAI_API_KEY';
export const DECISION_MODEL = 'gpt-6-luna';
/** Products whose journeys the model judges when a shared Dreamer path changes: Lucid runs on the same app code. */
export const DECISION_PRODUCTS = ['dreamer', 'lucid'];

/** @param {Record<string, string | undefined>} env */
export function decisionEnabled(env) {
  return Boolean(env[DECISION_KEY_ENV]?.trim());
}

/**
 * Paths the decision model never reads: internal docs and Markdown. No app
 * bundle loads them (metro.config.js assetExts has no md); revisit if it ever does.
 * @param {string} file
 */
export function sentToDecisionModel(file) {
  return !file.startsWith('doc_web_interne/') && !file.toLowerCase().endsWith('.md');
}

/**
 * The installed packages. An update reaches any screen and names no zone, so it
 * runs every web journey of the apps it serves, with or without the decision
 * model (#700 broke a journey its own PR never ran, see #702). Meditation
 * installs its own packages, in its own zone.
 * @type {Readonly<Record<string, readonly Product[]>>}
 */
export const DEPENDENCIES = Object.freeze({
  'package-lock.json': ['dreamer', 'lucid'],
  'patches/': ['dreamer', 'lucid'],
  // The browser and the engine every journey runs on.
  'tools/e2e/package-lock.json': ['dreamer', 'lucid', 'meditation'],
});

/**
 * The apps whose installed packages the change updates, none for most changes.
 * @param {readonly string[]} files
 * @returns {Product[]}
 */
export function updatedProducts(files) {
  return [...new Set(Object.entries(DEPENDENCIES)
    .filter(([path]) => files.some(file => (path.endsWith('/') ? file.startsWith(path) : file === path)))
    .flatMap(([, products]) => products))];
}

/** Dreamer surfaces that should run the smoke tag, even with no named zone. */
export const DREAMER_APP_ROOTS = ['app/', 'shared/', 'apps/dreamer/'];

/**
 * @typedef {'dreamer'|'lucid'|'meditation'} Product
 * @typedef {{ id: string, tags: string[], product: Product, platform: 'web', sources: string[], tests: string[] }} Zone
 */

/** @type {readonly Zone[]} */
export const ZONES = [
  {
    id: 'capture',
    tags: ['zone-capture'],
    product: 'dreamer',
    platform: 'web',
    sources: [
      'app/recording.tsx',
      'apps/dreamer/features/capture/CaptureScreen.tsx',
      'app/(tabs)/add-dream.tsx',
      'apps/dreamer/features/capture/ui/',
      'apps/dreamer/core/speech/ui/',
      'apps/dreamer/features/chat/ui/',
      'apps/dreamer/features/capture/conversation/useCaptureConversation.ts',
      'apps/dreamer/core/speech/useDictationAvailability.ts',
      'apps/dreamer/features/capture/useCaptureReviewPreparation.ts',
      'apps/dreamer/core/speech/useRecordingSession.ts',
      'apps/dreamer/features/capture/draft/useRecordingDraftPersistence.ts',
      'apps/dreamer/features/capture/draft/useRecordingDraftScope.ts',
      'apps/dreamer/features/capture/conversation/api.ts',
      'apps/dreamer/features/capture/reviewPreparation.ts',
      'apps/dreamer/core/speech/microphoneHold.ts',
      'apps/dreamer/core/speech/nativeRecognition.ts',
      'apps/dreamer/core/speech/permissionActivity.ts',
      // On the web every Alert.alert of the capture (refused microphone, restart) is a browser dialog.
      'apps/dreamer/core/web/browserAlert.ts',
    ],
    tests: [
      'tools/e2e/tests/dreamer-capture-chat.web.e2e.ts',
      'tools/e2e/tests/dreamer-capture-editor.web.e2e.ts',
      'tools/e2e/tests/dreamer-first-text-capture.web.e2e.ts',
      'tools/e2e/tests/dreamer-system-speech.web.e2e.ts',
      'tools/e2e/tests/dreamer-readiness.web.e2e.ts',
      'tools/e2e/tests/dreamer-review-accessibility.web.e2e.ts',
      'tools/e2e/tests/dreamer-web-dialogs.web.e2e.ts',
      'tools/e2e/tests/dreamer-visual-overflow.web.e2e.ts',
    ],
  },
  {
    id: 'sauvegarde',
    tags: ['zone-sauvegarde'],
    product: 'dreamer',
    platform: 'web',
    sources: [
      'apps/dreamer/features/capture/save.ts',
      'apps/dreamer/features/capture/useCaptureSave.ts',
      'apps/dreamer/features/capture/draft/useRecordingDraftPersistence.ts',
      'apps/dreamer/features/capture/draft/useRecordingDraftScope.ts',
      // The device store and the preferences under shared/storage/, by name: keyValueStorage.ts
      // beside them backs Lucid's stores and small Dreamer preferences, not the dream save, and
      // keeps the Lucid zone alone. zone-filter.test.mjs makes a new file there choose.
      'shared/storage/deviceStore',
      'shared/storage/mockDeviceStore',
      'shared/storage/preferences/',
      'apps/dreamer/features/journal/storage/',
      'apps/dreamer/features/capture/draftStorage/',
      'apps/dreamer/core/preferences/',
      'shared/storage/schema.ts',
      'apps/dreamer/features/journal/remote/repository.ts',
      'apps/dreamer/features/journal/storage/recordStore.ts',
    ],
    tests: ['tools/e2e/tests/dreamer-capture-save.web.e2e.ts'],
  },
  {
    id: 'journal',
    tags: ['zone-journal'],
    product: 'dreamer',
    platform: 'web',
    sources: [
      'app/journal/',
      'apps/dreamer/features/journal/JournalDetailScreen.tsx',
      'app/(tabs)/journal.tsx',
      'apps/dreamer/features/journal/JournalListScreen.tsx',
      'apps/dreamer/features/journal/ui/',
      'apps/dreamer/features/capture/ui/DreamCaptureSeal.tsx',
      'apps/dreamer/features/capture/recall/DreamRecallAssistantCard.tsx',
      'apps/dreamer/features/journal/filters.ts',
      'apps/dreamer/core/dream/labels.ts',
      'apps/dreamer/core/dream/utils.ts',
      'apps/dreamer/features/journal/filterLink.ts',
      'apps/dreamer/core/dream/personalNotes.ts',
      // The dream page's story, share and symbol components (with the share card and its hook).
      'apps/dreamer/features/journal/story/',
      'apps/dreamer/features/journal/share/',
      'apps/dreamer/features/journal/symbols/',
      'apps/dreamer/features/journal/useDreamJournal.ts',
      'apps/dreamer/features/journal/useDreamPersistence.ts',
      'apps/dreamer/features/journal/remote/useRemoteJournalList.ts',
      'apps/dreamer/features/journal/useJournalListPagination.ts',
      'apps/dreamer/features/journal/remote/repository.ts',
      'apps/dreamer/features/journal/sync/engine.ts',
      'apps/dreamer/features/journal/analysis.ts',
      'apps/dreamer/features/journal/remote/dreamMapper.ts',
      'apps/dreamer/features/journal/media/mediaUpload.ts',
      'apps/dreamer/features/journal/remote/mutationTransport.ts',
      'apps/dreamer/features/journal/media/nativeImageAdapter.ts',
      'apps/dreamer/features/analysis/preview.ts',
    ],
    tests: [
      'tools/e2e/tests/dreamer-journal-filters.web.e2e.ts',
      'tools/e2e/tests/dreamer-journal-margin.web.e2e.ts',
      'tools/e2e/tests/dreamer-image-retry.web.e2e.ts',
      'tools/e2e/tests/dreamer-personal-notes.web.e2e.ts',
      'tools/e2e/tests/dreamer-web-share.web.e2e.ts',
      'tools/e2e/tests/dreamer-analysis-preview.web.e2e.ts',
      'tools/e2e/tests/dreamer-plus-analysis.web.e2e.ts',
      'tools/e2e/tests/dreamer-dream-continuous-reading.web.e2e.ts',
      'tools/e2e/tests/dreamer-readiness.web.e2e.ts',
      'tools/e2e/tests/dreamer-review-accessibility.web.e2e.ts',
      'tools/e2e/tests/dreamer-native-large-text-polish.web.e2e.ts',
    ],
  },
  {
    id: 'paiement',
    tags: ['zone-paiement'],
    product: 'dreamer',
    platform: 'web',
    sources: [
      'app/paywall.tsx',
      'apps/dreamer/features/paywall/',
      'apps/dreamer/features/quota/',
      // Both apps use it: a change here also selects the Lucid zone, through shared/.
      'shared/subscription/',
    ],
    tests: ['tools/e2e/tests/dreamer-billing.web.e2e.ts', 'tools/e2e/tests/dreamer-paywall-trial.web.e2e.ts', 'tools/e2e/tests/dreamer-plus-analysis.web.e2e.ts'],
  },
  {
    id: 'connexion',
    tags: ['zone-connexion'],
    product: 'dreamer',
    platform: 'web',
    sources: [
      'app/auth/',
      'app/settings.tsx',
      // The sign-in UI, and the reset-password route body re-exported by app/auth/reset-password.tsx.
      'shared/auth/ui/',
      // The journal's prompt to sign in and open a requested dream.
      'apps/dreamer/features/journal/ui/SignInToOpenDream.tsx',
      'apps/dreamer/features/settings/',
      'shared/auth/AuthContext.tsx',
      'shared/auth/iosSessionRefresh.ts',
      'shared/auth/auth',
      'shared/auth/returnIntent.ts',
      'shared/auth/routes.ts',
      'shared/auth/validation.ts',
      'shared/network/supabase.ts',
      'shared/auth/accountDeletion.ts',
      'apps/dreamer/features/journal/accountCleanup.ts',
      'shared/auth/appleAuth.ts',
      // Settings owns the reminder switches (dreamer-settings).
      'apps/dreamer/core/notifications/index.ts', 'apps/dreamer/core/notifications/real.ts',
      'apps/dreamer/core/notifications/reminderOptIn.ts',
    ],
    tests: [
      'tools/e2e/tests/dreamer-forgot-password.web.e2e.ts',
      'tools/e2e/tests/dreamer-email-verification.web.e2e.ts',
      'tools/e2e/tests/dreamer-account-deletion.web.e2e.ts',
      'tools/e2e/tests/dreamer-security-url.web.e2e.ts',
      'tools/e2e/tests/dreamer-settings.web.e2e.ts',
    ],
  },
  {
    id: 'reflexion', tags: ['zone-reflexion'], product: 'dreamer', platform: 'web',
    sources: [
      'app/dream-chat/', 'app/dream-categories/', 'apps/dreamer/features/chat/',
      'apps/dreamer/core/ui/MarkdownText.tsx', 'apps/dreamer/core/speech/useDictationAvailability.ts',
      // The reading modal opens only from the reflection screen (app/dream-categories/[id].tsx).
      'apps/dreamer/features/analysis/AnalysisReadingModal.tsx', 'apps/dreamer/features/analysis/ImageGenerationDots.tsx',
      // The model client and the analysis it writes.
      'apps/dreamer/features/analysis/ai/index.ts', 'apps/dreamer/features/analysis/ai/real.ts',
      'apps/dreamer/features/journal/analysis.ts',
      // The help reply the mock chat shares with the server.
      'supabase/functions/api/lib/selfHarmSupport.ts',
    ],
    tests: [
      'tools/e2e/tests/dreamer-chat-category.web.e2e.ts',
      'tools/e2e/tests/dreamer-reflection-context.web.e2e.ts',
      'tools/e2e/tests/dreamer-plus-channels.web.e2e.ts',
      'tools/e2e/tests/dreamer-analysis-preview.web.e2e.ts',
      'tools/e2e/tests/dreamer-ai-consent.web.e2e.ts',
    ],
  },
  {
    id: 'consentement-quota', tags: ['zone-consentement-quota'], product: 'dreamer', platform: 'web',
    sources: [
      'apps/dreamer/features/quota/', 'apps/dreamer/core/ui/AiConsentModal.tsx', 'apps/dreamer/features/settings/useAiConsentController.ts',
      'apps/dreamer/core/lib/aiConsent', 'apps/dreamer/features/quota/limits.ts',
      'apps/dreamer/features/analysis/ai/index.ts', 'apps/dreamer/features/analysis/ai/real.ts',
      'apps/dreamer/features/journal/analysis.ts',
    ],
    tests: [
      'tools/e2e/tests/dreamer-ai-consent.web.e2e.ts',
      'tools/e2e/tests/dreamer-ai-consent-settings.web.e2e.ts',
      'tools/e2e/tests/dreamer-first-text-capture.web.e2e.ts',
      'tools/e2e/tests/dreamer-guest-limits.web.e2e.ts',
      'tools/e2e/tests/dreamer-billing.web.e2e.ts',
      'tools/e2e/tests/dreamer-analysis-preview.web.e2e.ts',
      'tools/e2e/tests/dreamer-web-dialogs.web.e2e.ts',
    ],
  },
  {
    id: 'exploration', tags: ['zone-exploration'], product: 'dreamer', platform: 'web',
    sources: [
      'app/(tabs)/explore.tsx', 'app/symbol-detail/', 'app/symbol-dictionary.tsx',
      'app/dream-guide/', 'app/dream-guides.tsx', 'app/collection.tsx', 'app/ritual/',
      'apps/dreamer/features/symbols/', 'apps/dreamer/features/badges/', 'apps/dreamer/features/guides/',
      'apps/dreamer/features/ritual/',
    ],
    tests: [
      'tools/e2e/tests/dreamer-explorer-repertoire.web.e2e.ts',
      'tools/e2e/tests/dreamer-symbol-dictionary.web.e2e.ts',
      'tools/e2e/tests/dreamer-symbol-links.web.e2e.ts',
      'tools/e2e/tests/dreamer-guide-progress.web.e2e.ts',
      'tools/e2e/tests/dreamer-badge-collection.web.e2e.ts',
      'tools/e2e/tests/dreamer-guest-collection.web.e2e.ts',
      'tools/e2e/tests/dreamer-dream-guides.web.e2e.ts',
      'tools/e2e/tests/dreamer-visual-overflow.web.e2e.ts',
    ],
  },
  {
    id: 'lettre-recap', tags: ['zone-lettre-recap'], product: 'dreamer', platform: 'web',
    sources: ['app/moon-letter.tsx', 'app/weekly-recap.tsx', 'apps/dreamer/features/recap/',
      'apps/dreamer/features/home/HomeMoonLetterRow.tsx', 'apps/dreamer/features/home/HomeWeekNights.tsx', 'apps/dreamer/features/home/HomeRecurringCard.tsx'],
    tests: ['tools/e2e/tests/dreamer-moon-letter.web.e2e.ts', 'tools/e2e/tests/dreamer-weekly-recap.web.e2e.ts',
      'tools/e2e/tests/dreamer-today-fomo.web.e2e.ts'],
  },
  {
    id: 'accueil', tags: ['zone-accueil'], product: 'dreamer', platform: 'web',
    sources: ['app/(tabs)/index.tsx', 'apps/dreamer/features/home/', 'apps/dreamer/features/quota/MonthEndAnalysesCard.tsx',
      'apps/dreamer/features/quota/monthEndAnalyses.ts', 'apps/dreamer/core/dream/fullMoon.ts', 'apps/dreamer/features/trends/weekConstellations.ts',
      // The release notes open over the first screen after an update.
      'apps/dreamer/core/ui/WhatsNewModal.tsx', 'apps/dreamer/core/releaseNotes.ts', 'shared/platform/appVersion.ts'],
    tests: ['tools/e2e/tests/dreamer-home-editorial.web.e2e.ts', 'tools/e2e/tests/dreamer-today-fomo.web.e2e.ts',
      'tools/e2e/tests/dreamer-whats-new.web.e2e.ts'],
  },
  {
    id: 'tendances', tags: ['zone-tendances'], product: 'dreamer', platform: 'web',
    // Each Trends door opens the journal through its filter link.
    sources: ['app/(tabs)/statistics.tsx', 'apps/dreamer/features/trends/', 'apps/dreamer/core/dream/fullMoon.ts',
      'apps/dreamer/features/journal/filterLink.ts',
      // The constellation atlas opens from Trends.
      'app/constellations.tsx', 'app/constellation/', 'apps/dreamer/features/atlas/'],
    tests: ['tools/e2e/tests/dreamer-trends-editorial.web.e2e.ts', 'tools/e2e/tests/dreamer-today-fomo.web.e2e.ts',
      'tools/e2e/tests/dreamer-constellation-atlas.web.e2e.ts'],
  },
  {
    id: 'onboarding', tags: ['zone-onboarding'], product: 'dreamer', platform: 'web',
    sources: ['app/onboarding.tsx', 'apps/dreamer/features/onboarding/', 'apps/dreamer/features/onboarding/OnboardingContext.tsx', 'apps/dreamer/features/onboarding/state.ts'],
    // Settings replays the introduction and keeps a finished onboarding finished.
    tests: ['tools/e2e/tests/dreamer-onboarding-features.web.e2e.ts', 'tools/e2e/tests/dreamer-onboarding-features-stories.web.e2e.ts',
      'tools/e2e/tests/dreamer-onboarding-features-explorer.web.e2e.ts', 'tools/e2e/tests/dreamer-settings.web.e2e.ts',
      'tools/e2e/tests/dreamer-onboarding-recovery.web.e2e.ts'],
  },
  {
    id: 'navigation', tags: ['zone-navigation'], product: 'dreamer', platform: 'web',
    sources: [
      'app/_layout.tsx', 'app/(tabs)/_layout.tsx', 'apps/dreamer/core/ui/DreamerRootLayout.tsx',
      'shared/ui/TabBarGlass.tsx', 'apps/dreamer/core/navigation/',
      'shared/design/ContentWindowContext.tsx', 'shared/design/layout.ts',
    ],
    tests: ['tools/e2e/tests/dreamer-desktop-shell.web.e2e.ts', 'tools/e2e/tests/dreamer-visual-overflow.web.e2e.ts'],
  },
  {
    id: 'apparence', tags: ['zone-apparence'], product: 'dreamer', platform: 'web',
    // The palette is the colour source of the CSS and of every contextual background.
    sources: ['shared/ui/DreamerBackground.tsx', 'apps/dreamer/core/ui/NightSkyBand.tsx',
      'shared/ui/AtmosphericBackground.tsx', 'shared/design/dreamerArtwork.ts',
      'shared/design/noctaliaPalette.ts', 'shared/design/ThemeContext.tsx',
      // The titles laid over the paintings: their contrast broke twice unseen (#467, #1033).
      'apps/dreamer/core/ui/NoctaliaScreenHeader.tsx', 'apps/dreamer/features/journal/ui/JournalTabHeader.tsx'],
    tests: ['tools/e2e/tests/dreamer-backgrounds.web.e2e.ts', 'tools/e2e/tests/dreamer-settings.web.e2e.ts'],
  },
  {
    id: 'lucid',
    tags: ['zone-lucid'],
    product: 'lucid',
    platform: 'web',
    // What Lucid shares with Dreamer: shared/, its stores' key-value storage and its palette.
    sources: ['apps/lucid/', 'shared/', 'shared/storage/keyValueStorage.ts', 'shared/design/lucidPalette.ts'],
    tests: ['tools/e2e/tests/lucid.web.e2e.ts', 'tools/e2e/tests/lucid.ambience.web.e2e.ts', 'tools/e2e/tests/lucid.pr237.web.e2e.ts', 'tools/e2e/tests/lucid.sleep.web.e2e.ts'],
  },
  {
    id: 'meditation',
    tags: ['zone-meditation'],
    product: 'meditation',
    platform: 'web',
    sources: ['apps/meditation/'],
    tests: ['tools/e2e/tests/meditation.web.e2e.ts'],
  },
];

/**
 * Web journeys no zone selects on purpose, each with its reason. Every other
 * Dreamer, Lucid and Meditation web journey is listed in a zone or carries a
 * zone tag (zone-filter.test.mjs), so a new journey cannot become release-only
 * by omission.
 */
export const UNZONED = Object.freeze({
  'tools/e2e/tests/dreamer-release-guest.web.e2e.ts': 'régression large de toutes les surfaces, jouée par la campagne de release',
  'tools/e2e/tests/dreamer-release-story.web.e2e.ts': 'régression large de toutes les surfaces, jouée par la campagne de release',
  'tools/e2e/tests/dreamer-release-journal.web.e2e.ts': 'régression large de toutes les surfaces, jouée par la campagne de release',
  'tools/e2e/tests/dreamer-personas.web.e2e.ts': 'aucun test sans E2E_PERSONAS=1 : la campagne personas, facultative, appelle des modèles',
});

/**
 * A unit test or snapshot under an app folder: no bundle loads it, so it
 * starts no web journey (Jest runs it in verify:pr).
 * @param {string} file
 */
export function isUnitTestPath(file) {
  return file.includes('__tests__/') || /\.test\.[^/]+$/.test(file) || file.endsWith('.snap');
}

/**
 * A Markdown file: no bundle loads it (metro.config.js assetExts has no md), so
 * a README or a guide under an app folder starts no web journey.
 * @param {string} file
 */
export function isDocumentPath(file) {
  return /\.mdx?$/i.test(file);
}

/** @param {string} file */
export function isSmokeStackPath(file) {
  return SMOKE_STACK.some(path => (path.endsWith('/') ? file.startsWith(path) : file === path));
}

/**
 * A changed web journey of a release-only file (UNZONED) stays in the
 * release campaign: the PR gate does not run it for its own edit.
 * @param {string} file
 */
export function isUnzonedJourney(file) {
  return Object.hasOwn(UNZONED, file);
}

/**
 * Shared steps of web journeys, with the journeys that import them. A change to
 * one runs those journeys in the PR gate, as an edit to the journeys would.
 * zone-filter.test.mjs keeps each list equal to the files that import the module.
 */
export const SHARED_JOURNEY_STEPS = Object.freeze({
  'tools/e2e/web-journeys.ts': ['tools/e2e/tests/dreamer-billing.web.e2e.ts', 'tools/e2e/tests/dreamer-forgot-password.web.e2e.ts', 'tools/e2e/tests/dreamer-guest-collection.web.e2e.ts', 'tools/e2e/tests/dreamer-image-retry.web.e2e.ts', 'tools/e2e/tests/dreamer-journal-filters.web.e2e.ts', 'tools/e2e/tests/dreamer-journeys.web.e2e.ts', 'tools/e2e/tests/dreamer-locale-de.web.e2e.ts', 'tools/e2e/tests/dreamer-plus-analysis.web.e2e.ts'],
  'tools/e2e/traced-parity-test.ts': ['tools/e2e/tests/dreamer-billing.web.e2e.ts', 'tools/e2e/tests/dreamer-capture-chat.web.e2e.ts', 'tools/e2e/tests/dreamer-capture-editor.web.e2e.ts', 'tools/e2e/tests/dreamer-capture-save.web.e2e.ts', 'tools/e2e/tests/dreamer-first-text-capture.web.e2e.ts', 'tools/e2e/tests/dreamer-forgot-password.web.e2e.ts', 'tools/e2e/tests/dreamer-image-retry.web.e2e.ts', 'tools/e2e/tests/dreamer-journal-filters.web.e2e.ts', 'tools/e2e/tests/dreamer-journal-type-filter.web.e2e.ts', 'tools/e2e/tests/dreamer-journeys.web.e2e.ts', 'tools/e2e/tests/dreamer-locale-de.web.e2e.ts', 'tools/e2e/tests/dreamer-plus-analysis.web.e2e.ts', 'tools/e2e/tests/dreamer-reflection-context.web.e2e.ts', 'tools/e2e/tests/dreamer-system-speech.web.e2e.ts'],
  'tools/e2e/onboarding-fixtures.ts': ['tools/e2e/tests/dreamer-onboarding-features.web.e2e.ts', 'tools/e2e/tests/dreamer-onboarding-features-explorer.web.e2e.ts', 'tools/e2e/tests/dreamer-onboarding-features-stories.web.e2e.ts'],
});

/**
 * The web journey files a changed file stands for: itself when it is a journey
 * the PR gate runs, the importers of a shared step, else none.
 * @param {string} file
 */
export function journeysOfChange(file) {
  if (Object.hasOwn(SHARED_JOURNEY_STEPS, file)) return SHARED_JOURNEY_STEPS[file];
  return file.startsWith('tools/e2e/tests/') && file.endsWith('.e2e.ts') && !isNativeJourney(file) && !isUnzonedJourney(file)
    ? [file] : [];
}

/** @param {string} source @param {string} file */
export function sourceMatches(source, file) {
  if (isUnitTestPath(file) || isDocumentPath(file)) return false;
  if (source.endsWith('/')) return file.startsWith(source);
  if (file === source) return true;
  if (!source.includes('.')) return file.startsWith(source);
  return false;
}

/** @param {readonly string[]} files */
export function zonesForFiles(files) {
  return ZONES.filter(zone => files.some(file => zone.sources.some(source => sourceMatches(source, file))));
}

/** @param {string} file */
export function isDreamerAppPath(file) {
  if (isUnitTestPath(file) || isDocumentPath(file)) return false;
  if (file.startsWith('apps/') && !file.startsWith('apps/dreamer/')) return false;
  return DREAMER_APP_ROOTS.some(root => file === root.slice(0, -1) || file.startsWith(root));
}

/**
 * Folders no web journey of Dreamer or Lucid loads: the site, Meditation, the
 * servers, the native projects, the tooling and the store files. Dreamer does
 * bundle some of the site's images. The journeys themselves are chosen by their
 * own rule (journeysOfChange).
 */
const OUTSIDE_WEB_APPS = /^(?:apps\/(?:meditation|site)|docs-src(?!\/static\/img\/)|marketing|data\/symbol-lots|scripts(?!\/metro-)|supabase|tests|plugins|app-intents|fastlane|release|tools\/(?:dev-local|expo-agent|prototypes)|tools\/e2e\/tests|\.[^/]+)\//;

/**
 * The changed files the zones say nothing of, although a Dreamer or Lucid
 * screen may load them. A path this list does not know stays in it.
 * @param {readonly string[]} files
 */
export function unzonedFiles(files) {
  return files.filter(file => !OUTSIDE_WEB_APPS.test(file) && !isUnitTestPath(file) && !isDocumentPath(file)
    // Lucid runs on shared Dreamer code: only a Dreamer zone speaks for the Dreamer screens that use it.
    && !zonesForFiles([file]).some(zone => zone.product === 'dreamer' || !isDreamerAppPath(file)));
}

/** @param {string} file */
export function isNativeJourney(file) {
  return file.startsWith('tools/e2e/tests/') && (
    file.includes('.mobile.') || file.includes('.iphone-') || file.includes('native-performance')
  );
}

/**
 * Tests the zone filter leaves out. `tests[].file` is repository-relative.
 * Smoke and bug-bash tags are never part of this selection: smoke has its own
 * PR check, and bug-bash repros stay on the release step.
 * @param {readonly { id: string, tags: readonly string[], file: string }[]} tests
 * @param {readonly string[]} files
 */
/** True only when a run handed the filter a `--changed-since` change set. */
export function filterIsActive(context) {
  return Array.isArray(context?.changes?.files);
}

/** Relevance a test filter gives a kept journey (e2e 0.23.1 bands at 0.75, 0.5 and 0.25). */
export const RELEVANCE_CHANGED_TEST = 1;
export const RELEVANCE_ZONE = 0.75;
export const RELEVANCE_UNSCORED = 0.5;

export function parcoursExclude(tests, files, locale) {
  const zones = zonesForFiles(files);
  const changedTests = new Set(files.flatMap(journeysOfChange));
  const tags = new Set(zones.flatMap(zone => zone.tags));
  const testFiles = new Set(zones.flatMap(zone => zone.tests));
  const updated = updatedProducts(files);
  const exclude = {};
  const relevance = {};
  for (const test of tests) {
    const locales = test.tags.filter(tag => tag.startsWith('locale-'));
    if (locale && locales.length && !locales.includes(`locale-${locale}`)) {
      exclude[test.id] = 'ce parcours appartient à un autre contexte de langue';
      continue;
    }
    if (test.tags.includes(SMOKE_TAG)) {
      exclude[test.id] = 'la fumée PR joue ce parcours';
      continue;
    }
    if (test.tags.includes(BUGBASH_TAG)) {
      exclude[test.id] = 'bug bash hors porte PR';
      continue;
    }
    const tagged = test.tags.some(tag => tags.has(tag));
    const listed = testFiles.has(test.file) || changedTests.has(test.file);
    const reached = updated.some(product => test.file.startsWith(`tools/e2e/tests/${product}`));
    if (!tagged && !listed && !reached) exclude[test.id] = UNTOUCHED;
    // e2e 0.23.1 starts the likeliest files first: a journey whose own file changed,
    // then the journeys of a touched zone, then those only a package update brings.
    // It never leaves a test out.
    else relevance[test.id] = changedTests.has(test.file) ? RELEVANCE_CHANGED_TEST : tagged || listed ? RELEVANCE_ZONE : RELEVANCE_UNSCORED;
  }
  const names = [...(updated.length ? ['dependances'] : []), ...zones.map(zone => zone.id)];
  const note = names.length ? names.join(',') : changedTests.size ? 'tests-modifies' : 'aucun-parcours';
  return { exclude, relevance, note };
}

/**
 * Whether a `--changed-since` selection that runs nothing owes the PR gate nothing.
 * The engine lists static skips before applying the zone filter. Skips from a
 * different locale, untouched journeys, or the smoke check do not count. A
 * selected journey skipped in its own locale still fails the gate.
 * `pairs[].file` is relative to tools/e2e, as the engine lists it.
 * @param {readonly { id: string, tags: readonly string[], file: string, disposition: string }[]} pairs
 * @param {readonly string[]} files
 * @param {string | undefined} locale
 */
export function selectionOwesNothing(pairs, files, locale) {
  if (pairs.some(pair => pair.disposition === 'run')) return false;
  const skipped = pairs.filter(pair => pair.disposition === 'skip')
    .map(pair => ({ id: pair.id, tags: pair.tags, file: `tools/e2e/${pair.file}` }));
  const { exclude } = parcoursExclude(skipped, files, locale);
  return skipped.every(pair => exclude[pair.id] !== undefined);
}

/**
 * The zones' answer, widened by the model's. A parcours the zones leave out only
 * because the diff misses its zone runs unless the model also leaves it out.
 * Smoke and bug-bash exclusions stand: those tests have their own checks.
 * @param {{ exclude: Record<string, string>, note?: string }} zones
 * @param {{ exclude: Record<string, string>, note?: string }} verdict the model's answer about the parcours `UNTOUCHED` names
 */
export function widenWithDecision(zones, verdict) {
  const exclude = {};
  const relevance = { ...zones.relevance };
  let kept = 0;
  for (const [id, reason] of Object.entries(zones.exclude)) {
    if (reason !== UNTOUCHED) exclude[id] = reason;
    else if (verdict.exclude[id] !== undefined) exclude[id] = `${UNTOUCHED} (modele : ${verdict.exclude[id]})`;
    else {
      kept += 1;
      // The model's own score for a parcours it brought back (decision 0.3.3), else the middle band.
      const score = verdict.relevance?.[id];
      relevance[id] = Number.isFinite(score) && score >= 0 && score <= 1 ? score : RELEVANCE_UNSCORED;
    }
  }
  const note = [zones.note, `modele : ${kept} parcours hors zone repris`, verdict.note].filter(Boolean).join('; ');
  return { exclude, relevance, note };
}
