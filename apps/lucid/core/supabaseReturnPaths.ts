import { PASSWORD_RESET_ROUTE } from '@/shared/auth/routes';
import { registerSupabaseReturnPaths } from '@/shared/auth/supabaseReturnPaths';
import { isLucidTrainer } from '@/shared/platform/appVariant';

/**
 * Where a web auth redirect may hand Lucid a Supabase PKCE code. Lucid keeps the set the
 * shared client accepted before each app supplied its own, /recording included, although
 * Lucid has no such route: narrowing it is a separate decision.
 */
export const LUCID_SUPABASE_RETURN_PATHS: readonly string[] = ['/recording', PASSWORD_RESET_ROUTE];

// Loaded by the entry both apps share (index.ts), before the Supabase client.
if (isLucidTrainer) registerSupabaseReturnPaths(LUCID_SUPABASE_RETURN_PATHS);
