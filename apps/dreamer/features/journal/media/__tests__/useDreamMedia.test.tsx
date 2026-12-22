/** @jest-environment jsdom */
import React from 'react';
import { act, renderHook } from '@testing-library/react';
import { AuthContext } from '@/shared/auth/AuthContext';
import { resolveDreamMedia } from '@/apps/dreamer/features/journal/media/dreamMediaService';
import { thumbnailFailures } from '../thumbnailFailureCache';
import { useDreamMedia } from '../useDreamMedia';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

jest.mock('@/shared/auth/AuthContext', () => ({ AuthContext: require('react').createContext(null) }));
jest.mock('@/apps/dreamer/features/journal/media/dreamMediaService', () => ({
  resolveDreamMedia: jest.fn(), getDirectDreamMediaUrl: () => undefined, getDreamMediaCacheKeys: () => ({}),
}));
jest.mock('expo-image', () => ({ Image: { getCachePathAsync: async () => null } }));
const mockNetwork = { isConnected: true, isInternetReachable: true };
jest.mock('@/apps/dreamer/core/hooks/useNetworkOnline', () => ({ useNetworkOnline: () => mockNetwork.isInternetReachable ?? mockNetwork.isConnected ?? true }));
const resolve = jest.mocked(resolveDreamMedia);
const pending = () => {
  let finish!: (value: any) => void;
  const promise = new Promise<any>(r => { finish = r; });
  return { promise, finish };
};
const result = (imageUrl: string) => ({ imageUrl, imageStatus: 'ready', thumbnailStatus: 'missing' });
const dream = (imageUrl: string) => ({ id: 1, imageUrl }) as DreamAnalysis;
let userId = 'A';
let sessionReady = true;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <AuthContext.Provider value={{ user: { id: userId }, sessionReady } as any}>{children}</AuthContext.Provider>
);
beforeEach(() => { resolve.mockReset().mockResolvedValue({ imageUrl: '', imageStatus: 'error', thumbnailStatus: 'error' }); userId = 'A'; sessionReady = true; mockNetwork.isInternetReachable = true; });
it('keeps unresolved media empty and ignores the previous account response', async () => {
  const a = pending(); const b = pending();
  resolve.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
  const { result: state, rerender } = renderHook(() => useDreamMedia(dream('supabase-storage://dream-images/A/image')), { wrapper });
  expect(state.current.loading).toBe(true);
  expect(state.current.imageUrl).toBe('');
  userId = 'B'; rerender();
  await act(async () => a.finish(result('https://signed/A')));
  expect(state.current.imageUrl).toBe('');
  await act(async () => b.finish(result('https://signed/B')));
  expect(state.current.imageUrl).toBe('https://signed/B');
});
it('hides already resolved media immediately after replacement and ignores obsolete requests', async () => {
  const a = pending(); const b = pending();
  resolve.mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
  const { result: state, rerender } = renderHook(({ source }) => useDreamMedia(dream(source)), { wrapper, initialProps: { source: 'old' } });
  await act(async () => a.finish(result('https://signed/old')));
  expect(state.current.imageUrl).toBe('https://signed/old');
  rerender({ source: 'new' });
  expect(state.current.imageUrl).toBe('');
  await act(async () => b.finish(result('https://signed/new')));
  expect(state.current.imageUrl).toBe('https://signed/new');
});
it('reports resource failure without throwing into the journal', async () => {
  resolve.mockRejectedValue(new Error('offline'));
  const { result: state } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
  await act(async () => {});
  expect(state.current.error).toBe(true);
  expect(state.current.loading).toBe(false);
  expect(state.current.imageUrl).toBe('');
});

it('renders a dream without an illustration once, with nothing to resolve', async () => {
  let renders = 0;
  const { result: state } = renderHook(() => { renders += 1; return useDreamMedia(dream('')); }, { wrapper });
  await act(async () => {});
  expect(state.current).toMatchObject({ imageUrl: '', thumbnailUrl: undefined, loading: false, error: false });
  expect(renders).toBe(1);
  expect(resolve).not.toHaveBeenCalled();
});

