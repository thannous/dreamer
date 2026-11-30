import { isPasswordResetPath, PASSWORD_RESET_ROUTE } from './routes';

// The host app's web auth return paths. Until an app registers them, no path is a return.
let returnPaths: ReadonlySet<string> | null = null;

/**
 * Registers the exact paths on which a web auth redirect may carry a Supabase PKCE code
 * for the client to exchange. The Supabase client reads the URL once, when its module is
 * evaluated, so the app registers from the entry (index.ts), before the client is loaded.
 */
export function registerSupabaseReturnPaths(paths: readonly string[]): void {
  returnPaths = new Set(paths);
}

/**
 * Whether a URL pathname is one of the registered returns. Matching is exact, except for
 * PASSWORD_RESET_ROUTE: when registered, it also matches the way isPasswordResetPath does
 * (trailing slashes ignored), like the rest of the recovery flow.
 */
export function isSupabaseReturnPath(pathname: string): boolean {
  const paths = returnPaths;
  if (!paths) return false;
  return paths.has(pathname) || (paths.has(PASSWORD_RESET_ROUTE) && isPasswordResetPath(pathname));
}
