import { useEffect, useRef, useState } from 'react';

import { useNetworkOnline } from '@/apps/dreamer/core/hooks/useNetworkOnline';
import type { ExtendedSymbolContent, SymbolLanguage } from '@/apps/dreamer/features/symbols/types';
import {
  loadExtendedSymbolContent,
  peekExtendedSymbolContent,
  type ExtendedSymbolContentMap,
} from '@/apps/dreamer/features/symbols/extendedContent';

export type ExtendedSymbolContentState =
  | { status: 'loading'; content: undefined }
  | { status: 'ready'; content: ExtendedSymbolContent | undefined }
  | { status: 'unavailable'; content: undefined };

/**
 * The web reader requests one symbol, native downloads a whole language.
 * Retry a failed reading when the connection comes back.
 */
export function useExtendedSymbolContent(id: string | undefined, language: SymbolLanguage): ExtendedSymbolContentState {
  const isOnline = useNetworkOnline();
  const [loaded, setLoaded] = useState<{ key: string; map: ExtendedSymbolContentMap }>();
  const [failedKey, setFailedKey] = useState<string>();
  const wasOnline = useRef(isOnline);

  const key = `${language}/${id}`;
  const map = loaded?.key === key ? loaded.map : id ? peekExtendedSymbolContent(language, id) : undefined;
  const failed = failedKey === key;

  useEffect(() => {
    if (!id || map || failed) return;
    let cancelled = false;
    loadExtendedSymbolContent(language, id).then(
      (content) => {
        if (!cancelled) setLoaded({ key, map: content });
      },
      () => {
        if (!cancelled) setFailedKey(key);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [failed, id, key, language, map]);

  useEffect(() => {
    if (isOnline && !wasOnline.current) setFailedKey(undefined);
    wasOnline.current = isOnline;
  }, [isOnline]);

  if (map) return { status: 'ready', content: id ? map[id] : undefined };
  if (failed) return { status: 'unavailable', content: undefined };
  return { status: 'loading', content: undefined };
}
