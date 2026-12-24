'use strict';

const { transformSync } = require('@babel/core');
const path = require('node:path');

function compile(source, platform = 'ios', isDev = false) {
  return transformSync(source, {
    filename: path.resolve(__dirname, '../shared/ui/IoniconGlyph.tsx'),
    envName: 'production',
    caller: { name: 'metro', platform, isDev },
  }).code;
}

describe('native SVG imports', () => {
  const shape = "import Svg, { Path as LinePath } from 'react-native-svg'; export default [Svg, LinePath];";

  it.each(['ios', 'android'])('resolves only the selected elements on %s', platform => {
    const output = compile(shape, platform);
    expect(output).toContain('react-native-svg/src/elements/Svg');
    expect(output).toContain('react-native-svg/src/elements/Path');
    expect(output).not.toMatch(/['"]react-native-svg['"]/);
  });

  it('leaves other symbols, namespace imports, web and development alone', () => {
    expect(compile("import { SvgXml } from 'react-native-svg'; export default SvgXml;")).toMatch(/['"]react-native-svg['"]/);
    expect(compile("import * as Svg from 'react-native-svg'; export default Svg;")).toMatch(/['"]react-native-svg['"]/);
    expect(compile(shape, 'web')).not.toContain('src/elements');
    expect(compile(shape, 'ios', true)).not.toContain('src/elements');
  });
});
