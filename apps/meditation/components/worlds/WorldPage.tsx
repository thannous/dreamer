import React from 'react';

import { PaintedPage, type PaintedPageProps } from '@/components/page';
import { useWorld } from '@/context/WorldContext';

/** A supporting page opens on the selected world's painting, in its palette. */
export function WorldPage<Item = never>(props: Omit<PaintedPageProps<Item>, 'world'>) {
  const { world } = useWorld();
  return <PaintedPage<Item> world={world} {...props} />;
}
