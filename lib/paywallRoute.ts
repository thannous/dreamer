import type { Href } from 'expo-router';

import type { PaywallTrigger } from '@/shared/analytics/analytics';

export function buildPaywallHref(trigger: PaywallTrigger): Href {
  return {
    pathname: '/paywall',
    params: { trigger },
  } as Href;
}
