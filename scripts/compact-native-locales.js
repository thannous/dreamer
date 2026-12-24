'use strict';

const { deflateRawSync } = require('node:zlib');

// Keep English synchronous. Deferred locales share its keys (see i18nKeyParity)
// and only need their values in Hermes, in the same locale-independent order.
module.exports = function compactNativeLocales({ types: t }) {
  return {
    visitor: {
      VariableDeclarator(path) {
        const { id, init } = path.node;
        if (!t.isIdentifier(id, { name: 'translations' }) || !t.isObjectExpression(init)) return;
        const entries = new Map();
        for (const prop of init.properties) {
          if (!t.isObjectProperty(prop) || prop.computed ||
              !t.isStringLiteral(prop.key) || !t.isStringLiteral(prop.value)) {
            throw path.buildCodeFrameError('Native translations must use literal keys and values.');
          }
          entries.set(prop.key.value, prop.value.value);
        }
        const values = [...entries.keys()].sort().map(key => entries.get(key));
        const data = Buffer.from(JSON.stringify(values));
        const encoded = deflateRawSync(data, { level: 9 }).toString('base64');
        const loader = t.callExpression(t.identifier('require'), [t.stringLiteral('../unpackLocale')]);
        path.get('init').replaceWith(t.callExpression(
          t.memberExpression(loader, t.identifier('unpackLocale')),
          [t.stringLiteral(encoded), t.numericLiteral(data.length)]
        ));
      },
    },
  };
};
