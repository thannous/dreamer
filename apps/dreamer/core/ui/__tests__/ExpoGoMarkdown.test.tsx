/* @jest-environment jsdom */
import React from 'react';
import { render } from '@testing-library/react';
import type { TextProps } from 'react-native';
import { MarkdownText } from '@/apps/dreamer/core/ui/MarkdownText';

jest.mock('react-native-enriched-markdown', () => require('@/scripts/metro-shims/expo-go-markdown'));
jest.mock('@/shared/i18n/useTranslation', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: {
  textPrimary: '#fff9ef', textOnAccentSurface: '#24160b', accentText: '#e8d4b8',
} }) }));
jest.mock('react-native', () => ({
  ...jest.requireActual('@/tests/react-native-stub'),
  Platform: { ...jest.requireActual('@/tests/react-native-stub').Platform, OS: 'android' },
  Text: (props: TextProps) => {
    mockText(props);
    return <span>{props.children}</span>;
  },
}));

const mockText = jest.fn((_props: TextProps) => {});
beforeEach(() => { mockText.mockClear(); });

it('retains the light symbol introduction over dark artwork and follows a different reading surface', () => {
  const typography = { fontSize: 17, lineHeight: 26 };
  const { rerender } = render(
    <MarkdownText style={[typography, { color: '#e6dff0' }]}>Un rêve d’eau.</MarkdownText>,
  );
  expect(mockText.mock.calls[0][0]).toMatchObject({
    style: { ...typography, color: '#e6dff0' }, selectable: true, allowFontScaling: true,
  });
  rerender(<MarkdownText style={{ color: '#2a1917' }}>Un rêve d’eau.</MarkdownText>);
  expect(mockText.mock.calls.at(-1)?.[0].style).toMatchObject({ color: '#2a1917' });
});

it('keeps emphasis and links readable in the journal and on a chat bubble', () => {
  const { container, rerender } = render(<MarkdownText>{'La **mer** et le *phare*.'}</MarkdownText>);
  expect(container.textContent).toBe('La mer et le phare.');
  expect(mockText.mock.calls.map(([props]) => props.style)).toEqual([
    expect.objectContaining({ color: '#fff9ef' }),
    expect.objectContaining({ color: '#fff9ef', fontFamily: expect.any(String) }),
    expect.objectContaining({ color: '#fff9ef', fontFamily: expect.any(String) }),
  ]);
  mockText.mockClear();
  rerender(<MarkdownText tone="onAccent">{'1. **Eau**\n2. [Mer](https://example.com)'}</MarkdownText>);
  expect(container.textContent).toBe('1. Eau\n2. Mer');
  for (const [props] of mockText.mock.calls) expect(props.style).toMatchObject({ color: '#24160b' });
  expect(mockText.mock.calls.at(-1)?.[0]).toMatchObject({ accessibilityRole: 'link', onPress: expect.any(Function) });
});
