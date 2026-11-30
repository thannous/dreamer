import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { AnalysisNoticeSheet } from '../JournalDetailSheets';

jest.mock('@/shared/ui/StandardBottomSheet', () => ({ StandardBottomSheet: () => null }));
jest.mock('@/shared/ui/motion', () => ({ PressableScale: require('react-native').Pressable }));
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/ui/BottomSheet', () => ({ BottomSheet: ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null }));
jest.mock('@/shared/design/noctaliaDesign', () => ({ getNoctaliaDesignTokens: () => ({
  status: { success: {}, warning: {}, danger: {} }, surface: {}, text: {}, accent: {},
}) }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {}, mode: 'dark', shadows: { xl: {} } }) }));
jest.mock('@/shared/ui/BottomSheetActions', () => ({
  BottomSheetActions: ({ children }: { children: React.ReactNode }) => children,
  BottomSheetPrimaryAction: ({ label, onPress }: { label: string; onPress: () => void }) => {
    const { Pressable, Text } = require('react-native');
    return <Pressable accessibilityRole="button" onPress={onPress}><Text>{label}</Text></Pressable>;
  },
}));

it('shows the unavailable message and an actionable Retry instead of an empty notice', async () => {
  const retry = jest.fn();
  const message = 'Le service d’analyse est momentanément indisponible.';
  const view = await render(<AnalysisNoticeSheet visible onClose={jest.fn()} onRetry={retry}
    notice={{ title: 'Analyse', message, tone: 'error', retryable: true }} />);
  expect(view.getByText(message)).toBeTruthy();
  await fireEvent.press(view.getByText('error.try_again'));
  expect(retry).toHaveBeenCalledTimes(1);
});
