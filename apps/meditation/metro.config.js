const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');
const { withUniwindConfig } = require('uniwind/metro');

const config = getDefaultConfig(__dirname);

// The web dev server evaluates its server bundles again on every page request,
// while Node loads `react` once for all of them (Expo's development SSR externals).
// Importing Skia creates its React reconciler, which chains React's shared
// transition hook to the previous one: each request kept the previous bundle
// alive (~200 MB) until Metro ran out of heap. Skia only draws on the client, so
// server bundles get a stand-in and the real package stays in client bundles.
const SKIA_SERVER_SHIM = path.join(__dirname, 'scripts/metro-shims/skia-server.js');
const SERVER_ENVIRONMENTS = new Set(['node', 'react-server']);
const upstreamResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@shopify/react-native-skia'
    && SERVER_ENVIRONMENTS.has(context.customResolverOptions?.environment)) {
    return { type: 'sourceFile', filePath: SKIA_SERVER_SHIM };
  }
  return (upstreamResolveRequest ?? context.resolveRequest)(context, moduleName, platform);
};

// withUniwindConfig must stay the outermost wrapper.
module.exports = withUniwindConfig(config, {
  cssEntryFile: './global.css',
  dtsFile: './uniwind-types.d.ts',
});
