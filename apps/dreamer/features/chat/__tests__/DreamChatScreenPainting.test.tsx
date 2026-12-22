// The conversation shows the painting the dream's page and card already keep. Asked for under
// another name it is downloaded again, which no journey sees: the picture looks the same.
import React from 'react';
import { act, render } from '@testing-library/react-native-legacy';
import { beforeEach, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { DreamChatScreen } from '../DreamChatScreen';

const mockPainting = 'supabase-storage://dream-images/user-1/painting.png';
const mockDream = { id: 42, title: 'A lagoon', transcript: 'The tide rose.', interpretation: '', shareableQuote: '', dreamType: 'Symbolic Dream',
  imageUrl: mockPainting, thumbnailUrl: mockPainting, imageUpdatedAt: 7, explorationStartedAt: 1,
  chatHistory: [{ id: 'a', role: 'model', text: 'Hello', createdAt: 1 }] } as unknown as DreamAnalysis;
let mockWindow = { width: 390, height: 844, scale: 1, fontScale: 1 };
let mockImages: { source: unknown; cachePolicy: string }[] = [];
jest.mock('expo-image', () => ({ Image: (props: (typeof mockImages)[number]) => { mockImages.push(props); return null; } }));
jest.mock('@/apps/dreamer/core/dream/images', () => require('@/tests/android-pictures-stub'));
jest.mock('@/apps/dreamer/features/journal/media/useDreamMedia', () => ({
  useDreamMedia: () => ({ accessScope: 'user-1', loading: false, error: false, imageUrl: 'file:///cache/painting', imageCacheKey: 'painting|7' }),
}));
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsData: () => ({ dreams: [mockDream] }), useDreamsActions: () => ({ updateDream: async () => {} }),
}));
jest.mock('@/apps/dreamer/features/chat/useDreamChatSend', () => ({ useDreamChatSend: () => ({ isSending: false, send: async () => {} }) }));
jest.mock('@/apps/dreamer/features/chat/ui/MessagesList', () => ({
  MessagesList: ({ ListHeaderComponent }: any) => ListHeaderComponent, LoadingIndicator: () => null,
}));
jest.mock('@/apps/dreamer/features/chat/ui/ChatComposer', () => ({ ChatComposer: () => null }));
jest.mock('@/apps/dreamer/features/chat/ui/Exploration360Panel', () => ({ Exploration360Panel: () => null }));
jest.mock('@/apps/dreamer/features/chat/ui/ReplyChoices', () => ({ ReplyChoices: () => null }));
jest.mock('@/apps/dreamer/features/journal/ui/SignInToOpenDream', () => ({ SignInToOpenDream: () => null }));
jest.mock('@/apps/dreamer/core/ui/ArtworkStatusBar', () => ({ ArtworkStatusBar: () => null }));
jest.mock('@/shared/ui/DreamerBackground', () => ({ DreamerArtworkWindow: () => null }));
jest.mock('@/apps/dreamer/core/ui/GlassCard', () => ({ FlatGlassCard: () => null }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/apps/dreamer/features/quota/useQuota', () => {
  const quota = { quotaStatus: null, canExplore: async () => true, canChat: async () => true, tier: 'free' };
  return { useQuota: () => quota };
});
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: { id: 'user-1' } }) }));
jest.mock('@/shared/i18n/LanguageContext', () => ({ useLanguage: () => ({ language: 'en' }) }));
jest.mock('@/shared/i18n/useTranslation', () => {
  const translation = { t: (key: string) => key, currentLang: 'en' };
  return { useTranslation: () => translation };
});
jest.mock('@/shared/design/ThemeContext', () => {
  const { DarkTheme } = require('@/shared/design/journalTheme');
  const theme = { mode: 'dark', ambience: 'dark', colors: DarkTheme, shadows: { sm: {}, md: {}, lg: {}, xl: {} } };
  return { useTheme: () => theme };
});
jest.mock('@/shared/design/ContentWindowContext', () => ({ useContentWindow: () => mockWindow }));
jest.mock('react-native-gesture-handler', () => ({ Pressable: () => null }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('expo-network', () => ({ useNetworkState: () => ({ isConnected: true }) }));
jest.mock('expo-router', () => ({ router: {}, useIsFocused: () => true, useLocalSearchParams: () => ({ id: '42' }) }));

beforeEach(() => { mockImages = []; });

it.each([
  ['a phone, above the conversation and in its bar', 390, 844],
  ['two facing pages, on the left-hand page', 1200, 800],
])('reads the stored painting on %s, without saving it again on Android', async (_place: string, width: number, height: number) => {
  mockWindow = { ...mockWindow, width, height };
  render(<DreamChatScreen />);
  await act(async () => {});
  const paintings = new Set(mockImages.map(({ source, cachePolicy }) => JSON.stringify([source, cachePolicy])));
  expect([...paintings]).toEqual([JSON.stringify([{ uri: 'file:///cache/painting', cacheKey: 'painting|7' }, 'memory'])]);
});
