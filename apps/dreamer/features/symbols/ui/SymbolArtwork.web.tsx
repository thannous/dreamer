import { Image, type ImageProps } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';

import { getSymbolIllustration } from '../illustrations';
import gallery from '@/data/app/symbol-portraits.json';

type Props = { symbolId: string; size: 'thumb' | 'poster' };
const frame: React.CSSProperties = {
  position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', objectFit: 'cover',
};
const portraitPath = (id: string) => `https://noctalia.app${gallery.base}/${id}/`;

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

function Portrait({ symbolId, size }: Props) {
  const anchor = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!visible && anchor.current) return watch(anchor.current, () => setVisible(true));
  }, [visible]);
  if (!visible) return <span aria-hidden ref={anchor} style={frame} />;

  const portrait = gallery.symbols[symbolId as keyof typeof gallery.symbols];
  if (failed || !portrait) {
    const src = getSymbolIllustration(symbolId, size)?.uri;
    return src ? <img alt="" style={frame} src={src} /> : null;
  }
  const base = portraitPath(symbolId);
  const candidates = (files: Record<string, string>) =>
    Object.entries(files).map(([width, file]) => `${base}${file} ${width}w`).join(', ');
  const sizes = size === 'thumb' ? '56px' : 'auto, 100vw';
  return (
    <picture style={frame}>
      <source type="image/avif" srcSet={candidates(portrait.avif)} sizes={sizes} />
      <img alt="" style={{ ...frame, objectPosition: portrait.position }} loading="lazy"
        sizes={sizes} srcSet={candidates(portrait.webp)} src={base + Object.values(portrait.webp)[0]}
        onError={() => setFailed(true)} />
    </picture>
  );
}

export function SymbolArtwork(props: Props) {
  // A recycled cell starts with a new viewport check and a fresh fallback.
  return <Portrait key={props.symbolId} {...props} />;
}