// Native disk-cache/signing requests cannot be asserted by the web image journey.
// Cover the deferred request and account transition here; native decoding stays E2E.
it('loads the original on demand while keeping the resolved thumbnail visible', async () => {
  const original = pending();
  const thumbnail = { imageUrl: '', imageStatus: 'missing', thumbnailUrl: 'https://signed/thumb', thumbnailStatus: 'ready' };
  resolve.mockResolvedValueOnce(thumbnail as any).mockReturnValueOnce(original.promise);
  const illustrated = { ...dream('private/original'), thumbnailUrl: 'private/thumb' };
  const { result: state } = renderHook(() => useDreamMedia(illustrated, { variant: 'thumbnail' }), { wrapper });
  await act(async () => {});
  expect(state.current).toMatchObject({ imageUrl: '', thumbnailUrl: 'https://signed/thumb', loading: false });
  expect(resolve).toHaveBeenCalledTimes(1);
  expect(resolve.mock.calls[0][0].imageUrl).toBe('');

  await act(async () => { state.current.loadOriginal(); });
  expect(state.current).toMatchObject({ thumbnailUrl: 'https://signed/thumb', loading: true });
  await act(async () => original.finish({ ...thumbnail, ...result('https://signed/original') }));
  expect(state.current).toMatchObject({ imageUrl: 'https://signed/original', thumbnailUrl: 'https://signed/thumb', loading: false });
});

// A web image journey cannot emulate native disk-cache recovery after a signed
// thumbnail has already mounted. This catches dropping the newly found original.
it('keeps the signed thumbnail but accepts a recovered original after going offline', async () => {
  const expiresAt = Date.now() + 60_000;
  resolve.mockResolvedValueOnce({ imageUrl: '', imageStatus: 'missing', thumbnailUrl: 'https://signed/thumb', thumbnailStatus: 'ready', expiresAt } as any)
    .mockResolvedValueOnce({ imageUrl: '', imageStatus: 'missing', thumbnailStatus: 'error' } as any)
    .mockResolvedValueOnce({ imageUrl: 'file:///cached/original', imageStatus: 'ready', thumbnailStatus: 'error' } as any);
  const illustrated = { ...dream('private/original'), thumbnailUrl: 'private/thumb' };
  const { result: state, rerender, unmount } = renderHook(() => useDreamMedia(illustrated, { variant: 'thumbnail' }), { wrapper });
  await act(async () => {});
  mockNetwork.isInternetReachable = false; rerender();
  await act(async () => {});
  expect(state.current).toMatchObject({ imageUrl: 'file:///cached/original', thumbnailUrl: 'https://signed/thumb', loading: false });
  expect(resolve).toHaveBeenLastCalledWith(expect.objectContaining({ imageUrl: 'private/original' }), 'A', { cacheOnly: true });
  unmount();
});

it('does not carry an original request into a recycled card or another account', async () => {
  resolve.mockImplementation(async input => ({
    imageUrl: input.imageUrl ? 'https://signed/original' : '',
    imageStatus: input.imageUrl ? 'ready' : 'missing',
    thumbnailUrl: 'https://signed/thumb', thumbnailStatus: 'ready',
  }) as any);
  const { result: state, rerender } = renderHook(({ source }) => useDreamMedia({ ...dream(source), thumbnailUrl: `${source}-thumb` }, { variant: 'thumbnail' }), { wrapper, initialProps: { source: 'one' } });
  await act(async () => {});
  await act(async () => { state.current.loadOriginal(); });
  expect(state.current.imageUrl).toBe('https://signed/original');
  rerender({ source: 'two' });
  expect(state.current.imageUrl).toBe('');
  await act(async () => {});
  expect(resolve.mock.calls.at(-1)?.[0].imageUrl).toBe('');
  await act(async () => { state.current.loadOriginal(); });
  userId = 'B'; rerender({ source: 'two' });
  expect(state.current.imageUrl).toBe('');
  await act(async () => {});
  expect(resolve.mock.calls.at(-1)?.[0].imageUrl).toBe('');
  expect(resolve.mock.calls.at(-1)?.[1]).toBe('B');
});

