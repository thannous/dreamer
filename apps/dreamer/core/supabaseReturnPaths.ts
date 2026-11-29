import { PASSWORD_RESET_ROUTE } from '@/shared/auth/routes';
import { registerSupabaseReturnPaths } from '@/shared/auth/supabaseReturnPaths';
import { isLucidTrainer } from '@/shared/platform/appVariant';

/**
 * Where a web auth redirect may hand Dreamer a Supabase PKCE code: the email sign-in
 * redirect (/recording, see shared/auth/auth.web.ts) and the password reset route.
 */
export const DREAMER_SUPABASE_RETURN_PATHS: readonly string[] = ['/recording', PASSWORD_RESET_ROUTE];

// Loaded by the entry both apps share (index.ts), before the Supabase client; the Lucid
// build loads this file as an empty module (DREAMER_ONLY_FILES in scripts/metro-native-stubs.js).
if (!isLucidTrainer) registerSupabaseReturnPaths(DREAMER_SUPABASE_RETURN_PATHS);
