import type { Href } from 'expo-router';

import { getPaywallTrigger, type PaywallTrigger } from '@/shared/analytics/analytics';
import { peekReturnToPaywallTrigger } from '@/shared/auth/navigationIntents';

export function buildPaywallHref(trigger: PaywallTrigger): Href {
  return {
    pathname: '/paywall',
    params: { trigger },
  } as Href;
}

// A voluntary recap leaves the reader's remaining free messages available.
// Keep this display context on the route only, never in the analytics fields.
export function buildRecapOfferHref(): Href {
  return { pathname: '/paywall', params: { trigger: 'exploration_limit', recap: '1' } } as Href;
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