it('falls back to the original when thumbnail signing fails before native onError', async () => {
  resolve.mockResolvedValueOnce({ imageUrl: '', imageStatus: 'missing', thumbnailStatus: 'error' } as any)
    .mockResolvedValueOnce(result('https://signed/original') as any);
  const { result: state } = renderHook(() => useDreamMedia({ ...dream('original'), thumbnailUrl: 'thumbnail' }, { variant: 'thumbnail' }), { wrapper });
  await act(async () => {});
  expect(state.current).toMatchObject({ imageUrl: 'https://signed/original', loading: false });
  expect(resolve).toHaveBeenCalledTimes(2);
});

it('ignores a late request for an image replaced before resolution', async () => {
  const old = pending(); const replacement = pending();
  resolve.mockReturnValueOnce(old.promise).mockReturnValueOnce(replacement.promise);
  const { result: state, rerender } = renderHook(({ source }) => useDreamMedia(dream(source)), { wrapper, initialProps: { source: 'old' } });
  rerender({ source: 'replacement' });
  await act(async () => replacement.finish(result('https://signed/replacement')));
  await act(async () => old.finish(result('https://signed/old')));
  expect(state.current.imageUrl).toBe('https://signed/replacement');
});

it('renews a mounted private URL at its cache expiry and hides the expired source', async () => {
  jest.useFakeTimers();
  try {
    const renewal = pending();
    resolve.mockResolvedValueOnce({ ...result('https://signed/old'), expiresAt: Date.now() + 100 } as any)
      .mockReturnValueOnce(renewal.promise);
    const { result: state, unmount } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
    await act(async () => {});
    expect(state.current.imageUrl).toBe('https://signed/old');
    await act(async () => { jest.advanceTimersByTime(101); });
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(state.current.imageUrl).toBe('');
    await act(async () => renewal.finish(result('https://signed/new')));
    expect(state.current.imageUrl).toBe('https://signed/new');
    unmount();
  } finally { jest.useRealTimers(); }
});

it('retries the same media identity when connectivity returns', async () => {
  resolve.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ imageUrl: '', imageStatus: 'error', thumbnailStatus: 'missing' }).mockResolvedValueOnce(result('https://signed/recovered') as any);
  const { result: state, rerender } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
  await act(async () => {});
  expect(state.current.error).toBe(true);
  mockNetwork.isInternetReachable = false; rerender();
  await act(async () => {});
  expect(resolve).toHaveBeenLastCalledWith(expect.anything(), 'A', { cacheOnly: true });
  mockNetwork.isInternetReachable = true; rerender();
  await act(async () => {});
  expect(state.current.imageUrl).toBe('https://signed/recovered');
  expect(resolve).toHaveBeenCalledTimes(3);
});

it('hides an expired private URL offline without starting a network request', async () => {
  jest.useFakeTimers();
  try {
    resolve.mockResolvedValueOnce({ ...result('https://signed/old'), expiresAt: Date.now() + 100 } as any);
    const { result: state, rerender, unmount } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
    await act(async () => {});
    mockNetwork.isInternetReachable = false; rerender();
    await act(async () => { jest.advanceTimersByTime(101); });
    expect(state.current.imageUrl).toBe('');
    expect(resolve).toHaveBeenLastCalledWith(expect.anything(), 'A', { cacheOnly: true });
    unmount();
  } finally { jest.useRealTimers(); }
});


it('recovers a transient online signing failure with bounded backoff', async () => {
  jest.useFakeTimers();
  try {
    resolve.mockRejectedValueOnce(new Error('temporary')).mockResolvedValueOnce(result('https://signed/recovered') as any);
    const { result: state, unmount } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(1000); });
    expect(state.current.imageUrl).toBe('https://signed/recovered');
    expect(resolve).toHaveBeenCalledTimes(2);
    unmount();
  } finally { jest.useRealTimers(); }
});

