const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../../docs-src/static/auth/callback/index.html'), 'utf8');
const code = html.slice(html.lastIndexOf('<script>') + '<script>'.length, html.lastIndexOf('</script>'));

// The page as a visitor with reduced motion gets it: no timeline, everything shown at once.
function open(search = '') {
  const elements = {};
  const element = () => ({
    style: {}, classList: { add() {}, remove() {} }, events: {},
    addEventListener(name, fn) { this.events[name] = fn; },
    click() { this.events.click({ preventDefault() {} }); },
  });
  const byId = (id) => (elements[id] ??= element());
  const location = { search, href: '' };
  vm.runInNewContext(code, {
    document: { body: element(), documentElement: {}, getElementById: byId, querySelector: byId, querySelectorAll: () => [] },
    window: { location, gsap: {}, matchMedia: () => ({ matches: true }) },
    navigator: { languages: ['fr-FR'] },
    URLSearchParams, setTimeout, setInterval, clearInterval,
  });
  return { byId, location };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('reduced motion still counts down, then opens the app and falls back to the site', () => {
  const { byId, location } = open();
  jest.advanceTimersByTime(4900);
  expect(byId('countdown-number').textContent).toBe(1);
  expect(location.href).toBe('');
  jest.advanceTimersByTime(100);
  expect(location.href).toBe('noctalia://auth/callback/success');
  jest.advanceTimersByTime(1000);
  expect(location.href).toBe('/fr/');
});

test.each(['cta-button', 'skip-btn'])('reduced motion keeps %s working, even without the automatic redirect', (id) => {
  const { byId, location } = open('?noredirect');
  jest.advanceTimersByTime(10000);
  expect(location.href).toBe('');
  byId(id).click();
  expect(location.href).toBe('noctalia://auth/callback/success');
});
