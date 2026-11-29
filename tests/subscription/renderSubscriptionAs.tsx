/**
 * Renders `useSubscription` inside `SubscriptionProvider` as Dreamer or as Lucid.
 *
 * Dreamer offers guest purchase; Lucid does not. Today that choice is the build's app variant,
 * which `shared/subscription/guestPurchase.ts` reads once when it loads. A test file therefore
 * declares its app before any module loads:
 *
 *   jest.mock('@/shared/platform/appVariant', () =>
 *     require('@/tests/subscription/renderSubscriptionAs').appVariantModuleFor('lucid'));
 *
 * and `renderSubscriptionAs` refuses to render as the other app. This helper is the one place a
 * change of how the app chooses guest purchase (for example a value passed to the provider by
 * Dreamer only) has to be reflected in these tests.
 */
import React, { type PropsWithChildren } from 'react';
import { jest } from '@jest/globals';
import { renderHook } from '@testing-library/react';
import type { User } from '@supabase/supabase-js';

import type { UseSubscriptionOptions, UseSubscriptionResult } from '@/shared/subscription/useSubscription';

export type AppUnderTest = 'dreamer' | 'lucid';

/** The app variant module as the given app's build resolves it. */
export function appVariantModuleFor(app: AppUnderTest) {
  const actual = jest.requireActual('@/shared/platform/appVariant') as typeof import('@/shared/platform/appVariant');
  return {
    ...actual,
    appVariant: app === 'lucid' ? 'lucid-trainer' : 'noctalia',
    appVariantMismatch: false,
    isLucidTrainer: app === 'lucid',
  };
}

type RenderOptions = {
  /** What the screen passes to `useSubscription` (the paywall passes `{ loadPackages: true }`). */
  hook?: UseSubscriptionOptions;
  /** What the host app passes to `SubscriptionProvider`. */
  onAccessConfirmed?: (user: User | null) => void;
};

export function renderSubscriptionAs(app: AppUnderTest, { hook, onAccessConfirmed }: RenderOptions = {}) {
  // Loaded here, after the test file's mocks, so the variant above is the one they read.
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { isLucidTrainer } = require('@/shared/platform/appVariant') as typeof import('@/shared/platform/appVariant');
  const { SubscriptionProvider } = require('@/shared/subscription/SubscriptionContext') as
    typeof import('@/shared/subscription/SubscriptionContext');
  const { useSubscription } = require('@/shared/subscription/useSubscription') as
    typeof import('@/shared/subscription/useSubscription');
  /* eslint-enable @typescript-eslint/no-require-imports */
  if (isLucidTrainer !== (app === 'lucid')) {
    throw new Error(`This test file loads the ${isLucidTrainer ? 'lucid' : 'dreamer'} variant; it cannot render as ${app}.`);
  }
  const wrapper = ({ children }: PropsWithChildren) => (
    <SubscriptionProvider onAccessConfirmed={onAccessConfirmed}>{children}</SubscriptionProvider>
  );
  return renderHook((): UseSubscriptionResult => useSubscription(hook), { wrapper });
}
