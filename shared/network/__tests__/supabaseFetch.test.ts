import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';

import { createSupabaseFetch } from '../supabaseFetch';

const PUBLIC_KEY = 'sb_publishable_test';
const STORAGE_KEY = 'sb-proj-auth-token';
const originalFetch = globalThis.fetch;

type Call = { path: string; authorization: string | null };

function storedSession(expiresInSeconds: number, refreshToken = 'refresh-0') {
  const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
  return {
    access_token: `header.${Buffer.from(JSON.stringify({ sub: 'user-1', exp: expiresAt })).toString('base64url')}.signature`,
    refresh_token: refreshToken, token_type: 'bearer', expires_in: 3600, expires_at: expiresAt,
    user: { id: 'user-1', app_metadata: {}, user_metadata: {}, aud: 'authenticated', created_at: '' },
  };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

/** Honours an abort, like the native fetch does. */
const neverAnswers = (init?: RequestInit) => new Promise<Response>((_, reject) => {
  init?.signal?.addEventListener('abort', () => reject(new Error('fetch failed: aborted')));
});

describe('the fetch of the native Supabase client', () => {
  let store: Map<string, string>;
  let calls: Call[];
  let answer: (path: string, init?: RequestInit) => Promise<Response>;

  /** `guarded: false` is the library on its own, to show what each rule is for. */
  function client(guarded = true) {
    return createClient('https://proj.supabase.co', PUBLIC_KEY, {
      ...(guarded ? { global: { fetch: createSupabaseFetch({
        publicKey: PUBLIC_KEY, hasStoredSession: async () => store.has(STORAGE_KEY),
      }) } } : {}),
      auth: {
        storageKey: STORAGE_KEY, autoRefreshToken: false, persistSession: true, detectSessionInUrl: false,
        storage: {
          getItem: async (key: string) => store.get(key) ?? null,
          setItem: async (key: string, value: string) => { store.set(key, value); },
          removeItem: async (key: string) => { store.delete(key); },
        },
      },
    });
  }

  const sent = (path: string) => calls.filter(call => call.path === path);

  beforeEach(() => {
    jest.useFakeTimers();
    // The library logs each failure it returns.
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    store = new Map();
    calls = [];
    answer = async () => json([]);
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      calls.push({ path, authorization: new Headers(init?.headers).get('Authorization') });
      return answer(path, init);
    }) as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  describe('when the token of a known account is renewed', () => {
    beforeEach(() => store.set(STORAGE_KEY, JSON.stringify(storedSession(-7200))));

    const temporary: [string, () => Promise<Response>][] = [
      ['too many requests', async () => json({ code: 'over_request_rate_limit', message: 'slow down' }, 429)],
      ['the page of a hotel network', async () => new Response('<html>Sign in to the Wi-Fi</html>', { status: 403 })],
      ['a paused project', async () => json({ message: 'Project paused' }, 540)],
    ];

    it.each(temporary)('keeps the session after %s, where the library alone deletes it', async (_name: string, refusal: () => Promise<Response>) => {
      answer = refusal;
      const alone = client(false);
      const signedOut = jest.fn();
      alone.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') signedOut(); });
      await alone.auth.getSession();
      expect(store.has(STORAGE_KEY)).toBe(false);

      store.set(STORAGE_KEY, JSON.stringify(storedSession(-7200)));
      const guarded = client();
      const events: string[] = [];
      guarded.auth.onAuthStateChange(event => { events.push(event); });
      const pending = guarded.auth.getSession();
      await jest.advanceTimersByTimeAsync(31_000);

      expect((await pending).error?.name).toBe('AuthRetryableFetchError');
      expect(store.has(STORAGE_KEY)).toBe(true);
      expect(events).toEqual(['INITIAL_SESSION']);
    });

    it('still ends the session when the server refuses it', async () => {
      answer = async () => json({ code: 'refresh_token_not_found', message: 'Invalid Refresh Token' }, 400);
      const guarded = client();

      const { data, error } = await guarded.auth.getSession();

      expect(data.session).toBeNull();
      expect(error?.message).toBe('Invalid Refresh Token');
      expect(store.has(STORAGE_KEY)).toBe(false);
      expect(sent('/auth/v1/token')).toHaveLength(1);
    });

    it('stores the renewed session', async () => {
      answer = async () => json(storedSession(3600, 'refresh-1'));
      const { data } = await client().auth.getSession();

      expect(data.session?.refresh_token).toBe('refresh-1');
      expect(JSON.parse(store.get(STORAGE_KEY)!).refresh_token).toBe('refresh-1');
    });

    it.each([
      ['never answers', (init?: RequestInit) => neverAnswers(init)],
      ['stops after its headers', async (init?: RequestInit) => ({
        ok: true, status: 200, statusText: '', headers: new Headers(), text: () => neverAnswers(init),
      } as unknown as Response)],
    ])('gives up after two attempts of 15 s when the server %s', async (_name: string, stall: (init?: RequestInit) => Promise<Response>) => {
      answer = (_path, init) => stall(init);
      let settled = false;
      const pending = client().auth.getSession().finally(() => { settled = true; });

      await jest.advanceTimersByTimeAsync(14_900);
      expect(sent('/auth/v1/token')).toHaveLength(1);
      await jest.advanceTimersByTimeAsync(1_000);
      expect(sent('/auth/v1/token')).toHaveLength(2);
      expect(settled).toBe(false);
      await jest.advanceTimersByTimeAsync(15_000);

      expect(settled).toBe(true);
      expect((await pending).error?.name).toBe('AuthRetryableFetchError');
      expect(sent('/auth/v1/token')).toHaveLength(2);
      expect(store.has(STORAGE_KEY)).toBe(true);
    });

    it('does not repeat a renewal the server asked to slow down', async () => {
      answer = async () => json({ message: 'slow down' }, 429);
      const guarded = client();
      const pending = guarded.auth.getSession();
      await jest.advanceTimersByTimeAsync(29_000);
      await pending;

      expect(sent('/auth/v1/token')).toHaveLength(1);

      // Past the pause and the library's own minute, the renewal is sent again.
      answer = async () => json(storedSession(3600, 'refresh-1'));
      await jest.advanceTimersByTimeAsync(61_000);
      expect((await guarded.auth.getSession()).data.session?.refresh_token).toBe('refresh-1');
      expect(sent('/auth/v1/token')).toHaveLength(2);
    });
  });

  describe('for every other request', () => {
    it('never sends a write of a known account without its token', async () => {
      store.set(STORAGE_KEY, JSON.stringify(storedSession(-7200)));
      answer = async path => {
        if (path === '/auth/v1/token') throw new TypeError('Network request failed');
        return json([]);
      };
      const guarded = client();
      const write = Promise.resolve(guarded.from('dreams').insert({ title: 'x' }));
      const call = Promise.resolve(guarded.rpc('sync_badges'));
      const upload = guarded.storage.from('dream-images').upload('user-1/a.webp', new Uint8Array([1]));
      await jest.advanceTimersByTimeAsync(31_000);

      for (const result of [await write, await call, await upload]) {
        expect(result.error?.message).toContain('Network request failed');
      }
      expect(calls.filter(entry => entry.path !== '/auth/v1/token')).toEqual([]);
    });

    it('leaves guests and signed-in accounts as they are', async () => {
      const guest = client();
      await guest.from('dreams').select();
      expect(sent('/rest/v1/dreams')).toEqual([{ path: '/rest/v1/dreams', authorization: `Bearer ${PUBLIC_KEY}` }]);

      calls = [];
      const session = storedSession(3600);
      store.set(STORAGE_KEY, JSON.stringify(session));
      await client().from('dreams').select();
      expect(sent('/rest/v1/dreams')).toEqual([{ path: '/rest/v1/dreams', authorization: `Bearer ${session.access_token}` }]);
    });

    it('puts no time limit on a write', async () => {
      store.set(STORAGE_KEY, JSON.stringify(storedSession(3600)));
      const aborted = jest.fn();
      answer = (_path, init) => {
        init?.signal?.addEventListener('abort', aborted);
        return new Promise(resolve => { setTimeout(() => resolve(json(null, 201)), 45_000); });
      };
      const write = Promise.resolve(client().from('dreams').insert({ title: 'x' }));
      await jest.advanceTimersByTimeAsync(46_000);

      expect((await write).error).toBeNull();
      expect(sent('/rest/v1/dreams')).toHaveLength(1);
      expect(aborted).not.toHaveBeenCalled();
    });
  });
});
