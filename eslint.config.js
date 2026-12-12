// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const { REANIMATED_STUBBED_EXPORTS } = require('./scripts/metro-native-stubs');
const sharedRules = require('./scripts/eslint-noctalia-rules.cjs');

// Some native profiles resolve these modules to empty stubs or a shim
// (scripts/metro-native-stubs.js), so a value import would be undefined at
// runtime. Remove the stub before adopting one of them.
const stubbedImportPaths = [
  {
    name: 'react-native-reanimated',
    importNames: REANIMATED_STUBBED_EXPORTS,
    message: 'Metro stubs this Reanimated preset on native (scripts/metro-native-stubs.js); use FadeIn/FadeOut, LinearTransition or a keyframe.',
  },
  {
    name: '@supabase/supabase-js',
    importNames: [
      'REALTIME_CHANNEL_STATES',
      'REALTIME_LISTEN_TYPES',
      'REALTIME_POSTGRES_CHANGES_LISTEN_EVENT',
      'REALTIME_PRESENCE_LISTEN_EVENTS',
      'REALTIME_SUBSCRIBE_STATES',
      'RealtimeChannel',
      'RealtimeClient',
      'RealtimePresence',
      'WebSocketFactory',
    ],
    message: 'Lucid and mock-only native bundles use a Supabase Realtime shim (scripts/metro-native-stubs.js).',
  },
  {
    name: 'react-native-enriched-markdown',
    importNames: ['EnrichedMarkdownTextInput'],
    message: 'Metro stubs the unused Markdown editor (scripts/metro-native-stubs.js).',
  },
  {
    name: '@supabase/realtime-js',
    message: 'Lucid and mock-only native bundles use a Supabase Realtime shim (scripts/metro-native-stubs.js).',
  },
];
// Files React Compiler still leaves unoptimized, or that suppress a hook rule it relies on.
// The list only shrinks: take a file out with the change that makes it compile.
const reactCompilerDebt = [
  'apps/lucid/core/ui/LucidJournalDiscovery.tsx',
  'apps/lucid/core/ui/LucidJourneyMap.tsx',
  'apps/lucid/core/ui/LucidRootLayout.tsx',
  'apps/dreamer/features/trends/useCountUp.ts',
  'shared/auth/AuthContext.tsx',
  'apps/lucid/core/context/LucidTrainerContext.tsx',
  'apps/dreamer/features/onboarding/OnboardingContext.tsx',
  'apps/dreamer/features/capture/conversation/useCaptureConversation.ts',
  'apps/dreamer/features/journal/useDreamJournal.ts',
  'apps/dreamer/features/journal/media/useDreamMedia.ts',
  'apps/dreamer/features/journal/useDreamPersistence.ts',
  'apps/dreamer/features/capture/recall/useDreamRecallAssistant.ts',
  'apps/dreamer/features/journal/share/useDreamShareComposite.ts',
  'apps/dreamer/core/notifications/useEngagementReminders.ts',
  'apps/dreamer/features/journal/useJournalLayoutPreference.ts',
  'apps/lucid/features/morning-voice/useLocalLucidVoiceAvailability.ts',
  'apps/lucid/features/dream-atlas/useLucidDreamAtlas.ts',
  'apps/lucid/features/dream-rehearsal/useLucidDreamRehearsal.ts',
  'apps/lucid/features/morning-voice/useLucidMorningVoiceNotes.ts',
  'apps/lucid/features/morning-voice/useLucidMorningVoiceRecorder.ts',
  'apps/lucid/core/hooks/useLucidNightAudio.ts',
  'apps/lucid/features/ssild-lab/useLucidSsildSensoryLab.ts',
  'apps/lucid/features/stabilization-lab/useLucidStabilizationLab.ts',
  'apps/dreamer/core/notifications/useNotificationDreamImport.ts',
  'apps/dreamer/features/quota/useQuota.ts',
  'apps/dreamer/features/capture/draft/useRecordingDraftPersistence.ts',
  'apps/dreamer/core/speech/useRecordingSession.ts',
  'apps/dreamer/core/notifications/useReminderOptIn.ts',
  'shared/subscription/internal/useSubscriptionInternal.ts',
  'shared/i18n/useTranslation.ts',
  // Lucid routes whose handlers hold a `finally` or a `throw` inside `try` (react-hooks/todo).
  // shared/platform/attempt.ts would compile them, but its `finally` runs microtasks later than the block
  // does, so the busy/saving flags would drop at a different time.
  'apps/lucid/app/lucid/(tabs)/settings.tsx',
  'apps/lucid/app/lucid/account.tsx',
  'apps/lucid/app/lucid/data.tsx',
  'apps/lucid/app/lucid/dream-rehearsal.tsx',
  'apps/lucid/app/lucid/dream-signs.tsx',
  'apps/lucid/app/lucid/journal-import.tsx',
  'apps/lucid/app/lucid/morning-voice.tsx',
  'apps/lucid/app/lucid/morning.tsx',
  'apps/lucid/app/lucid/onboarding.tsx',
  'apps/lucid/app/lucid/permissions.tsx',
  'apps/lucid/app/lucid/program/\\[id\\].tsx',
  'apps/lucid/app/lucid/reality-check.tsx',
  'apps/lucid/app/lucid/session/\\[program\\]/\\[session\\].tsx',
  'apps/lucid/app/lucid/sleep-integration.tsx',
  'apps/lucid/app/lucid/ssild-lab.tsx',
  'apps/lucid/app/lucid/stabilization-lab.tsx',
  'apps/lucid/app/lucid/subscription.tsx',
  'apps/lucid/app/lucid/weekly.tsx',
];

