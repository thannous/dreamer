/* @jest-environment jsdom */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, expect, it, jest } from '@jest/globals';

import { PortraitPainting, SymbolArtwork, SymbolBackdrop } from '../ui/SymbolArtwork.web';

jest.mock('expo-image', () => ({ Image: () => null }));

const original = Object.getOwnPropertyDescriptor(globalThis, 'IntersectionObserver');
afterEach(() => {
  cleanup();
  if (original) Object.defineProperty(globalThis, 'IntersectionObserver', original);
  else Reflect.deleteProperty(globalThis, 'IntersectionObserver');
});

it('waits for a nearby cell, keeps decorative artwork out of the hit target and resets on recycle', () => {
  let intersect: (target: Element, isIntersecting: boolean) => void;
  const unobserve = jest.fn();
  class Observer {
    constructor(notify: (entries: { target: Element; isIntersecting: boolean }[]) => void) {
      intersect = (target, isIntersecting) => notify([{ target, isIntersecting }]);
    }
    observe() {}
    unobserve = unobserve;
  }
  Object.defineProperty(globalThis, 'IntersectionObserver', { value: Observer, configurable: true });
  const { container, rerender, unmount } = render(<SymbolArtwork symbolId="water" size="thumb" />);
  const cell = container.firstElementChild!;
  act(() => intersect(cell, false));
  expect(container.querySelector('img')).toBeNull();
  act(() => intersect(cell, true));
  expect(unobserve).toHaveBeenCalledWith(cell);
  expect(container.querySelector('source')?.srcset).toContain('.avif 480w');
  const image = container.querySelector('img')!;
  expect(image.sizes).toBe('56px');
  expect(image.alt).toBe('');
  expect(image.style.pointerEvents).toBe('none');
  expect(image.srcset).toContain('.webp 480w');
  fireEvent.error(image);
  expect(container.querySelector('img')?.src).toContain('/img/seo/');
  rerender(<SymbolArtwork symbolId="snake" size="poster" />);
  const next = container.firstElementChild!;
  act(() => intersect(cell, true));
  expect(container.querySelector('img')).toBeNull();
  act(() => intersect(next, true));
  expect(container.querySelector('img')?.srcset).toContain('/snake/portrait-');
  rerender(<SymbolArtwork symbolId="water" size="thumb" />);
  const last = container.firstElementChild!;
  unmount();
  expect(unobserve).toHaveBeenCalledWith(last);
});

it('still shows a painting without observer support', () => {
  Object.defineProperty(globalThis, 'IntersectionObserver', { value: undefined, configurable: true });
  const { container } = render(<SymbolArtwork symbolId="water" size="poster" />);
  expect(container.querySelector('img')?.srcset).toContain('/water/portrait-');
  const backdrop = render(<SymbolBackdrop symbolId="water" source={undefined} />);
  expect(backdrop.container.querySelector('source')?.srcset).toEqual(container.querySelector('source')?.srcset.split(' ')[0]);
  expect(backdrop.container.querySelector('img')?.src).toEqual(container.querySelector('img')?.src);
  expect(backdrop.container.querySelector('img')?.style.filter).toBe('blur(40px)');
});

it('matches the painting width, waits for load and keeps the original fallback on errors', () => {
  const onLoad = jest.fn();
  const { container } = render(
    <PortraitPainting symbolId="water" width={412.6} transition={200} onLoad={onLoad}>
      <span>fallback</span>
    </PortraitPainting>
  );
  expect(container.querySelector('source')?.srcset).toContain('.avif 800w');
  const image = container.querySelector('img')!;
  expect(image.sizes).toBe('413px');
  expect(image.srcset).toContain('.webp 800w');
  expect(onLoad).not.toHaveBeenCalled();
  fireEvent.load(image);
  expect(onLoad).toHaveBeenCalledTimes(1);
  expect(image.style.opacity).toBe('1');
  fireEvent.error(image);
  expect(container.textContent).toBe('fallback');
});
