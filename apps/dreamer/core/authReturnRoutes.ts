import { normalizeAuthReturnDestination, type AuthReturnRouteShape } from '@/shared/auth/returnIntent';

/** Where a sign-in may return besides a dream; registered by the root layout (apps/dreamer/core/ui/DreamerRootLayout.tsx). */
export const DREAMER_AUTH_RETURN_PATHS: readonly string[] = ['/recording', '/weekly-recap', '/explore', '/journal'];

/**
 * The rest of Dreamer's return routes: its tab group, and a dream opened from the journal or
 * its chat, with the identity and chat position kept, never an action flag.
 */
export const DREAMER_AUTH_RETURN_SHAPE = {
  groups: ['(tabs)'],
  detailScreens: ['journal', 'dream-chat'],
  detailParams: { remoteId: 'id', clientRequestId: 'token', category: 'token', mode: 'token', messageId: 'token' },
} as const satisfies AuthReturnRouteShape;

/** The return destination of a dream screen, from its route params, or null when unsafe. */
export function dreamAuthReturnDestination(
  screen: 'journal' | 'dream-chat',
  params: Record<string, unknown>
): string | null {
  if (typeof params.id !== 'string') return null;
  const query = new URLSearchParams();
  for (const key of Object.keys(DREAMER_AUTH_RETURN_SHAPE.detailParams)) {
    const value = params[key];
    if (value !== undefined) {
      if (typeof value !== 'string') return null;
      query.set(key, value);
    }
  }
  const suffix = query.toString();
  return normalizeAuthReturnDestination(`/${screen}/${params.id}${suffix ? `?${suffix}` : ''}`);
}
