/** @jest-environment jsdom */

const fs = require('fs');
const path = require('path');

const served = path.join(__dirname, '..', 'docs-src', 'static', 'js', 'symbol-relief');
const [engine] = fs.readdirSync(served).filter((name) => name !== 'maps');
const ENGINE_SOURCE = fs.readFileSync(path.join(served, engine, 'symbol-relief.js'), 'utf8');

function openPage({ prerendering = false, network = {} } = {}) {
  document.head.innerHTML = '';
  document.body.innerHTML = '<div class="symbol-hero"><picture class="symbol-hero-media"><img src="/hero-1.webp" alt=""></picture></div>';
  const config = document.createElement('script');
  config.type = 'application/json';
  config.id = 'symbol-relief-config';
  config.textContent = JSON.stringify({ views: { landscape: { match: 'hero-', depth: '/depth.avif', back: '/back.avif' } }, scenes: [] });
  document.body.append(config);
  const image = document.querySelector('img');
  for (const [name, value] of [['complete', true], ['naturalWidth', 1600], ['naturalHeight', 900]]) Object.defineProperty(image, name, { configurable: true, value });
  Object.defineProperty(document, 'readyState', { configurable: true, value: 'complete' });
  Object.defineProperty(document, 'prerendering', { configurable: true, value: prerendering });
  Object.defineProperty(navigator, 'connection', { configurable: true, value: network });
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  window.fetch = jest.fn(() => new Promise(() => {}));
  jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  window.eval(ENGINE_SOURCE);
}
// Le montage demande d'abord un contexte graphique : sans cette demande, rien n'a commencé.
const contexts = () => HTMLCanvasElement.prototype.getContext;
const started = () => window.SymbolRelief.page !== null;

afterEach(() => { delete document.prerendering; jest.restoreAllMocks(); });

it('downloads and draws nothing on a page prepared ahead of the click, then reads the network when it opens', () => {
  const network = { effectiveType: '2g' };
  openPage({ prerendering: true, network });
  expect(started()).toBe(false);
  expect(contexts()).not.toHaveBeenCalled();

  network.effectiveType = '4g';
  delete document.prerendering;
  document.dispatchEvent(new Event('prerenderingchange'));
  expect(started()).toBe(true);
  expect(contexts()).toHaveBeenCalledTimes(1);
});

it.each([
  [{ saveData: true, effectiveType: '4g' }, false],
  [{ effectiveType: 'slow-2g' }, false],
  [{ effectiveType: '2g' }, false],
  [{ effectiveType: '3g' }, true],
  [{ effectiveType: '4g' }, true],
])('follows the network and the data saver: %j', (network, expected) => {
  openPage({ network });
  expect(started()).toBe(expected);
  expect(contexts()).toHaveBeenCalledTimes(expected ? 1 : 0);
});
