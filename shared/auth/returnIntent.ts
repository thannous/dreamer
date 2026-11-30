import type { Href } from 'expo-router';

import { createSerialLock } from '@/shared/platform/serialLock';
import { getPendingAuthReturn, savePendingAuthReturn } from '@/shared/storage/preferences';

export const AUTH_RETURN_TTL_MS = 10 * 60 * 1000;
export type AuthReturnIntent = { destination: string; createdAt: number };

/**
 * The rest of the host app's route shape a return may name, besides its exact paths.
 * Nothing registered here means none of it is accepted.
 */
export type AuthReturnRouteShape = {
  /** Root route groups a destination may name (`/(group)/path`); dropped before matching. */
  groups?: readonly string[];
  /** Screens reached as `/<screen>/<id>`, where `id` is a positive safe integer. */
  detailScreens?: readonly string[];
  /**
   * Query keys a detail destination may carry, each at most once, with a value of 1 to 128
   * characters in [A-Za-z0-9_-]; an `id` value must also be a positive safe integer.
   * No other destination may carry a query.
   */
  detailParams?: Readonly<Record<string, 'token' | 'id'>>;
};

type RegisteredRoutes = {
  paths: ReadonlySet<string>;
  groups: readonly string[];
  detailScreens: ReadonlySet<string>;
  detailParams: ReadonlyMap<string, 'token' | 'id'>;
};

const POSITIVE_ID = /^[1-9]\d*$/;
// The host app's return routes. Until an app registers them, no destination is accepted.
let registered: RegisteredRoutes | null = null;

/**
 * Registers the exact paths, and the route shape, that a sign-in may return to. The app
 * calls it once at module load of its root, before anything can request or restore a return.
 */
export function registerAuthReturnPaths(paths: readonly string[], shape: AuthReturnRouteShape = {}): void {
  registered = {
    paths: new Set(paths),
    groups: [...(shape.groups ?? [])],
    detailScreens: new Set(shape.detailScreens ?? []),
    detailParams: new Map(Object.entries(shape.detailParams ?? {})),
  };
}

/** Drops the first registered root group that prefixes the path (`/(group)/rest` -> `/rest`). */
function withoutGroup(pathname: string, groups: readonly string[]): string {
  const group = groups.find((name) => pathname.startsWith(`/${name}/`));
  return group === undefined ? pathname : pathname.slice(group.length + 1);
}

function isDetailPath(path: string, screens: ReadonlySet<string>): boolean {
  const segments = path.split('/');
  return segments.length === 3 && segments[0] === '' && screens.has(segments[1]) && POSITIVE_ID.test(segments[2]);
}

/** Only app destinations, never auth callbacks, external URLs or action flags. */
export function normalizeAuthReturnDestination(value: unknown): string | null {
  const routes = registered;
  if (!routes) return null;
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\s]/.test(value)) return null;
  try {
    const url = new URL(value, 'https://noctalia.invalid');
    if (url.origin !== 'https://noctalia.invalid' || url.hash) return null;
    const path = withoutGroup(url.pathname, routes.groups);
    const detail = isDetailPath(path, routes.detailScreens);
    if (!detail && !routes.paths.has(path)) return null;
    if (detail && !Number.isSafeInteger(Number(path.split('/').pop()))) return null;
    for (const [key, param] of url.searchParams) {
      const kind = detail ? routes.detailParams.get(key) : undefined;
      if (!kind || url.searchParams.getAll(key).length !== 1) return null;
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(param)) return null;
      if (kind === 'id' && (!POSITIVE_ID.test(param) || !Number.isSafeInteger(Number(param)))) return null;
    }
    return `${path}${url.search}`;
  } catch {
    return null;
  }
}

export function parseAuthReturnIntent(raw: string | null, now = Date.now()): AuthReturnIntent | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<AuthReturnIntent>;
    const destination = normalizeAuthReturnDestination(value?.destination);
    if (!destination || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || value.createdAt > now || now - value.createdAt >= AUTH_RETURN_TTL_MS) return null;
    return { destination, createdAt: value.createdAt };
  } catch {
    return null;
  }
}

type Snapshot = { intent: AuthReturnIntent | null; ready: boolean };
let snapshot: Snapshot = { intent: null, ready: false };
const listeners = new Set<() => void>();
let restoration: Promise<void> | null = null;

const publish = (intent: AuthReturnIntent | null) => {
  snapshot = { intent, ready: true };
  listeners.forEach((listener) => listener());
};

// Serialize restoration, replacement and acknowledgement. A late clear must
// never erase a newer link selected while authentication was in flight.
const serialize = createSerialLock();

export const getAuthReturnSnapshot = (): Snapshot => snapshot;
export function subscribeAuthReturn(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function restoreAuthReturnIntent(): Promise<void> {
  restoration ??= serialize(async () => {
    try {
      publish(parseAuthReturnIntent(await getPendingAuthReturn()));
    } catch (error) {
      // No deletion on storage failure. A new explicit request can still retry.
      publish(null);
      throw error;
    }
  });
  return restoration;
}

export function requestAuthReturn(destination: string): Promise<void> {
  const safe = normalizeAuthReturnDestination(destination);
  if (!safe) return Promise.reject(new Error('Invalid auth return destination'));
  return serialize(async () => {
    const intent = { destination: safe, createdAt: Date.now() };
    await savePendingAuthReturn(JSON.stringify(intent));
    publish(intent);
  });
}

export function completeAuthReturn(intent: AuthReturnIntent): Promise<void> {
  return serialize(async () => {
    if (snapshot.intent !== intent) return;
    await savePendingAuthReturn('null');
    publish(null);
  });
}

export function expireAuthReturn(intent: AuthReturnIntent): void {
  if (snapshot.intent === intent && Date.now() - intent.createdAt >= AUTH_RETURN_TTL_MS) {
    // The persisted timestamp is rejected on the next restore as well. Expiry
    // must not depend on storage being writable at this moment.
    publish(null);
  }
}

export function isAuthReturnObserved(
  intent: AuthReturnIntent,
  pathname: string,
  params: Record<string, unknown>
): boolean {
  const url = new URL(intent.destination, 'https://noctalia.invalid');
  return withoutGroup(pathname, registered?.groups ?? []) === url.pathname &&
    [...url.searchParams].every(([key, value]) => params[key] === value);
}

export const authReturnHref = (intent: AuthReturnIntent): Href => intent.destination as Href;
