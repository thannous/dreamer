/**
 * The addresses an auth email or redirect sends the person back to. Each app registers its
 * own (apps/dreamer/core/authRedirectAddresses.ts, apps/lucid/core/authRedirectAddresses.ts)
 * from the entry both apps share (index.ts), before the router mounts; shared code names no
 * host and no app route.
 */
export type AuthRedirectAddresses = {
  /** auth.ts: where the confirmation link of a sign-up, a silent-account upgrade or an added or resent email lands. */
  readonly nativeEmailConfirmation: string;
  /**
   * auth.ts: where a password reset link lands. `webOrigin` is the page's origin (or
   * `webFallbackOrigin`) when auth.ts runs on the web, which no build does (Metro serves
   * auth.web.ts there), and null on native.
   */
  readonly nativePasswordReset: (webOrigin: string | null) => string;
  /** auth.web.ts: where the confirmation link of a web sign-up or resent email lands. */
  readonly webEmailConfirmation: string;
  /** Both modules on the web: the origin used when the page has none (reset link, Google popup callback). */
  readonly webFallbackOrigin: string;
};

let registered: AuthRedirectAddresses | null = null;

export function registerAuthRedirectAddresses(addresses: AuthRedirectAddresses): void {
  registered = addresses;
}

/**
 * The host app's addresses. Throws when no app registered any: an auth email must never
 * fall back to the Supabase project's default Site URL or to another app's address.
 */
export function getAuthRedirectAddresses(): AuthRedirectAddresses {
  if (!registered) {
    throw new Error('No auth redirect addresses registered: the app must call registerAuthRedirectAddresses from its entry before any sign-up, email or password reset request.');
  }
  return registered;
}
