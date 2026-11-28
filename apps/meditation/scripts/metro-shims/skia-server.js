'use strict';

// Stand-in for @shopify/react-native-skia in server bundles (see metro.config.js).
// Skia draws in the browser and on device only: ImmersiveScene mounts its Canvas
// after layout, which never happens while a page renders on the server. Rendering a
// Skia element there is a defect, so it fails loudly instead of rendering nothing.
function clientOnly(name) {
  function SkiaServerStub() {
    throw new Error(`Skia <${name}> draws on the client only; it cannot render on the server.`);
  }
  SkiaServerStub.displayName = `SkiaServerStub(${name})`;
  return SkiaServerStub;
}

module.exports = {
  BlurMask: clientOnly('BlurMask'),
  Canvas: clientOnly('Canvas'),
  Circle: clientOnly('Circle'),
  Group: clientOnly('Group'),
  Oval: clientOnly('Oval'),
  RadialGradient: clientOnly('RadialGradient'),
};
