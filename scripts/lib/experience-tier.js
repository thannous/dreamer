/**
 * Experience tier detection for the landing pages.
 *
 * `computeTier` is serialized verbatim into an inline <script> in the <head>
 * (see renderTierInlineScript), so it must stay a self-contained plain
 * function: no closure references, no require, no modern syntax that would
 * break on the old browsers that legitimately land on the "static" tier.
 *
 * Tiers:
 * - "static": reduced motion, save-data, or very weak hardware. No JS
 *   experience layer at all, CSS fallbacks only.
 * - "light": mobile / older laptops. Smaller film and shared motion.
 * - "full": recent desktops. Larger film on wide screens.
 */
/* eslint-disable no-var -- serialized verbatim into an inline <script> that
   must run on the oldest browsers we still serve (static tier). */
function computeTier(env) {
  // Missing hardwareConcurrency is treated as weak hardware (conservative).
  var cores = typeof env.cores === 'number' && isFinite(env.cores) ? env.cores : 2;
  // deviceMemory is Chrome-only: when unknown it must not disqualify
  // Firefox/Safari desktops from the full tier.
  var ramKnown = typeof env.ram === 'number' && isFinite(env.ram);
  var ram = ramKnown ? env.ram : 4;
  var coarse = Boolean(env.coarse);
  var reducedMotion = Boolean(env.reducedMotion);
  var saveData = Boolean(env.saveData);

  if (reducedMotion || saveData || cores <= 2 || (coarse && ramKnown && ram <= 2)) {
    return 'static';
  }

  if (!coarse && cores >= 8 && (!ramKnown || ram >= 8)) {
    return 'full';
  }

  return 'light';
}

/**
 * Returns the inline <script> injected in the <head> of landing pages.
 * Runs synchronously before first paint so CSS can react to
 * `html[data-exp-tier]` without a flash of animated content.
 */
function renderTierInlineScript() {
  return [
    '    <script>',
    '      (function () {',
    `        var computeTier = ${computeTier.toString()};`,
    '        var env = {',
    '          cores: navigator.hardwareConcurrency,',
    '          ram: navigator.deviceMemory,',
    "          coarse: window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false,",
    "          reducedMotion: window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false,",
    '          saveData: Boolean(navigator.connection && navigator.connection.saveData),',
    '        };',
    '        var tier = computeTier(env);',
    "        document.documentElement.dataset.expTier = tier;",
    '        window.__EXP_TIER__ = tier;',
    // Both the head and the deferred module must make the same autoplay
    // decision. An anchor is a request to read a specific section directly.
    "        var slowConnection = Boolean(navigator.connection && /^(slow-2g|2g|3g)$/.test(navigator.connection.effectiveType || ''));",
    '        window.__expManualIntro = slowConnection || Boolean(location.hash);',
    // The film plays once per session (experience.js writes this key when it
    // starts). Later visits keep the ink veil until the hero loop plays, but
    // neither warm the film nor reset the scroll position.
    '        var introSeen = false;',
    "        try { introSeen = window.sessionStorage.getItem('noctalia:intro-seen') === '1'; } catch (e) {}",
    "        if (tier !== 'static' && !window.__expManualIntro) {",
    "          var gate = introSeen ? 'exp-loop-pending' : 'exp-intro-pending';",
    '          document.documentElement.classList.add(gate);',
    '          window.__expIntroGateTimer = window.setTimeout(function () {',
    '            document.documentElement.classList.remove(gate);',
    '            window.__expManualIntro = true;',
    '            if (window.__expIntroVideo) {',
    "              window.__expIntroVideo.removeAttribute('src');",
    '              window.__expIntroVideo.replaceChildren();',
    '              window.__expIntroVideo.load();',
    '              window.__expIntroVideo = null;',
    '            }',
    '          }, 3000);',
    '        }',
    "        if (tier !== 'static' && !window.__expManualIntro && !introSeen) {",
    "          if ('scrollRestoration' in history) history.scrollRestoration = 'manual';",
    // Warm the actual media element before CSS/module downloads finish. The
    // experience layer adopts it, so range requests and decoded data are reused.
    // Portrait screens get the portrait cut: same framing as the landscape
    // master under object-fit: cover, more pixels on phones, ~40% fewer bytes.
    // experience.js picks the same variant with the same media query.
    // Keep literal URLs complete. Crawlers can discover a quoted path before JS concatenates it.
    "          var introSources = window.matchMedia && window.matchMedia('(orientation: portrait)').matches",
    "            ? { webm: '/video/intro/noctalia-intro-540x960.webm', mp4: '/video/intro/noctalia-intro-540x960.mp4' }",
    "            : { webm: '/video/intro/noctalia-intro-1280.webm', mp4: '/video/intro/noctalia-intro-1280.mp4' };",
    "          var intro = document.createElement('video');",
    '          intro.muted = true; intro.defaultMuted = true; intro.playsInline = true;',
    "          intro.preload = 'auto';",
    "          ['webm', 'mp4'].forEach(function (extension) {",
    "            var source = document.createElement('source');",
    "            source.src = introSources[extension];",
    "            source.type = extension === 'webm' ? 'video/webm; codecs=\"vp9\"' : 'video/mp4';",
    '            intro.appendChild(source);',
    '          });',
    '          window.__expIntroVideo = intro;',
    '        }',
    '      })();',
    '    </script>',
  ].join('\n');
}

module.exports = {
  computeTier,
  renderTierInlineScript,
};
