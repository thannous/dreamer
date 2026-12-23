/** @jest-environment jsdom */

const { renderHeroFirstHead } = require('./hero-first');

const thumbnail = () => getComputedStyle(document.getElementById('thumbnail')).display;
function openPage() {
  document.head.innerHTML = /<style>.*<\/style>/.exec(renderHeroFirstHead())[0];
  document.body.innerHTML = '<header><img id="menu" loading="lazy"></header>' +
    '<main><img id="hero" fetchpriority="high"><img id="other"><img id="thumbnail" loading="lazy"></main>';
  window.eval(/<script>(.*)<\/script>/.exec(renderHeroFirstHead())[1]);
}

describe('hero image before the thumbnails', () => {
  beforeEach(openPage);

  it('keeps the thumbnails back until the hero arrives, and leaves the menu alone', () => {
    expect(thumbnail()).toBe('none');
    expect(getComputedStyle(document.getElementById('menu')).display).not.toBe('none');
    document.getElementById('other').dispatchEvent(new Event('load'));
    expect(thumbnail()).toBe('none');
    document.getElementById('hero').dispatchEvent(new Event('load'));
    expect(thumbnail()).not.toBe('none');
  });

  it('shows them when the hero fails', () => {
    document.getElementById('hero').dispatchEvent(new Event('error'));
    expect(thumbnail()).not.toBe('none');
  });

  it('shows them when a carousel scrolls, not only the page', () => {
    document.querySelector('main').dispatchEvent(new Event('scroll'));
    expect(thumbnail()).not.toBe('none');
  });

  it.each(['scroll', 'pointerdown', 'keydown', 'load'])('shows them on the first %s of the window', (type) => {
    window.dispatchEvent(new Event(type));
    expect(thumbnail()).not.toBe('none');
  });
});
