'use strict';

const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const planner = require.resolve('../plugins/dreamerMarkdownEditorExclusions');
const { planExclusions } = require(planner);

const root = path.resolve(__dirname, '..');
const slashes = file => file.replaceAll('\\', '/');
const ios = path.join(root, 'node_modules/react-native-enriched-markdown/ios');
const sources = fs.readdirSync(ios, { recursive: true })
  .filter(name => /\.mm?$/.test(name))
  .map(name => slashes(path.join(ios, name)));

// Apply the plan twice, as repeated pod installs do.
function configure({ files = sources, target = 'ReactNativeEnrichedMarkdown', excluded = null } = {}) {
  const configurations = [{ type: 'debug', excluded: null }, { type: 'release', excluded }];
  for (let run = 0; run < 2; run++) {
    planExclusions({ target, files, configurations }).forEach((names, index) => {
      if (names) configurations[index].excluded = names;
    });
  }
  return { debug: configurations[0].excluded, release: configurations[1].excluded };
}

describe('Dreamer iOS Markdown editor', () => {
  const editor = sources.filter(file => file.startsWith(`${slashes(ios)}/input/`))
    .map(file => path.posix.basename(file)).sort();

  it('excludes exactly the installed editor implementations once, only in Release', () => {
    expect(editor).toContain('EnrichedMarkdownTextInput.mm');
    expect(editor).toContain('EnrichedMarkdownTextInputShadowNode.mm');
    expect(configure()).toEqual({ debug: null, release: ['$(inherited)', ...editor] });
  });

  it('retains explicit file exclusions, written as a string or a list', () => {
    expect(configure({ excluded: 'Old.mm' }).release).toEqual(['Old.mm', ...editor]);
    expect(configure({ excluded: ['$(inherited)', 'Old.mm'] }).release).toEqual(['$(inherited)', 'Old.mm', ...editor]);
  });

  it('leaves other pods, unknown editor layouts and shared reader filenames alone', () => {
    const unchanged = { debug: null, release: null };
    expect(configure({ target: 'ReactCodegen' })).toEqual(unchanged);
    expect(configure({ files: sources.filter(file => !file.endsWith('/EnrichedMarkdownTextInput.mm')) }))
      .toEqual(unchanged);
    expect(configure({ files: [...sources, '/other/EnrichedMarkdownTextInput.mm'] })).toEqual(unchanged);
  });

  // The exchange trimDreamerMarkdownEditor.rb has with Node during pod install.
  it('answers one entry per configuration on stdout, and fails on input it cannot read', () => {
    const run = input => spawnSync(process.execPath, [planner], { input, encoding: 'utf8' });
    const answer = run(JSON.stringify({
      target: 'ReactNativeEnrichedMarkdown', files: sources,
      configurations: [{ type: 'debug', excluded: null }, { type: 'release', excluded: null }],
    }));
    expect(answer.status).toBe(0);
    expect(JSON.parse(answer.stdout)).toEqual([null, ['$(inherited)', ...editor]]);

    const refusal = run('{');
    expect(refusal.status).not.toBe(0);
    expect(refusal.stdout).toBe('');
    expect(refusal.stderr).toContain('SyntaxError');
  });
});
