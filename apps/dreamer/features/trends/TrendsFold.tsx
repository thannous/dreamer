import React, { useState } from 'react';
import { Text, View } from 'react-native';

import { JournalSeparator } from '@/apps/dreamer/features/journal/ui/JournalSeparator';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';

type Props = {
  id: 'nights' | 'weeks';
  title: string;
  ink: string;
  children: React.ReactNode;
};

/** Only mount the calendar and detailed readings when requested. */
export function TrendsFold({ id, title, ink, children }: Props) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View>
      <JournalSeparator testID={`trends.separator.${id}`} />
      <PressableScale testID={`trends.expand.${id}`} accessibilityRole="button"
        accessibilityState={{ expanded }} aria-expanded={expanded} onPress={() => setExpanded(value => !value)}
        className="min-h-[60px] flex-row items-center gap-3 py-4">
        <Text className="min-w-0 flex-1 font-display text-[23px] leading-[30px] text-ivory">{title}</Text>
        <IconSymbol name={expanded ? 'chevron.up' : 'chevron.down'} size={16} color={ink} />
      </PressableScale>
      {expanded ? <View className="gap-6 pb-5">{children}</View> : null}
    </View>
  );
}