// React Compiler skips a component or hook that suppresses one of these rules.
const hookRuleSuppression = /eslint-disable(?:-next-line|-line)?\s[^\n]*react-hooks\/(?:exhaustive-deps|rules-of-hooks)/;
const noctaliaPlugin = {
  rules: {
    ...sharedRules.rules,
    'no-hook-rule-suppression': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          suppressed: 'React Compiler leaves this whole component unoptimized when a hook rule is suppressed. Read the latest value through useEffectEvent or a ref instead.',
        },
      },
      create(context) {
        return {
          Program() {
            for (const comment of context.sourceCode.getAllComments()) {
              if (hookRuleSuppression.test(comment.value)) {
                context.report({ loc: comment.loc, messageId: 'suppressed' });
              }
            }
          },
        };
      },
    },
  },
};

const testFiles = [
  '**/__tests__/**/*.{js,jsx,ts,tsx}',
  '**/*.test.{js,jsx,ts,tsx}',
  '**/*.posix-native.ts',
  '**/*.spec.{js,jsx,ts,tsx}',
  'tests/**',
];

const appSources = ['app/**/*.{ts,tsx}', 'apps/dreamer/**/*.{ts,tsx}', 'apps/lucid/**/*.{ts,tsx}', 'shared/**/*.{ts,tsx}'];
// Files that call fetch without shared/network/http.ts: a local file URI, a bundled
// asset, the Lucid import that talks to another product's origin with its own
// redirect and abort rules, and the AI answer read as a stream. The list only shrinks.
const throughHttp = 'App requests go through fetchJSON in shared/network/http.ts (session token, timeout, retries, errors without the response body); URLs resolve in shared/network/config.ts.';
// The other ways to reach fetch: Expo's own, and the global read as a property.
const otherFetch = [
  { selector: "ImportDeclaration[source.value='expo/fetch']", message: throughHttp },
  { selector: "MemberExpression[object.name=/^(globalThis|window|global|self)$/][property.name='fetch']", message: throughHttp },
];
const tabSlide = {
  selector: "Property[key.name='animation'] Literal[value='shift']",
  message: "Tabs never slide: a tab is a place, not a step. Use animation: 'none' (or 'fade').",
};
const directFetch = [
  'apps/dreamer/features/analysis/ai/real.ts',
  'apps/dreamer/features/journal/media/nativeImageAdapter.ts',
  'apps/dreamer/features/symbols/contentAsset.web.ts',
  'apps/lucid/features/journal-import/runtime.ts',
];

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'scripts/archive/**'],
  },
  {
    rules: {
      // SDK 56 promotes React Compiler diagnostics to lint errors. This app already
      // enables React Compiler; remaining diagnostics are migration/optimization
      // follow-ups, and the compiler safely skips components it cannot optimize.
      'react-hooks/error-boundaries': 'warn',
      'react-hooks/globals': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
  {
    // The build skips silently a component React Compiler cannot compile: here it is an error.
    // `todo` names what the compiler does not handle yet; shared/platform/attempt.ts says what to do about it.
    files: ['app/**/*.{ts,tsx}', 'apps/lucid/app/**/*.{ts,tsx}', 'apps/dreamer/**/*.{ts,tsx}', 'apps/lucid/core/{context,hooks,ui}/**/*.{ts,tsx}', 'apps/lucid/features/**/use*.{ts,tsx}', 'apps/lucid/features/**/[A-Z]*.tsx', 'shared/**/*.{ts,tsx}'],
    ignores: [...testFiles, ...reactCompilerDebt],
    plugins: { noctalia: noctaliaPlugin },
    rules: {
      'react-hooks/todo': 'error',
      'react-hooks/invariant': 'error',
      'noctalia/no-hook-rule-suppression': 'error',
    },
  },
  {
    files: appSources,
    ignores: testFiles,
    plugins: { noctalia: noctaliaPlugin },
    rules: {
      'noctalia/no-fill-as-text': ['error', { fill: 'champagne', instead: 'Use `text-champagne-on`.' }],
    },
  },
  {
    files: appSources,
    ignores: [...testFiles, 'shared/network/**', ...directFetch],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: throughHttp }],
      'no-restricted-syntax': ['error', ...otherFetch],
    },
  },
  {
    // The files that render a tab navigator. A later block replaces the rule's
    // options, so this one repeats the fetch selectors.
    files: ['**/(tabs)/_layout.tsx', 'apps/dreamer/core/navigation/TabLayout.tsx'],
    rules: { 'no-restricted-syntax': ['error', ...otherFetch, tabSlide] },
  },
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      // TypeScript (and Deno for Edge Functions) already checks namespace
      // members. Keep the import rule for JavaScript, which has no such check.
      // https://typescript-eslint.io/troubleshooting/typed-linting/performance/#eslint-plugin-import
      'import/namespace': 'off',
    },
  },
  {
    files: ['**/*.{js,jsx}'],
    ignores: testFiles,
    rules: {
      'no-restricted-imports': ['error', { paths: stubbedImportPaths }],
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    ignores: testFiles,
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        { paths: stubbedImportPaths.map((entry) => ({ ...entry, allowTypeImports: true })) },
      ],
    },
  },
  {
    files: ['scripts/**/*.{js,cjs,mjs}'],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        __filename: 'readonly',
        Buffer: 'readonly',
      },
    },
    rules: {
      'no-redeclare': ['warn', { builtinGlobals: false }],
    },
  },
  {
    files: ['supabase/functions/**/*.{ts,tsx}'],
    languageOptions: {
      globals: {
        Deno: 'readonly',
      },
    },
    rules: {
      'import/no-unresolved': 'off',
    },
  },
  {
    files: ['shared/auth/auth.ts', 'apps/dreamer/features/journal/remote/supabaseDreamService.ts'],
    rules: {
      // These runtime bridges intentionally require optional native/mock modules
      // after environment detection so web, native, and Jest bundles stay loadable.
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
  {
    files: [
      '**/__tests__/**/*.{js,jsx,ts,tsx}',
      '**/*.test.{js,jsx,ts,tsx}',
      '**/*.posix-native.ts',
      '**/*.spec.{js,jsx,ts,tsx}',
    ],
    languageOptions: {
      globals: {
        afterAll: 'readonly',
        afterEach: 'readonly',
        beforeAll: 'readonly',
        beforeEach: 'readonly',
        describe: 'readonly',
        expect: 'readonly',
        fdescribe: 'readonly',
        fit: 'readonly',
        it: 'readonly',
        jest: 'readonly',
        pit: 'readonly',
        test: 'readonly',
        xdescribe: 'readonly',
        xit: 'readonly',
        xtest: 'readonly',
      },
    },
    rules: {
      'expo/no-dynamic-env-var': 'off',
      // Tests intentionally use require() for module isolation and Jest resetModules flows.
      '@typescript-eslint/no-require-imports': 'off',
      'no-restricted-syntax': ['error', {
        selector: "CallExpression[callee.property.name=/^(toMatchSnapshot|toMatchInlineSnapshot|toThrowErrorMatchingSnapshot|toThrowErrorMatchingInlineSnapshot)$/]",
        message: 'No snapshot: assert the behaviour the test is named for, so it goes red when that behaviour breaks and only then.',
      }],
    },
  },
]);
