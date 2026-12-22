/* @jest-environment jsdom */
// What a dream's page opens on, before its original is resolved. The web journeys see the page
// only once its picture is there, so a first frame without the painting passes them.
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { getCardPictureKey, rememberCardPicture } from '../../cardPictures';
import { thumbnailFailures } from '../thumbnailFailureCache';
import { useDreamCoverPlaceholder } from '../useDreamCoverPlaceholder';

const mockResolved = { imageUrl: '', thumbnailUrl: 'file:///cache/painting', thumbnailCacheKey: 'painting|7', imageCacheKey: undefined };
const mockUseDreamMedia = jest.fn((dream: unknown, _options: unknown) => (
  { accessScope: null, ...(dream ? mockResolved : { imageUrl: '' }) }));
jest.mock('../useDreamMedia', () => ({
  useDreamMedia: (dream: unknown, options: unknown) => mockUseDreamMedia(dream, options),
}));

const PAINTING = 'supabase-storage://dream-images/user-1/painting.png';
const dreamOf = (overrides: Partial<DreamAnalysis> = {}) => ({
  id: 1, transcript: '', title: '', interpretation: '', shareableQuote: '', dreamType: 'Symbolic Dream',
  chatHistory: [], imageUrl: PAINTING, thumbnailUrl: PAINTING, imageUpdatedAt: 7, ...overrides,
}) as DreamAnalysis;
const placeholderOf = (dream: DreamAnalysis) => renderHook(() => useDreamCoverPlaceholder(dream)).result.current;

beforeEach(() => { thumbnailFailures.setScope(null); mockUseDreamMedia.mockClear(); });
afterEach(() => { cleanup(); thumbnailFailures.clear(); });

it('opens on the file the journal card shows, even when it is also the original', () => {
  expect(placeholderOf(dreamOf())).toEqual({ uri: 'file:///cache/painting', cacheKey: 'painting|7' });
  expect(mockUseDreamMedia).toHaveBeenLastCalledWith(expect.anything(), { variant: 'thumbnail' });
});

it('prefers the exact picture a card has just shown', () => {
  const dream = dreamOf({ clientRequestId: 'seen' });
  const seen = { uri: 'https://signed/painting?v=7', cacheKey: 'painting|7' };
  rememberCardPicture(getCardPictureKey(null, dream), seen);
  expect(placeholderOf(dream)).toBe(seen);
});

it('never opens on an upload\'s squeezed square, nor resolves it twice', () => {
  const upload = dreamOf({ thumbnailUrl: 'supabase-storage://dream-images/user-1/painting-thumb.jpg' });
  expect(placeholderOf(upload)).toBeNull();
  expect(mockUseDreamMedia).toHaveBeenLastCalledWith(null, expect.anything());
});

it('leaves the page to its original after the card\'s picture failed to load', () => {
  thumbnailFailures.record(null, 'painting|7');
  expect(placeholderOf(dreamOf())).toBeNull();
});
