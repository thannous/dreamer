/** @jest-environment jsdom */

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../../docs-src/experience/dream-drag.js'), 'utf8');
const attach = vm.runInNewContext(source.replace('export function', 'function') + '\nattachDreamDrag;');

function setup(pointerType = 'touch') {
  const stage = document.createElement('div');
  stage.innerHTML = '<button class="oh-gallery-prev"><svg></svg></button><button class="oh-dream-open"></button><button class="oh-gallery-next"><svg></svg></button>';
  const card = stage.querySelector('.oh-dream-open');
  const captured = new Set();
  stage.hasPointerCapture = id => captured.has(id);
  stage.setPointerCapture = id => captured.add(id);
  stage.releasePointerCapture = id => captured.delete(id);
  const move = jest.fn();
  const open = jest.fn();
  card.addEventListener('click', open);
  const cleanup = attach(stage, move);
  const send = (type, x = 0, y = 0, target = card, props = {}) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y });
    Object.assign(event, { pointerId: 1, pointerType, isPrimary: true, ...props });
    return target.dispatchEvent(event);
  };
  return { stage, card, move, open, captured, send, cleanup };
}

test.each([['touch', -100, 1], ['mouse', 100, -1]])('%s swipes once and suppresses only the trailing click', (device, x, direction) => {
  const { send, move, open, captured, stage, card } = setup(device);
  send('pointerdown');
  send('pointermove', x / 2, 2);
  expect(captured.has(1)).toBe(true);
  send('lostpointercapture', 0, 0, card);
  send('pointermove', x, 3, stage);
  expect(move).not.toHaveBeenCalled();
  send('pointerup', x, 3, stage);
  expect(captured.size).toBe(0);
  expect(move.mock.calls).toEqual([[direction]]);
  expect(send('click')).toBe(false);
  expect(open).not.toHaveBeenCalled();
  card.click();
  expect(open).toHaveBeenCalledTimes(1);
});

test('a vertical scroll stays native even when the finger later drifts sideways', () => {
  const { send, move, captured } = setup();
  expect(send('pointerdown')).toBe(true);
  expect(send('pointermove', 3, 40)).toBe(true);
  expect(captured.size).toBe(0);
  expect(send('pointerup', 120, 45)).toBe(true);
  expect(move).not.toHaveBeenCalled();
});

test('arrow icons cannot start swipes and a short tap still opens the dream', () => {
  const { stage, send, move, open } = setup();
  for (const icon of stage.querySelectorAll('svg')) {
    send('pointerdown', 0, 0, icon);
    send('pointermove', 80, 0, icon);
    send('pointerup', 80, 0, icon);
    expect(send('click', 80, 0, icon)).toBe(true);
  }
  send('pointerdown');
  send('pointerup', 3, 2);
  send('click');
  expect(open).toHaveBeenCalledTimes(1);
  expect(move).not.toHaveBeenCalled();
});

test('secondary pointers, cancellation and cleanup never advance the gallery', () => {
  const { stage, send, move, captured, cleanup } = setup();
  send('pointerdown');
  send('pointermove', 80);
  send('pointerup', 100, 0, stage, { pointerId: 2, isPrimary: false });
  expect(captured.has(1)).toBe(true);
  send('pointercancel', 80, 0, stage);
  expect(captured.size).toBe(0);
  send('pointerdown');
  send('pointermove', -90);
  cleanup();
  expect(captured.size).toBe(0);
  send('pointerup', -90);
  send('pointerdown');
  send('pointerup', 90);
  expect(move).not.toHaveBeenCalled();
});
