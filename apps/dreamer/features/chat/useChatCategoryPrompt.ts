import { useEffect, useRef } from 'react';

type CategoryPromptOptions = {
  scopeKey: string;
  promptKey: string | null;
  enabled: boolean;
  onPrepare: () => void;
};

/** Consume a route suggestion once, even if the quota, history or translation refreshes. */
export function useChatCategoryPrompt({ scopeKey, promptKey, enabled, onPrepare }: CategoryPromptOptions) {
  const prepared = useRef<string | null>(null);

  useEffect(() => {
    if (!promptKey) {
      prepared.current = null;
      return;
    }
    const key = JSON.stringify([scopeKey, promptKey]);
    if (!enabled || prepared.current === key) return;
    prepared.current = key;
    onPrepare();
  }, [scopeKey, enabled, promptKey, onPrepare]);
}
