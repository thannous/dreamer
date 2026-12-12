/** @jest-environment jsdom */

const fs = require('node:fs');
const path = require('node:path');
const { setImmediate } = require('node:timers/promises');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../docs-src/experience/dream-preview.js'), 'utf8');
const init = vm.runInNewContext(source.replace('export function', 'function') + '\ninitDreamPreview;', { document });

test('a late decode cannot replace the selected dream, steal focus or reverse the orbit', async () => {
  document.body.innerHTML = `<div class="oh-preview"><svg><g class="oh-stars"></g></svg>
    ${[0, 1, 2].map(i => `<a class="oh-sample" href="#d${i}" ${i ? 'hidden' : ''}><img alt=""></a>
      <article id="d${i}"></article>`).join('')}
    <div class="oh-preview-controls"><div class="oh-preview-dots">
      <span class="is-current"></span><span></span><span></span>
    </div></div></div>`;
  const links = [...document.querySelectorAll('.oh-sample')];
  const images = links.map(link => link.querySelector('img'));
  const open = jest.fn();
  init(open);
  let resolveFirst;
  const delayed = new Promise(resolve => { resolveFirst = resolve; });
  images[0].decode = async () => {};
  images[1].decode = () => delayed;
  images[2].decode = async () => {};
  const next = () => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'ArrowRight', bubbles: true,
  }));
  links[0].focus();
  next();
  next();
  expect(links.filter(link => !link.hidden)).toEqual([links[2]]);
  expect(links[2].contains(images[0])).toBe(true);
  resolveFirst();
  await setImmediate();
  links.forEach((link, index) => expect(link.querySelector('img')).toBe(images[index]));
  expect(document.activeElement).toBe(links[2]);
  links[2].click();
  expect(open).toHaveBeenCalledWith(document.getElementById('d2'), links[2], links[2]);
  next();
  await setImmediate();
  expect(document.activeElement).toBe(links[0]);
  expect(document.querySelector('.oh-stars').style.getPropertyValue('--oh-turn')).toBe('1turn');
});
