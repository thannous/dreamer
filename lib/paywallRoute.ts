import type { Href } from 'expo-router';

import { getPaywallTrigger, type PaywallTrigger } from '@/shared/analytics/analytics';
import { peekReturnToPaywallTrigger } from '@/shared/auth/navigationIntents';

export function buildPaywallHref(trigger: PaywallTrigger): Href {
  return {
    pathname: '/paywall',
    params: { trigger },
  } as Href;
}

/**
 * `AuthProvider`'s `getSignedInReturnHref` for a sign-in that started from the paywall:
 * back to the paywall with the same trigger, or null when no return is pending. It only
 * peeks: the paywall screen clears the intent itself.
 */
export function getPaywallReturnHref(): Href | null {
  const paywallTrigger = peekReturnToPaywallTrigger();
  return paywallTrigger ? buildPaywallHref(getPaywallTrigger(paywallTrigger)) : null;
}
