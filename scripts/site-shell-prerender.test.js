/** @jest-environment jsdom */

const fs = require('fs');
const path = require('path');

const SITE_SHELL_SOURCE = fs.readFileSync(
  path.join(__dirname, '..', 'docs-src', 'static', 'js', 'site-shell.js'),
  'utf8'
);

it('reads no consent, shows no panel and measures nothing in a page prepared ahead of the click', () => {
  const read = jest.spyOn(Storage.prototype, 'getItem');
  document.body.innerHTML = '<footer class="site-footer"></footer>';
  Object.defineProperty(document, 'prerendering', { configurable: true, value: true });
  Object.defineProperty(document, 'readyState', { configurable: true, value: 'complete' });
  window.eval(SITE_SHELL_SOURCE);
  expect(read).not.toHaveBeenCalled();
  expect(document.getElementById('noctalia-analytics-consent')).toBeNull();
  expect(document.head.querySelector('script')).toBeNull();

  delete document.prerendering;
  document.dispatchEvent(new Event('prerenderingchange'));
  expect(read).toHaveBeenCalled();
  expect(document.getElementById('noctalia-analytics-consent')).not.toBeNull();
});
