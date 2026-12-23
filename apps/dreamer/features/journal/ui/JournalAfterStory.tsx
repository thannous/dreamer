import React, { startTransition, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { View, type ViewInstance } from 'react-native';

import { useJournalPageLaidOut, useJournalPageOpening, useJournalPageVisible } from '@/apps/dreamer/features/journal/ui/JournalPageTurner';

/**
 * What follows the story on a dream's page. Most stories fill the page they open: it is laid
 * out with its story alone, and what lies further down is drawn in work a touch can interrupt,
 * beneath the likeness the page opens on, or else once the page is in front. A story that
 * leaves room for it is never seen without it.
 */
export function JournalAfterStory({ ref, atOnce, height, pageReady, children }: {
  /** Draws it now: the page is scrolled. */
  ref?: React.Ref<{ draw: () => void }>;
  /** The page does more on arrival than open at its top: nothing of it can wait. */
  atOnce: boolean;
  /** The height of the page on screen. */
  height: number;
  /** The page has laid itself out down to its story. */
  pageReady: boolean;
  children: React.ReactNode;
}) {
  const opening = useJournalPageOpening();
  const visible = useJournalPageVisible();
  const pageLaidOut = useJournalPageLaidOut();
  const [drawn, setDrawn] = useState(atOnce);
  if (atOnce && !drawn) setDrawn(true);
  useImperativeHandle(ref, () => ({ draw: () => setDrawn(true) }), []);
  const placeRef = useRef<ViewInstance | null>(null);
  const fill = () => {
    const place = placeRef.current;
    const text = place?.offsetParent as ViewInstance | null | undefined;
    if (place && place.offsetTop + (text?.offsetTop ?? 0) < height) setDrawn(true);
  };
  useLayoutEffect(fill);
  useEffect(() => {
    if (opening || visible) startTransition(() => setDrawn(true));
  }, [opening, visible]);
  // The page takes over whole from the likeness it opens on, as it then falls shut. Turned to,
  // it takes over with its story alone, and can be turned again sooner.
  const laidOut = pageReady && (drawn || !opening);
  useEffect(() => {
    if (laidOut) pageLaidOut();
  }, [laidOut, pageLaidOut]);
  // Until then a page's height of paper keeps its place, for a scroll begun at once to run into.
  return drawn ? children : <View ref={placeRef} collapsable={false} style={{ height }} onLayout={fill} />;
}
