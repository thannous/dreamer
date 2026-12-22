import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useTheme } from '@/shared/design/ThemeContext';
import { IconSymbol } from '@/shared/ui/icon-symbol';

/** Keep the selected value readable at every text size. Only show alternatives on demand. */
export function MetadataChoice({ field, label, options, value, onChange, display, disabled = false }: {
  field: 'type' | 'theme';
  label: string;
  options: readonly string[];
  value: string;
  onChange: (choice: string) => void;
  display: (choice: string) => string;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  const [expanded, setExpanded] = useState(!value);
  return (
    <View className="border-b border-line">
      <Pressable testID={'btn.dreamDetail.' + field}
        accessibilityRole="button" accessibilityState={{ expanded, disabled }} aria-expanded={expanded} disabled={disabled}
        onPress={() => setExpanded(open => !open)}
        className="min-h-12 flex-row items-center gap-3 py-2.5">
        <IconSymbol name={field === 'type' ? 'moon.stars.fill' : 'paintpalette'} size={18} color={colors.accentText} />
        <View className="flex-1 flex-row flex-wrap items-baseline gap-x-2 gap-y-1">
          <Text className="max-w-full font-sans-medium text-[14px] text-ivory-muted">{label}</Text>
          {value ? <Text className="max-w-full font-sans-medium text-[15px] text-ivory">{display(value)}</Text> : null}
        </View>
        <IconSymbol name={expanded ? 'chevron.up' : 'chevron.down'} size={16} color={colors.accentText} />
      </Pressable>
      {expanded ? (
        <View className="flex-row flex-wrap gap-2 pb-3">
          {options.map(choice => {
            const selected = choice === value;
            return (
              <Pressable key={choice} testID={'chip.' + field + '.' + choice}
                accessibilityRole="button" accessibilityState={{ selected, disabled }} disabled={disabled}
                onPress={() => { onChange(choice); setExpanded(false); }}
                className={'min-h-11 max-w-full justify-center rounded-[20px] border px-3 py-1.5 '
                  + (selected ? 'border-champagne-soft bg-champagne' : 'border-line')}>
                <Text className={selected ? 'font-sans-bold text-[14px] text-on-champagne' : 'font-sans-medium text-[14px] text-ivory'}>
                  {display(choice)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}
