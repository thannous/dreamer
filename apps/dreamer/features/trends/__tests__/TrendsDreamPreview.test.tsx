// A generated painting is one stored file: damaged, it left the preview without a picture while
// the server still had one. The web journeys cannot see the native disk cache.
import React from 'react';
import { Platform } from 'react-native';
import { act, render, screen } from '@testing-library/react-native-legacy';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';

process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://project.test';
let mockOnline = true;
let mockImage: { source: { uri: string; cacheKey?: string }; onError: () => void };
const mockSigned = 'https://project.test/signed';
jest.mock('expo-image', () => ({
  Image: Object.assign((props: typeof mockImage) => { mockImage = props; return null; }, {
    // The phone holds the shared entry only, not the one the page used to keep.
    getCachePathAsync: async (key: string) => (key.includes('"thumbnail"') ? '/cache/painting' : null),
  }),
}));
jest.mock('@/shared/network/supabase', () => ({
  supabase: { storage: { from: () => ({
    createSignedUrls: async (paths: string[]) => ({ data: paths.map((path) => ({ path, signedUrl: mockSigned })), error: null }),
  }) } },
}));
jest.mock('@/shared/auth/guestSession', () => ({ getGuestMediaOwner: async () => null }));
jest.mock('@/shared/auth/AuthContext', () => ({ AuthContext: require('react').createContext({ user: { id: 'user-1' } }) }));
jest.mock('@/apps/dreamer/core/hooks/useNetworkOnline', () => ({ useNetworkOnline: () => mockOnline }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/apps/dreamer/core/hooks/useLocaleFormatting', () => ({ useLocaleFormatting: () => ({ formatDate: String, formatDreamDate: String }) }));
jest.mock('@/shared/ui/StandardBottomSheet', () => ({ StandardBottomSheet: ({ children }: any) => children }));
jest.mock('@/apps/dreamer/features/journal/ui/JournalPaper', () => ({ JournalPaper: () => null }));

const { TrendsDreamPreview } = require('../TrendsDreamPreview') as typeof import('../TrendsDreamPreview');
const { setDreamMediaScope } = require('@/apps/dreamer/features/journal/media/dreamMediaService');
const painting = 'supabase-storage://dream-images/user-1/painting.png';
const dream = { id: 1, title: 'A lagoon', transcript: 'The tide rose.', chatHistory: [], theme: 'calm', dreamType: 'Symbolic Dream',
  imageUrl: painting, thumbnailUrl: painting, imageUpdatedAt: 7 } as unknown as DreamAnalysis;
const seal = () => screen.queryByTestId('trends.preview.seal', { includeHiddenElements: true });
const open = async () => {
  render(<TrendsDreamPreview dreams={[dream]} onClose={() => {}} onOpenDream={() => {}} />);
  await act(async () => {});
};

const platform = Platform.OS;
beforeEach(() => { Platform.OS = 'android'; setDreamMediaScope(null); setDreamMediaScope('user-1'); });
afterEach(() => { mockOnline = true; Platform.OS = platform; });

it('fetches the painting anew when its stored file cannot be read', async () => {
  await open();
  const { uri, cacheKey } = mockImage.source;
  expect(uri).toBe('file:///cache/painting');
  await act(async () => mockImage.onError());
  // Under the same entry: the new download replaces the damaged one for the card and the page too.
  expect(mockImage.source).toEqual({ uri: `${mockSigned}?v=7`, cacheKey });
  expect(seal()).toBeNull();
});

it('shows the seal offline, without trying the same file for ever', async () => {
  mockOnline = false;
  await open();
  await act(async () => mockImage.onError());
  expect(seal()).toBeTruthy();
});
