import { registerAuthRedirectAddresses, type AuthRedirectAddresses } from '@/shared/auth/authRedirectAddresses';
import { PASSWORD_RESET_ROUTE } from '@/shared/auth/routes';
import { isLucidTrainer } from '@/shared/platform/appVariant';

const LUCID_ORIGIN = 'https://lucid.noctalia.app';

/**
 * Where Lucid's auth emails and redirects land. On native, its own app-link host. The web
 * values are the ones the shared code used before each app supplied its own, Dreamer's
 * included: Lucid is not published on the web, and giving it its own web addresses is a
 * separate decision.
 */
export const LUCID_AUTH_REDIRECT_ADDRESSES: AuthRedirectAddresses = {
  nativeEmailConfirmation: `${LUCID_ORIGIN}/lucid/account`,
  nativePasswordReset: () => `${LUCID_ORIGIN}${PASSWORD_RESET_ROUTE}`,
  webEmailConfirmation: 'https://dream.noctalia.app/recording',
  webFallbackOrigin: 'https://dream.noctalia.app',
};

// Loaded by the entry both apps share (index.ts), before the router mounts.
if (isLucidTrainer) registerAuthRedirectAddresses(LUCID_AUTH_REDIRECT_ADDRESSES);
