const fs = require('node:fs');
const path = require('node:path');
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const noctalia = require('../../scripts/eslint-noctalia-rules.cjs');

// The colour tokens of global.css: `text-<token>` is a colour utility, `text-body` a size.
const colourTokens = [...new Set(
  [...fs.readFileSync(path.join(__dirname, 'global.css'), 'utf8').matchAll(/--color-([a-z][a-z0-9-]*)\s*:/g)].map(match => match[1]),
)];

const tests = ['tests/**', '**/*.test.{ts,tsx}'];

// Reanimated's entering, exiting and layout presets were left at a partial opacity
// here; components/atmosphere/Beat.tsx shows the shared-value replacement. Lift
// this once a pilot on the installed version passes on a device.
const layoutPresets = [
  'FadeIn', 'FadeInDown', 'FadeInUp', 'FadeInLeft', 'FadeInRight',
  'FadeOut', 'FadeOutDown', 'FadeOutUp', 'FadeOutLeft', 'FadeOutRight',
  'SlideInDown', 'SlideInUp', 'SlideInLeft', 'SlideInRight',
  'SlideOutDown', 'SlideOutUp', 'SlideOutLeft', 'SlideOutRight',
  'ZoomIn', 'ZoomOut', 'Layout', 'LinearTransition', 'FadingTransition', 'SequencedTransition', 'CurvedTransition',
];

const everywhere = [
  {
    name: 'react-native',
    importNames: ['Appearance'],
    message: 'Uniwind owns the theme: `auto` goes to Uniwind.setTheme(\'system\') and the resolved theme is read with useUniwind(). A manual Appearance listener drifts from it.',
  },
  {
    name: 'react-native-reanimated',
    importNames: layoutPresets,
    message: 'Layout presets were left at a partial opacity in this app: drive a shared value with withTiming, as components/atmosphere/Beat.tsx does.',
  },
];
// One breath for the whole app: only the provider and the breathing-exercise
// engine repeat an animation; a surface that pulses reads useBreath().
const ownLoop = {
  name: 'react-native-reanimated',
  importNames: ['withRepeat'],
  message: 'The breath is single: read useBreath() (context/BreathContext) and derive the pulse from it. A loop of its own drifts out of rhythm with the rest of the app.',
};
const loopOwners = ['context/BreathContext.tsx', 'hooks/useBreathEngine.ts'];
const audio = {
  name: 'expo-audio',
  allowTypeImports: true,
  message: 'Audio goes through services/audioService, which the mock replaces in E2E and in development without audio files.',
};
const icons = [
  { name: 'expo-symbols', message: 'Icons go through IconSymbol (components/ui/icon-symbol): SF Symbols on iOS, their Material match elsewhere.' },
  { name: '@expo/vector-icons', message: 'Icons go through IconSymbol (components/ui/icon-symbol): SF Symbols on iOS, their Material match elsewhere.' },
];
const iconPatterns = [{
  group: ['@expo/vector-icons/*'],
  message: 'Icons go through IconSymbol (components/ui/icon-symbol): SF Symbols on iOS, their Material match elsewhere.',
}];
const restricted = (paths, patterns = iconPatterns) => ['error', { paths, patterns }];
const envAccess = {
  selector: "MemberExpression[object.name='process'][property.name='env']",
  message: 'Read environment values through lib/env.ts: EXPO_PUBLIC_* is inlined only where the key is written in full, and one place keeps the list.',
};
// The import list above names the common presets; the props catch the other sixty.
const layoutProp = {
  selector: "JSXAttribute[name.name=/^(entering|exiting|layout)$/]",
  message: 'Layout animations were left at a partial opacity in this app: drive a shared value with withTiming, as components/atmosphere/Beat.tsx does.',
};
const nativeLoop = {
  selector: "CallExpression[callee.object.name='Animated'][callee.property.name='loop']",
  message: 'The breath is single: read useBreath() (context/BreathContext) and derive the pulse from it.',
};
const tabSlide = {
  selector: "Property[key.name='animation'] Literal[value='shift']",
  message: "Tabs never slide: a tab is a place, not a step. Use animation: 'none' (or 'fade').",
};

// Files that still write a colour outside constants/theme.ts. The list only
// shrinks: take a file out with the change that moves its colours to the theme.
const colourLiteralDebt = [
  'app/(drawer)/_layout.tsx',
  'components/immersive/FogField.tsx',
  'components/immersive/GroundedOrb.tsx',
  'components/onboarding/DurationLunarDial.tsx',
  'components/onboarding/ExperienceJourney.tsx',
  'components/onboarding/GoalSanctuaryCard.tsx',
  'components/onboarding/ReminderOrbitalClock.tsx',
  'components/session/SessionArtwork.tsx',
  'components/worlds/WorldScene.tsx',
  'content/breathing.ts',
  'content/categories.ts',
];

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', '.expo/*', 'node_modules/*'] },
  {
    files: ['**/*.{ts,tsx}'],
    ignores: tests,
    plugins: { noctalia },
    rules: {
      '@typescript-eslint/no-restricted-imports': restricted([...everywhere, ownLoop, audio, ...icons]),
      'no-restricted-syntax': ['error', envAccess, layoutProp, nativeLoop, tabSlide],
      'noctalia/no-fill-as-text': ['error', { fill: 'champagne', instead: 'Use tone="accent" on Text, or tone="onAccent" on a champagne fill.' }],
      'noctalia/no-text-colour-class': ['error', { components: ['Text'], colours: colourTokens }],
      'noctalia/loop-respects-reduced-motion': 'error',
    },
  },
  {
    files: ['app/**/*.{ts,tsx}', 'components/**/*.{ts,tsx}', 'content/**/*.ts', 'context/**/*.{ts,tsx}', 'hooks/**/*.{ts,tsx}'],
    ignores: [...tests, ...colourLiteralDebt],
    rules: { 'noctalia/no-colour-literal': 'error' },
  },
  { files: ['lib/env.ts'], rules: { 'no-restricted-syntax': ['error', layoutProp, nativeLoop, tabSlide] } },
  {
    files: loopOwners,
    rules: { '@typescript-eslint/no-restricted-imports': restricted([...everywhere, audio, ...icons]) },
  },
  {
    files: ['services/audioServiceReal.ts'],
    rules: { '@typescript-eslint/no-restricted-imports': restricted([...everywhere, ownLoop, ...icons]) },
  },
  {
    files: ['components/ui/icon-symbol.tsx', 'components/ui/icon-symbol.ios.tsx'],
    rules: { '@typescript-eslint/no-restricted-imports': restricted([...everywhere, ownLoop, audio], []) },
  },
  {
    files: tests,
    rules: {
      'no-restricted-syntax': ['error', {
        selector: "CallExpression[callee.property.name=/^(toMatchSnapshot|toMatchInlineSnapshot|toThrowErrorMatchingSnapshot|toThrowErrorMatchingInlineSnapshot)$/]",
        message: 'No snapshot: assert the behaviour the test is named for, so it goes red when that behaviour breaks and only then.',
      }],
    },
  },
]);
