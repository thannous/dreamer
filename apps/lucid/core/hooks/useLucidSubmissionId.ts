import * as Crypto from 'expo-crypto';
import { useRef } from 'react';

/** One id per open form, generated on the first submit. A new form may
 * intentionally repeat the very same text. No draft is persisted here. */
export function useLucidSubmissionId(userScope: string) {
  const submitted = useRef<{ scope: string; id: string } | null>(null);
  return () => {
    if (!submitted.current || submitted.current.scope !== userScope) {
      submitted.current = { scope: userScope, id: Crypto.randomUUID() };
    }
    return submitted.current.id;
  };
}
