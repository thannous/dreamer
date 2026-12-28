import { Image, type ImageProps } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';

import { getSymbolIllustration } from '../illustrations';
import type { PortraitPaintingProps } from './LivingPainting';
import gallery from '@/data/app/symbol-portraits.json';

type Props = { symbolId: string; size: 'thumb' | 'poster'; position?: string };
const frame: React.CSSProperties = {
  position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', objectFit: 'cover',
};
const portraitPath = (id: string) => `https://noctalia.app${gallery.base}/${id}/`;
const candidates = (id: string, files: Record<string, string>) =>
  Object.entries(files).map(([width, file]) => `${portraitPath(id)}${file} ${width}w`).join(', ');

// The stage has already positioned and scaled the full portrait. Keep the sky
// behind it until this exact width is ready, then let its textures fade in.
export function PortraitPainting({ symbolId, width, placeholder, transition, onLoad, children }: PortraitPaintingProps) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const portrait = gallery.symbols[symbolId as keyof typeof gallery.symbols];
  if (!portrait || failed) return children;
  const sizes = Math.ceil(width) + 'px';
  return (
    <>
      {placeholder && <Image source={placeholder} contentFit="cover" style={{ position: 'absolute', inset: 0 }} />}
      <picture style={frame}>
        <source type="image/avif" srcSet={candidates(symbolId, portrait.avif)} sizes={sizes} />
        <img alt="" sizes={sizes} srcSet={candidates(symbolId, portrait.webp)}
          src={portraitPath(symbolId) + Object.values(portrait.webp)[0]}
          style={{ ...frame, objectFit: 'fill', opacity: loaded ? 1 : 0, transition: `opacity ${transition ?? 0}ms` }}
          onLoad={() => { setLoaded(true); onLoad(); }} onError={() => setFailed(true)} />
      </picture>
    </>
  );
}

export function SymbolBackdrop({ symbolId, source }: { symbolId: string; source: ImageProps['source'] }) {
  const portrait = gallery.symbols[symbolId as keyof typeof gallery.symbols];
  if (!portrait) {
    return <Image source={source} contentFit="cover" blurRadius={40}
      style={{ position: 'absolute', inset: 0, opacity: 0.75, transform: [{ scale: 1.2 }] }} />;
  }
  // The blurred backdrop can reuse the small portrait already in the gallery.
  const base = portraitPath(symbolId);
  return (
    <picture style={frame}>
      <source type="image/avif" srcSet={base + Object.values(portrait.avif)[0]} />
      <img alt="" style={{ ...frame, filter: 'blur(40px)', opacity: 0.75, transform: 'scale(1.2)' }}
        src={base + Object.values(portrait.webp)[0]} />
    </picture>
  );
}

const waiting = new WeakMap<Element, () => void>();
let observer: IntersectionObserver | undefined;

// Native browser lazy loading can fetch several screens of 480px paintings
// for 56px rows. Share one observer and start within two rows of the screen.
function watch(element: Element, reveal: () => void) {
  if (typeof IntersectionObserver === 'undefined') {
    reveal();
    return;
  }
  observer ??= new IntersectionObserver(entries => {
    for (const entry of entries) if (entry.isIntersecting) waiting.get(entry.target)?.();
  }, { rootMargin: '200px' });
  waiting.set(element, reveal);
  observer.observe(element);
  return () => {
    observer?.unobserve(element);
    waiting.delete(element);
  };
}

export function useArtworkVisibility<T>() {
  const anchor = useRef<T>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (visible) return;
    if (anchor.current instanceof Element) return watch(anchor.current, () => setVisible(true));
    setVisible(true);
  }, [visible]);
  return { anchor, visible };
}

function Portrait({ symbolId, size, position }: Props) {
  const { anchor, visible } = useArtworkVisibility<HTMLSpanElement>();
  const [failed, setFailed] = useState(false);
  if (!visible) return <span aria-hidden ref={anchor} style={frame} />;

  const portrait = gallery.symbols[symbolId as keyof typeof gallery.symbols];
  if (failed || !portrait) {
    const src = getSymbolIllustration(symbolId, size)?.uri;
    return src ? <img alt="" style={frame} src={src} /> : null;
  }
  const base = portraitPath(symbolId);
  const sizes = size === 'thumb' ? '56px' : 'auto, 100vw';
  return (
    <picture style={frame}>
      <source type="image/avif" srcSet={candidates(symbolId, portrait.avif)} sizes={sizes} />
      <img alt="" style={{ ...frame, objectPosition: position ?? portrait.position }} loading="lazy"
        sizes={sizes} srcSet={candidates(symbolId, portrait.webp)} src={base + Object.values(portrait.webp)[0]}
        onError={() => setFailed(true)} />
    </picture>
  );
}

export function SymbolArtwork(props: Props) {
  // A recycled cell starts with a new viewport check and a fresh fallback.
  return <Portrait key={props.symbolId} {...props} />;
}