it('stops after two automatic retries and permits an explicit retry', async () => {
  jest.useFakeTimers();
  try {
    resolve.mockRejectedValue(new Error('temporary'));
    const { result: state, unmount } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
    await act(async () => {});
    await act(async () => { jest.advanceTimersByTime(1000); });
    await act(async () => { jest.advanceTimersByTime(3000); });
    await act(async () => { jest.advanceTimersByTime(60000); });
    expect(resolve).toHaveBeenCalledTimes(3);
    resolve.mockResolvedValue(result('https://signed/recovered') as any);
    await act(async () => { state.current.retry(); });
    expect(state.current.imageUrl).toBe('https://signed/recovered');
    unmount();
  } finally { jest.useRealTimers(); }
});

it('asks once more for a painting in error when the session arrives, never for one already shown', async () => {
  jest.useFakeTimers();
  try {
    sessionReady = false;
    resolve.mockImplementation(async ({ imageUrl }) => {
      if (imageUrl === 'on-disk') return result('file:///cached/painting') as any;
      if (imageUrl === 'without-small-copy') return { ...result('file:///cached/original'), thumbnailStatus: 'error' } as any;
      if (!sessionReady) throw new Error('No session');
      return result('https://signed/painting') as any;
    });
    const requests = (imageUrl: string) => resolve.mock.calls.filter(([input]) => input.imageUrl === imageUrl).length;
    const { result: state, rerender, unmount } = renderHook(() => ({
      missing: useDreamMedia(dream('private')), shown: useDreamMedia(dream('on-disk')),
      original: useDreamMedia(dream('without-small-copy')),
    }), { wrapper });
    await act(async () => {});
    for (const wait of [1000, 3000, 60_000]) await act(async () => { jest.advanceTimersByTime(wait); });
    expect(state.current.missing.error).toBe(true);
    expect(requests('private')).toBe(3);
    const originalRequests = requests('without-small-copy');

    sessionReady = true; rerender();
    expect(state.current.original.imageUrl).toBe('file:///cached/original');
    await act(async () => {});
    expect(state.current.missing).toMatchObject({ imageUrl: 'https://signed/painting', error: false });
    expect(requests('private')).toBe(4);
    rerender();
    await act(async () => { jest.advanceTimersByTime(60_000); });
    expect(requests('private')).toBe(4);
    expect(requests('on-disk')).toBe(1);
    expect(requests('without-small-copy')).toBe(originalRequests);
    unmount();
  } finally { jest.useRealTimers(); }
});

it('cancels scheduled retries when offline or unmounted', async () => {
  jest.useFakeTimers();
  try {
    resolve.mockRejectedValue(new Error('temporary'));
    const { rerender, unmount } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
    await act(async () => {});
    mockNetwork.isInternetReachable = false; rerender();
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(resolve).toHaveBeenCalledTimes(2);
    mockNetwork.isInternetReachable = true; rerender();
    await act(async () => {});
    unmount();
    await act(async () => { jest.advanceTimersByTime(4000); });
    expect(resolve).toHaveBeenCalledTimes(3);
  } finally { jest.useRealTimers(); }
});


it('does not overflow a long guest expiry timer or hide unexpired media offline', async () => {
  jest.useFakeTimers();
  try {
    resolve.mockResolvedValueOnce({ ...result('https://signed/guest'), expiresAt: Date.now() + 365 * 86400000 } as any);
    const { result: state, rerender, unmount } = renderHook(() => useDreamMedia(dream('guest')), { wrapper });
    await act(async () => {});
    mockNetwork.isInternetReachable = false; rerender();
    await act(async () => { jest.advanceTimersByTime(2_147_483_648); });
    expect(state.current.imageUrl).toBe('https://signed/guest');
    expect(resolve).toHaveBeenLastCalledWith(expect.anything(), 'A', { cacheOnly: true });
    unmount();
  } finally { jest.useRealTimers(); }
});

