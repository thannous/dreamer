import type { User } from '@supabase/supabase-js';
import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import {
  useSubscriptionInternal,
  type UseSubscriptionResult,
} from '@/shared/subscription/internal/useSubscriptionInternal';

type SubscriptionContextValue = UseSubscriptionResult & {
  requestPackages: () => void;
};

const SubscriptionContext = createContext<SubscriptionContextValue | null>(null);

type SubscriptionProviderProps = React.PropsWithChildren<{
  /** What the host app refreshes once the server confirms a change of access (Dreamer: its dream quotas). */
  onAccessConfirmed?: (user: User | null) => void;
}>;

export const SubscriptionProvider: React.FC<SubscriptionProviderProps> = ({ children, onAccessConfirmed }) => {
  const [shouldLoadPackages, setShouldLoadPackages] = useState(false);

  const requestPackages = useCallback(() => {
    setShouldLoadPackages(true);
  }, []);

  const subscription = useSubscriptionInternal({ loadPackages: shouldLoadPackages, onAccessConfirmed });

  const value = useMemo(
    () => ({
      ...subscription,
      requestPackages,
    }),
    [subscription, requestPackages]
  );

  return (
    <SubscriptionContext.Provider value={value}>
      {children}
    </SubscriptionContext.Provider>
  );
};

export function useSubscriptionContext(): SubscriptionContextValue {
  const ctx = useContext(SubscriptionContext);
  if (!ctx) {
    throw new Error('useSubscription must be used within SubscriptionProvider');
  }
  return ctx;
}
