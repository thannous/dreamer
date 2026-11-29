import { useDeferredValue, useMemo } from 'react';

import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { buildBadgeCollection, progressFromJournal, readBadgeJournal, type BadgeCollection } from '@/apps/dreamer/features/badges/ledger';
import { useBadgeLedger } from '@/apps/dreamer/features/badges/ledgerStore';

/**
 * The whole collection, with each family's progress read from the journal as it is now. For a
 * guest it is what its account would receive: a guest holds no card itself.
 */
export function useBadgeCollection(): { collection: BadgeCollection; ready: boolean; guest: boolean } {
  const { dreams, loaded } = useDreamsData();
  const { scope, ledger, ready } = useBadgeLedger();
  // A large journal is read again after a save without holding up the tap that caused it.
  const deferredDreams = useDeferredValue(dreams);
  // The journal is read once per change of it; a turned card or a stamp only redraws progress.
  const reading = useMemo(() => readBadgeJournal(deferredDreams), [deferredDreams]);
  const progress = useMemo(() => progressFromJournal(ledger, reading), [ledger, reading]);
  const collection = useMemo(() => buildBadgeCollection(ledger, progress), [ledger, progress]);
  return { collection, ready: ready && loaded, guest: scope === 'guest' };
}
