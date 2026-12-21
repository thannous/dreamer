import React, { forwardRef, memo, useCallback, useMemo, useRef, useState } from 'react';
import { Platform, TextInput, View, useWindowDimensions, type TextStyle, type TextInputInstance } from 'react-native';

import { PressableScale } from '@/shared/ui/motion';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { TypeScale } from '@/shared/design/typeScale';
import { useTranslation } from '@/shared/i18n/useTranslation';

interface SearchBarProps {
  autoFocus?: boolean;
  /** A full-size search target that opens in place without replacing its TextInput. */
  compactIconColor?: string;
  onFocusChange?: (focused: boolean) => void;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  testID?: string;
  inputTestID?: string;
}

type WebTextInputStyle = TextStyle & {
  outlineColor?: string;
  outlineWidth?: number;
};

/**
 * Values `className` cannot reach: `borderCurve` is a React Native-only property and the
 * web outline reset is a DOM concern. Both stay as style objects.
 */
const CONTINUOUS_CORNERS = { borderCurve: 'continuous' } as const;

const webInputFocusResetStyle: WebTextInputStyle | null = Platform.OS === 'web'
  ? {
      outlineColor: 'transparent',
      outlineWidth: 0,
    }
  : null;

export function sanitizeSearchQuery(text: string) {
  return text.replace(/[\n\r]+/g, ' ');
}

export function searchBarLayout(fontScale: number) {
  const scale = Number.isFinite(fontScale) ? Math.min(1.3, Math.max(1, fontScale)) : 1;
  const inputMinHeight = Math.round(20 * scale);
  const verticalPadding = Math.max(8, Math.round(8 * scale));
  return {
    inputMinHeight,
    verticalPadding,
    minHeight: Math.max(44, inputMinHeight + 2 * verticalPadding),
  };
}

export const SearchBar = memo(forwardRef<TextInputInstance, SearchBarProps>(function SearchBar({
  autoFocus = false,
  compactIconColor,
  onFocusChange,
  value,
  onChangeText,
  placeholder,
  testID,
  inputTestID,
}: SearchBarProps, forwardedRef) {
  const { colors, mode } = useTheme();
  const { t } = useTranslation();
  const noctalia = getNoctaliaDesignTokens(colors, mode);
  const inputRef = useRef<TextInputInstance>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { fontScale } = useWindowDimensions();
  const { minHeight, inputMinHeight, verticalPadding } = useMemo(
    () => searchBarLayout(fontScale),
    [fontScale],
  );
  const handleChangeText = useCallback((text: string) => {
    onChangeText(sanitizeSearchQuery(text));
  }, [onChangeText]);
  const setInputRef = useCallback((node: TextInputInstance | null) => {
    inputRef.current = node;
    if (typeof forwardedRef === 'function') {
      forwardedRef(node);
      return;
    }
    if (forwardedRef) {
      forwardedRef.current = node;
    }
  }, [forwardedRef]);

  const compact = !!compactIconColor && !value && !isFocused;
  return (
    <View
      // Always see-through: the page's painting stays visible behind the search, focused or not.
      className={compact ? 'h-11 w-11 items-center justify-center' : `min-h-11 flex-row items-center gap-2 overflow-visible rounded-md bg-transparent px-4 ${
        isFocused ? 'border-[1.5px] border-champagne' : 'border border-line'
      }`}
      style={compact ? undefined : [CONTINUOUS_CORNERS, { minHeight, paddingVertical: verticalPadding }]}
      testID={testID}
    >
      <View pointerEvents="none">
        <IconSymbol name="magnifyingglass" size={compact ? 21 : 18}
          color={compact ? compactIconColor : noctalia.text.tertiary} />
      </View>
      <TextInput
        ref={setInputRef}
        value={value}
        onChangeText={handleChangeText}
        placeholder={placeholder}
        placeholderTextColor={compact ? 'transparent' : noctalia.text.tertiary}
        className="min-w-0 flex-1 py-0 font-sans text-body leading-5 text-ivory"
        style={[
          webInputFocusResetStyle,
          {
            minHeight: inputMinHeight,
            fontSize: TypeScale.body.fontSize * Math.min(1.3, Math.max(1, fontScale)),
            // A single-line field keeps the 20 px line searchBarLayout reserves for it.
            lineHeight: 20 * Math.min(1.3, Math.max(1, fontScale)),
            paddingVertical: 0,
            includeFontPadding: false,
          },
          compact && { position: 'absolute', width: 44, height: 44, top: 0, left: 0 },
        ]}
        testID={inputTestID}
        accessibilityLabel={placeholder}
        allowFontScaling={false}
        textAlignVertical="center"
        underlineColorAndroid="transparent"
        autoFocus={autoFocus}
        returnKeyType="search"
        showSoftInputOnFocus
        autoCapitalize="none"
        autoCorrect={false}
        onFocus={() => { setIsFocused(true); onFocusChange?.(true); }}
        onBlur={() => { setIsFocused(false); onFocusChange?.(false); }}
      />
      {value.length > 0 && (
        <PressableScale
          onPress={() => {
            onChangeText('');
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
          accessibilityRole="button"
          accessibilityLabel={t('common.clear')}
          hitSlop={8}
        >
          <IconSymbol
            name="xmark.circle.fill"
            size={18}
            color={noctalia.text.tertiary}
          />
        </PressableScale>
      )}
    </View>
  );
}));
