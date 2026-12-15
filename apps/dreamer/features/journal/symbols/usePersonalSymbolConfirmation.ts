import { useEffect, useRef } from 'react';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { useDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { confirmPersonalSymbol, isNewPersonalSymbol, type LinkedSymbol } from '@/apps/dreamer/features/symbols/links';
import { logger } from '@/shared/platform/logger';

/** Whether two readings are the same dream, whatever copy of it each holds. */
export const sameDream = (a: DreamAnalysis, b: DreamAnalysis | null) =>
  b !== null && getDreamIdentityKey(a) === getDreamIdentityKey(b);

/**
 * Opening the dreamer's own symbol makes it theirs: while `active`, a symbol not yet confirmed
 * is confirmed on the reading being read (`dream`) when it names the symbol by its key, else on
 * its latest keyed reading. The confirmation is saved with that dream, so every device of the
 * account sees it. Used wherever a symbol's page opens: its sheet and its constellation page.
 */
export function usePersonalSymbolConfirmation(symbol: LinkedSymbol | undefined, dream: DreamAnalysis | null, active: boolean) {
  const { updateDream } = useDreamsActions();
  const confirming = useRef(new Set<string>());
  useEffect(() => {
    const key = symbol?.personalKey;
    if (!active || !key || !isNewPersonalSymbol(symbol) || confirming.current.has(key)) return;
    // An older reading that joined the symbol by its name holds no key to confirm.
    const keyed = symbol.appearances.filter((entry) => !entry.insight.separatedId && entry.insight.key === key);
    const appearance = keyed.find((entry) => sameDream(entry.dream, dream)) ?? keyed[keyed.length - 1];
    const symbols = appearance ? confirmPersonalSymbol(appearance.dream, key) : null;
    if (!appearance || !symbols) return;
    confirming.current.add(key);
    updateDream({ ...appearance.dream, symbols, clientUpdatedAt: Date.now() })
      .catch((error: unknown) => logger.warn('[DreamSymbolSheet] personal symbol not confirmed', error))
      .finally(() => confirming.current.delete(key));
  }, [active, dream, symbol, updateDream]);
}
