'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const ios = path.join(root, 'node_modules/react-native-enriched-markdown/ios');
const sources = fs.readdirSync(ios, { recursive: true })
  .filter(name => /\.mm?$/.test(name))
  .map(name => path.join(ios, name).replaceAll('\\', '/'));

// Exercise the real post_install hook without generating a Pods project.
function configure({ files = sources, target = 'ReactNativeEnrichedMarkdown', settings = {} } = {}) {
  const script = `
    input = JSON.parse(STDIN.read)
    ref = Struct.new(:real_path)
    phase = Struct.new(:files_references).new(input['files'].map { |file| ref.new(file) })
    config = Struct.new(:type, :build_settings)
    debug = config.new(:debug, {})
    release = config.new(:release, input['settings'])
    target = Struct.new(:name, :source_build_phase, :build_configurations)
                   .new(input['target'], phase, [debug, release])
    installer = Struct.new(:pods_project).new(Struct.new(:targets).new([target]))
    2.times { DreamerMarkdownEditor.configure(installer) }
    puts JSON.generate(debug: debug.build_settings, release: release.build_settings)
  `;
  return JSON.parse(execFileSync('ruby', ['-rjson', '-r./plugins/trimDreamerMarkdownEditor', '-e', script], {
    cwd: root, input: JSON.stringify({ files, target, settings }), encoding: 'utf8',
  }));
}

describe('Dreamer iOS Markdown editor', () => {
  it('excludes exactly the installed editor implementations once, only in Release', () => {
    const editor = sources.filter(file => file.startsWith(`${ios.replaceAll('\\', '/')}/input/`))
      .map(file => path.basename(file)).sort();
    expect(editor).toContain('EnrichedMarkdownTextInput.mm');
    expect(editor).toContain('EnrichedMarkdownTextInputShadowNode.mm');
    expect(configure()).toEqual({
      debug: {},
      release: { EXCLUDED_SOURCE_FILE_NAMES: ['$(inherited)', ...editor] },
    });
  });

  it('retains explicit file exclusions and unrelated settings', () => {
    const settings = { EXCLUDED_SOURCE_FILE_NAMES: 'Old.mm', OTHER_CFLAGS: '-Oz' };
    const { release } = configure({ settings });
    expect(release.EXCLUDED_SOURCE_FILE_NAMES[0]).toBe('Old.mm');
    expect(release.EXCLUDED_SOURCE_FILE_NAMES).toContain('EnrichedMarkdownTextInput.mm');
    expect(release.OTHER_CFLAGS).toBe('-Oz');
  });

  it('leaves other pods, unknown editor layouts and shared reader filenames alone', () => {
    const unchanged = { debug: {}, release: {} };
    expect(configure({ target: 'ReactCodegen' })).toEqual(unchanged);
    expect(configure({ files: sources.filter(file => !file.endsWith('/EnrichedMarkdownTextInput.mm')) }))
      .toEqual(unchanged);
    expect(configure({ files: [...sources, '/other/EnrichedMarkdownTextInput.mm'] })).toEqual(unchanged);
  });
});
