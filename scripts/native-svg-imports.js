'use strict';

// react-native-svg's barrel also loads XML parsing, filters and every native
// view. These elements are the exact default exports in src/elements.ts.
const shapes = new Set([
  'Circle', 'ClipPath', 'Defs', 'Ellipse', 'G', 'Line', 'LinearGradient',
  'Mask', 'Path', 'RadialGradient', 'Rect', 'Stop', 'Svg',
]);

module.exports = function nativeSvgImports({ types: t }) {
  return {
    visitor: {
      ImportDeclaration(path) {
        const { source, specifiers, importKind } = path.node;
        if (source.value !== 'react-native-svg' || importKind === 'type' || !specifiers.length) return;
        const imports = [];
        for (const specifier of specifiers) {
          const name = t.isImportDefaultSpecifier(specifier) ? 'Svg' : specifier.imported?.name;
          if (!shapes.has(name) || specifier.importKind === 'type') return;
          imports.push(t.importDeclaration(
            [t.importDefaultSpecifier(t.cloneNode(specifier.local))],
            t.stringLiteral('react-native-svg/src/elements/' + name)
          ));
        }
        path.replaceWithMultiple(imports);
      },
    },
  };
};
