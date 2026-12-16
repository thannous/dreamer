'use dom';

import type { DOMProps } from 'expo/dom';
import React, { useEffect, useRef } from 'react';
import { createCoast } from './renderer';
import type { FilmId } from './copy';

type Props = {
  film: FilmId;
  offsetMs: number;
  playing: boolean;
  onReady: () => Promise<void>;
  onFailure: () => Promise<void>;
  dom?: DOMProps;
};

// Only playback changes cross the bridge. The scene and its frame clock stay
// in the local canvas, independent of scrolling and the native React tree.
export default function DreamScene({ film, offsetMs, playing, onReady, onFailure }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof createCoast> | null>(null);
  const events = useRef({ onReady, onFailure });
  useEffect(() => { events.current = { onReady, onFailure }; }, [onReady, onFailure]);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const failed = () => { void events.current.onFailure(); };
    try {
      const coast = createCoast(element, film);
      scene.current = coast;
      element.addEventListener('webglcontextlost', failed);
      coast.resize();
      coast.draw(0);
      void events.current.onReady();
      return () => {
        element.removeEventListener('webglcontextlost', failed);
        scene.current = null;
        coast.dispose();
      };
    } catch {
      failed();
    }
  }, [film]);

  useEffect(() => {
    const coast = scene.current;
    const element = canvas.current;
    if (!coast || !element) return;
    const start = performance.now() - offsetMs;
    let request = 0;
    let previous = -Infinity;
    function frame(now: number) {
      // Cap the GPU load at cinematic cadence even on a 120 Hz screen.
      if (now - previous >= 1000 / 30 - 1) {
        previous = now;
        coast?.draw(Math.min(now - start, 24000));
      }
      if (now - start < 24000) request = requestAnimationFrame(frame);
    }
    const resize = () => {
      coast.resize();
      coast.draw(playing ? Math.min(performance.now() - start, 24000) : offsetMs);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    coast.draw(offsetMs);
    if (playing) request = requestAnimationFrame(frame);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(request);
    };
  }, [film, offsetMs, playing]);

  return <canvas aria-hidden ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block', background: '#060817' }} />;
}
