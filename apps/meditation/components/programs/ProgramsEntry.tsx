import { useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { ArtworkGlassPanel, IconSymbol, Text } from '@/components/ui';
import { Themes } from '@/constants/theme';
import { PROGRAM_COPY, PROGRAM_IDS, PROGRAM_LENGTH } from '@/content/programs';
import { useTranslation } from '@/context/LanguageContext';
import { useWorld } from '@/context/WorldContext';
import { usePrograms } from '@/hooks/usePrograms';

import { ProgramCover } from './ProgramCover';

export function ProgramsEntry() {
  const router = useRouter();
  const { language } = useTranslation();
  const copy = PROGRAM_COPY[language];
  const { data } = usePrograms();
  const { presentationWorld: { appearance } } = useWorld();
  const { fontScale, width } = useWindowDimensions();
  const narrow = width / fontScale < 280;
  const { active, dates } = data;
  const count = active ? dates[active]?.length ?? 0 : 0;
  const subtitle = active ? `${copy.titles[active]} · ${count}/${PROGRAM_LENGTH}` : copy.duration;

  return (
    <Pressable
      className="w-full max-w-md self-center active:opacity-80"
      testID="btn.programs.open"
      accessibilityRole="button"
      accessibilityLabel={`${copy.collection}. ${subtitle}`}
      onPress={() => router.push('/programs')}>
      <ArtworkGlassPanel appearance={appearance} contentStyle={{ padding: 14 }}>
        <View className={narrow ? 'gap-2' : 'flex-row items-center gap-4'}>
          <View className="flex-row items-end">
            {active ? (
              <ProgramCover id={active} appearance={appearance} size={48} index={count} />
            ) : PROGRAM_IDS.map((id, i) => (
              <View key={id} style={{ marginLeft: i ? -9 : 0 }}>
                <ProgramCover id={id} appearance={appearance} size={i === 1 ? 42 : 34} />
              </View>
            ))}
          </View>
          <View className={narrow ? 'flex-row items-center gap-2' : 'flex-1 flex-row items-center gap-2'}>
            <View className="flex-1 gap-1">
              <Text variant="h3">{copy.collection}</Text>
              <Text variant="bodySm">{subtitle}</Text>
            </View>
            <IconSymbol name="chevron.right" color={Themes[appearance].accentText} size={20} />
          </View>
        </View>
      </ArtworkGlassPanel>
    </Pressable>
  );
}