jest.mock('@/shared/network/supabase', () => ({ supabase: { storage: { from: jest.fn() } } }));
jest.mock('@/shared/auth/guestSession', () => ({ getGuestMediaOwner: jest.fn() }));
it('reuses the warm process cache after unmount and an offline mount', async () => {
  const { createDreamMediaResolver } = jest.requireActual('@/apps/dreamer/features/journal/media/dreamMediaService');
  const sign = jest.fn(async (_bucket: string, paths: string[]) => ({
    data: paths.map(path => ({ path, signedUrl: `https://signed.test/${path}` })), error: null,
  }));
  const resolver = createDreamMediaResolver({ sign });
  resolver.setDreamMediaScope('A');
  resolve.mockImplementation(resolver.resolveDreamMedia);
  const source = dream('supabase-storage://dream-images/A/image');
  const first = renderHook(() => useDreamMedia(source), { wrapper });
  await act(async () => {});
  expect(first.result.current.imageUrl).toBe('https://signed.test/A/image');
  first.unmount();
  mockNetwork.isInternetReachable = false;
  const second = renderHook(() => useDreamMedia(source), { wrapper });
  await act(async () => {});
  expect(second.result.current.imageUrl).toBe('https://signed.test/A/image');
  expect(sign).toHaveBeenCalledTimes(1);
  second.unmount();
});

it('remounts a locally owned guest capability offline without signing', async () => {
  // The Expo jsdom setup does not expose a URL constructor.
  const originalURL = Object.getOwnPropertyDescriptor(globalThis, 'URL');
  Object.defineProperty(globalThis, 'URL', { configurable: true, writable: true, value: require('node:url').URL });
  try {
    const { createDreamMediaResolver } = jest.requireActual('@/apps/dreamer/features/journal/media/dreamMediaService');
    const sign = jest.fn();
    const resolver = createDreamMediaResolver({ sign, storageOrigin: 'https://project.test', guestOwner: async () => 'guest_device' });
    resolve.mockImplementation(resolver.resolveDreamMedia);
    const token = `h.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600, url: 'dream-images/guest_device/image' }))}.s`;
    const imageUrl = `https://project.test/storage/v1/object/sign/dream-images/guest_device/image?token=${token}`;
    const guestWrapper = ({ children }: { children: React.ReactNode }) => <AuthContext.Provider value={{ user: null } as any}>{children}</AuthContext.Provider>;
    const first = renderHook(() => useDreamMedia(dream(imageUrl)), { wrapper: guestWrapper });
    await act(async () => {});
    expect(first.result.current.imageUrl).toBe(imageUrl);
    first.unmount();
    mockNetwork.isInternetReachable = false;
    const second = renderHook(() => useDreamMedia(dream(imageUrl)), { wrapper: guestWrapper });
    await act(async () => {});
    expect(second.result.current.imageUrl).toBe(imageUrl);
    expect(sign).not.toHaveBeenCalled();
    second.unmount();
  } finally { if (originalURL) Object.defineProperty(globalThis, 'URL', originalURL); }
});

// The journal card and the dream's page read one stored file: damaged, it is damaged for both.
it.each([['a stored file', 'file:///cache/painting', true], ['a link', 'https://signed/painting', false]])(
  'marks %s as unreadable on retry: %s', async (_kind: string, imageUrl: string, marked: boolean) => {
    thumbnailFailures.setScope('A');
    resolve.mockResolvedValue({ ...result(imageUrl), imageCacheKey: 'painting' } as any);
    const { result: state } = renderHook(() => useDreamMedia(dream('private')), { wrapper });
    await act(async () => {});
    expect(thumbnailFailures.has('A', 'painting')).toBe(false);
    await act(async () => { state.current.retry(); });
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(thumbnailFailures.has('A', 'painting')).toBe(marked);
    thumbnailFailures.setScope(null);
  });
