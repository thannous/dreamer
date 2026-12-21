const { computeTier, renderTierInlineScript } = require('./experience-tier');

describe('computeTier', () => {
  const base = { cores: 8, ram: 8, coarse: false, reducedMotion: false, saveData: false };

  it('returns "full" for a recent desktop', () => {
    expect(computeTier(base)).toBe('full');
  });

  it('returns "static" when reduced motion is requested, whatever the hardware', () => {
    expect(computeTier({ ...base, cores: 16, ram: 32, reducedMotion: true })).toBe('static');
  });

  it('returns "static" when save-data is enabled', () => {
    expect(computeTier({ ...base, saveData: true })).toBe('static');
  });

  it('returns "static" for very weak CPUs', () => {
    expect(computeTier({ ...base, cores: 2 })).toBe('static');
    expect(computeTier({ ...base, cores: 1 })).toBe('static');
  });

  it('returns "static" for low-RAM mobile devices', () => {
    expect(computeTier({ ...base, coarse: true, ram: 2 })).toBe('static');
  });

  it('returns "light" for touch devices with decent hardware', () => {
    expect(computeTier({ ...base, coarse: true })).toBe('light');
  });

  it('returns "light" for desktops below the full thresholds', () => {
    expect(computeTier({ ...base, cores: 4, ram: 8 })).toBe('light');
    expect(computeTier({ ...base, cores: 8, ram: 4 })).toBe('light');
  });

  it('falls back to safe defaults when hardware hints are missing', () => {
    expect(computeTier({})).toBe('static');
    expect(computeTier({ cores: undefined, ram: undefined, coarse: true })).toBe('static');
  });

  it('does not penalize browsers without deviceMemory (Firefox, Safari)', () => {
    expect(computeTier({ cores: 8, ram: undefined, coarse: false })).toBe('full');
    expect(computeTier({ cores: 4, ram: undefined, coarse: true })).toBe('light');
  });
});

describe('landing page bootstrap', () => {
  const vm = require('node:vm');
  function boot({ reduced = false, saveData = false, effectiveType = '4g', introSeen = false, portrait = false, hash = '' } = {}) {
    let release;
    const video = { children: [], appendChild(source) { this.children.push(source); }, replaceChildren: jest.fn(), removeAttribute: jest.fn(), load: jest.fn() };
    const document = { documentElement: { dataset: {}, classList: { add: jest.fn(), remove: jest.fn() } }, createElement: jest.fn(tag => tag === 'video' ? video : {}) };
    const window = { matchMedia: query => ({ matches: query.includes('reduced-motion') ? reduced : query.includes('portrait') ? portrait : true }), setTimeout: fn => { release = fn; }, sessionStorage: { getItem: key => (introSeen && key === 'noctalia:intro-seen' ? '1' : null) } };
    const context = { document, window, navigator: { hardwareConcurrency: 8, deviceMemory: 8, connection: { saveData, effectiveType } }, location: { hash }, history: {} };
    const [, script] = renderTierInlineScript().match(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/i);
    vm.runInNewContext(script, context);
    return { window, document, video, release: () => release?.() };
  }
  it.each([[{}, 'light'], [{ reduced: true }, 'static']])('sets the initial tier for both CSS and JavaScript', (options, expected) => {
    const { document, window } = boot(options);
    expect(document.documentElement.dataset.expTier).toBe(expected);
    expect(window.__EXP_TIER__).toBe(expected);
  });

  it('only exposes complete, existing intro files to crawlers', () => {
    const urls = renderTierInlineScript().match(/\/video\/intro\/[^'"\s]+/g);
    expect(urls).toHaveLength(4);
    for (const url of urls) {
      expect(url).toMatch(/^\/video\/intro\/noctalia-intro-(1280|540x960)\.(webm|mp4)$/);
      expect(require('node:fs').existsSync(require('node:path').join(__dirname, '../../docs-src/static', url))).toBe(true);
    }
    expect(new Set(urls).size).toBe(4);
  });

  it('warms a muted inline video and releases unused media if enhancement never loads', () => {
    const s = boot();
    expect(s.window.__expIntroVideo).toBe(s.video);
    expect(s.document.documentElement.classList.add).toHaveBeenCalledWith('exp-intro-pending');
    expect(s.video).toMatchObject({ muted: true, playsInline: true, preload: 'auto' });
    expect(s.video.children.map(source => source.src)).toEqual(['/video/intro/noctalia-intro-1280.webm', '/video/intro/noctalia-intro-1280.mp4']);
    s.release(); expect(s.video.replaceChildren).toHaveBeenCalled(); expect(s.video.removeAttribute).toHaveBeenCalledWith('src'); expect(s.video.load).toHaveBeenCalled();
    expect(s.window.__expManualIntro).toBe(true);
    expect(s.document.documentElement.classList.remove).toHaveBeenCalledWith('exp-intro-pending');
  });
  it('warms the portrait cut on portrait screens', () => {
    expect(boot({ portrait: true }).video.children.map(source => source.src)).toEqual(['/video/intro/noctalia-intro-540x960.webm', '/video/intro/noctalia-intro-540x960.mp4']);
  });
  it.each([{ reduced: true }, { saveData: true }, { effectiveType: '2g' }, { effectiveType: 'slow-2g' }])('does not download a film when motion or network preferences prevent autoplay: %j', options => {
    expect(boot(options).document.createElement).not.toHaveBeenCalled();
  });
  it.each([{ effectiveType: '3g' }, { hash: '#pricing' }])('opens the page directly and leaves playback to the user: %j', options => {
    const s = boot(options);
    expect(s.window.__expManualIntro).toBe(true);
    expect(s.document.createElement).not.toHaveBeenCalled();
    expect(s.document.documentElement.classList.add).not.toHaveBeenCalled();
  });
  it('does not download the film again once it played this session', () => {
    const s = boot({ introSeen: true });
    expect(s.document.createElement).not.toHaveBeenCalled();
    expect(s.window.__expIntroVideo).toBeUndefined();
    expect(s.document.documentElement.classList.add.mock.calls).toEqual([['exp-loop-pending']]);
  });
  it('does not unload a film already adopted by the experience layer', () => {
    const s = boot(); s.window.__expIntroVideo = null; s.release();
    expect(s.video.load).not.toHaveBeenCalled();
  });
});
