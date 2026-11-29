import { registerAuthRedirectAddresses, type AuthRedirectAddresses } from '@/shared/auth/authRedirectAddresses';
import { PASSWORD_RESET_ROUTE } from '@/shared/auth/routes';
import { isLucidTrainer } from '@/shared/platform/appVariant';

const DREAMER_ORIGIN = 'https://dream.noctalia.app';

/**
 * Where Dreamer's auth emails and redirects land. The https links work on desktop and, through
 * Universal Links / Android App Links, open the app on a phone. The email confirmation lands on
 * /recording, one of Dreamer's Supabase return paths (supabaseReturnPaths.ts).
 */
export const DREAMER_AUTH_REDIRECT_ADDRESSES: AuthRedirectAddresses = {
  nativeEmailConfirmation: `${DREAMER_ORIGIN}/recording`,
  nativePasswordReset: (webOrigin) => `${webOrigin ?? DREAMER_ORIGIN}${PASSWORD_RESET_ROUTE}`,
  webEmailConfirmation: `${DREAMER_ORIGIN}/recording`,
  webFallbackOrigin: DREAMER_ORIGIN,
};

// Loaded by the entry both apps share (index.ts), before the router mounts; the Lucid build
// loads this file as an empty module (DREAMER_ONLY_FILES in scripts/metro-native-stubs.js).
if (!isLucidTrainer) registerAuthRedirectAddresses(DREAMER_AUTH_REDIRECT_ADDRESSES);
