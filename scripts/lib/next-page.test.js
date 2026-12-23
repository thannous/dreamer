/** @jest-environment jsdom */

const { nextPagePatterns, renderNextPageHead } = require('./next-page');

const prerender = (value) => Object.defineProperty(document, 'prerendering', { configurable: true, value });
const gate = () => /<script>(.*)<\/script>/.exec(renderNextPageHead('fr'))[1];

const pointer = (hover) => { window.matchMedia = () => ({ matches: hover }); };

describe('next page prepared ahead of the click', () => {
  beforeEach(() => pointer(false));
  afterEach(() => {
    delete document.prerendering;
    document.documentElement.className = '';
  });

  it('stays within the reading pages of the current language', () => {
    expect(nextPagePatterns('fr')).toEqual(['/fr/blog/*', '/fr/guides/*', '/fr/symboles/*']);
    expect(nextPagePatterns('de')).toEqual(['/de/blog/*', '/de/guides/*', '/de/traumsymbole/*']);
    // No blog exists in Brazilian Portuguese.
    expect(nextPagePatterns('pt-br')).toEqual(['/pt-br/guides/*', '/pt-br/simbolos/*']);
  });

  it('leaves the current page and fragment links to a normal visit', () => {
    const json = /<script type="speculationrules">(.*)<\/script>/.exec(renderNextPageHead('fr'))[1];
    const [{ where }] = JSON.parse(json).prerender;
    document.body.innerHTML = '<a href="/fr/blog/a">a</a><a href="/fr/blog/a#atlas">b</a><a href="/fr/blog/" aria-current="page">c</a>';
    const skipped = where.and[1].not.selector_matches;
    expect([...document.links].map((link) => link.matches(skipped))).toEqual([false, true, true]);
  });

  it('waits for a press on a touch screen, and for a hover with a mouse', () => {
    const json = /<script type="speculationrules">(.*)<\/script>/.exec(renderNextPageHead('fr'))[1];
    document.body.innerHTML = '<a href="/fr/blog/a">a</a>';
    const eagerness = () => JSON.parse(json).prerender
      .filter(({ where }) => where.and.every((rule) => !rule.selector_matches || document.links[0].matches(rule.selector_matches)))
      .map((rule) => rule.eagerness);
    window.eval(gate());
    expect(eagerness()).toEqual(['conservative']);
    pointer(true);
    window.eval(gate());
    expect(eagerness()).toEqual(['conservative', 'moderate']);
  });

  it('holds the arrival until the page is opened', () => {
    prerender(true);
    window.eval(gate());
    expect(document.documentElement.classList.contains('is-prerendering')).toBe(true);
    document.dispatchEvent(new Event('prerenderingchange'));
    expect(document.documentElement.classList.contains('is-prerendering')).toBe(false);
  });

  it('counts no visit until the page is opened', () => {
    const beacon = jest.fn(() => true);
    const send = jest.spyOn(XMLHttpRequest.prototype, 'send').mockImplementation(() => {});
    Navigator.prototype.sendBeacon = beacon;
    prerender(true);
    window.eval(gate());
    const request = new XMLHttpRequest();
    request.send('load');
    navigator.sendBeacon('/cdn-cgi/rum', 'load');
    expect(send).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    document.dispatchEvent(new Event('prerenderingchange'));
    expect(send.mock.calls).toEqual([['load']]);
    expect(send.mock.instances[0]).toBe(request);
    expect(beacon.mock.calls).toEqual([['/cdn-cgi/rum', 'load']]);
    expect(Navigator.prototype.sendBeacon).toBe(beacon);
    delete Navigator.prototype.sendBeacon;
    send.mockRestore();
  });

  it('changes nothing on a normal visit', () => {
    window.eval(gate());
    prerender(false);
    window.eval(gate());
    expect(document.documentElement.classList.contains('is-prerendering')).toBe(false);
  });
});
