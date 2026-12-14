/* @jest-environment jsdom */

import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { AppState, type AppStateStatus } from 'react-native';
import { fetchJSONWithSession } from '@/apps/dreamer/core/lib/apiSession';
import { usePrintEditions } from '../printEdition';
import type { PrintDesign } from '../monthlyPrint';

jest.mock('@/shared/network/config', () => ({ getApiBaseUrl: () => 'https://example.invalid' }));
jest.mock('@/shared/platform/env', () => ({ isMockModeEnabled: () => false }));
jest.mock('@/apps/dreamer/core/lib/aiConsent', () => ({
  requestAiConsent: async () => true, hasAiConsent: async () => true,
}));
jest.mock('@/apps/dreamer/core/lib/apiSession', () => ({ fetchJSONWithSession: jest.fn() }));

const request = jest.mocked(fetchJSONWithSession);
const minute = 60_000;
let change: (state: AppStateStatus) => void;

beforeEach(() => {
  jest.useFakeTimers();
  request.mockReset().mockResolvedValueOnce({ images: { 9: 'first' } });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_event: 'change', listener: typeof change) => {
    change = listener;
    return { remove: jest.fn() };
  });
});

afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

async function openGallery() {
  const view = renderHook(() => usePrintEditions('owner', 2026, String));
  await act(async () => {});
  expect(view.result.current.images[9]).toBe('first');
  return view;
}

const advance = (minutes: number) => act(async () => { await jest.advanceTimersByTimeAsync(minutes * minute); });

describe('signed monthly editions', () => {
  it('renews the entire year before expiry, retries a failed read and stops on unmount', async () => {
    request.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ images: { 9: 'second', 8: 'august' } });
    const { result, unmount } = await openGallery();
    await advance(54);
    expect(request).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(request).toHaveBeenCalledTimes(2);
    expect(result.current.images[9]).toBe('first');
    await advance(1);
    expect(result.current.images).toEqual({ 9: 'second', 8: 'august' });
    unmount();
    await advance(60);
    expect(request).toHaveBeenCalledTimes(3);
    for (const [, options] of request.mock.calls) {
      expect(options.body).toEqual({ monthlyPrint: { owner: 'owner', year: 2026, action: 'gallery' } });
    }
  });

  it('checks the deadline when returning from the background without duplicating requests', async () => {
    request.mockResolvedValueOnce({ images: { 9: 'renewed' } });
    const { result } = await openGallery();
    act(() => change('background'));
    await advance(65);
    expect(request).toHaveBeenCalledTimes(1);
    await act(async () => { change('active'); change('active'); });
    expect(result.current.images[9]).toBe('renewed');
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('discards a late renewal when a new edition has been saved', async () => {
    let finish!: (data: unknown) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
      .mockResolvedValueOnce({ images: { 9: 'saved', 8: 'new' } });
    const { result } = await openGallery();
    await advance(55);
    await act(async () => result.current.create(new Date(2026, 7, 1).getTime(), {} as PrintDesign));
    expect(request.mock.calls[1][1].signal?.aborted).toBe(true);
    await act(async () => finish({ images: { 9: 'late' } }));
    expect(result.current.images).toEqual({ 9: 'saved', 8: 'new' });
  });
});
