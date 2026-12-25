'use strict';

// Dreamer renders Markdown. Metro omits the editor and ESLint guards its import.
// Fabric's component provider skips classes absent from the current target.
//
// trimDreamerMarkdownEditor.rb runs this file during `pod install`: it writes
// { target, files, configurations: [{ type, excluded }] } to stdin and reads
// one entry per configuration, in order: the new EXCLUDED_SOURCE_FILE_NAMES,
// or null to leave the configuration alone.

const path = require('node:path');

const TARGET = 'ReactNativeEnrichedMarkdown';
const EDITOR_SOURCE = /\/react-native-enriched-markdown\/ios\/input\/.*\.mm?$/;

function planExclusions({ target, files, configurations }) {
  const unchanged = configurations.map(() => null);
  if (target !== TARGET) return unchanged;

  const names = files.filter((file) => EDITOR_SOURCE.test(file)).map((file) => path.posix.basename(file)).sort();
  if (!names.includes('EnrichedMarkdownTextInput.mm')) return unchanged;

  // Xcode matches these exclusions by filename throughout the pod. Leave
  // the pod intact if a future version shares a filename with the reader.
  const reader = new Set(files.filter((file) => !EDITOR_SOURCE.test(file)).map((file) => path.posix.basename(file)));
  if (names.some((name) => reader.has(name))) return unchanged;

  return configurations.map(({ type, excluded }) =>
    type === 'release' ? [...new Set([excluded ?? '$(inherited)', names].flat())] : null
  );
}

module.exports = { planExclusions };

if (require.main === module) {
  process.stdout.write(JSON.stringify(planExclusions(JSON.parse(require('node:fs').readFileSync(0, 'utf8')))));
}
