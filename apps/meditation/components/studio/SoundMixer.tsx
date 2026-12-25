import { Image } from 'expo-image';
import React, { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { ArtworkGlassPanel, IconSymbol, Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Themes, type ThemeMode } from '@/constants/theme';
import { SOUND_IDS, type SoundMix, type WorldSoundAssetId } from '@/content/worldSounds';
import { useTranslation } from '@/context/LanguageContext';

const ART: Record<WorldSoundAssetId, string> = {
  rain: 'stress-storm', ocean: 'anxiety-wave', 'brown-noise': 'sleep-descent',
  aurora: 'dream-lucid', embers: 'gratitude-people', stream: 'stress-unclench',
  pines: 'focus-deep', meadow: 'stress-day-close', canopy: 'focus-morning',
  glass: 'focus-thread', mist: 'sleep-night-return', drift: 'sleep-body-scan',
  lullaby: 'sleep-quick-fall', temple: 'anxiety-evening', tidepool: 'gratitude-ordinary',
  'lake-shore': 'stress-shoulders', 'lake-night': 'dream-threshold',
};
type Layer = 'primary' | 'secondary';
type Props = { mix: SoundMix; onChange: (mix: SoundMix) => void; appearance: ThemeMode };

function Level({ name, layer, value, change }: {
  name: string; layer: Layer; value: number; change: (value: number) => void;
}) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const percent = Math.round(value * 100);
  const adjust = (next: number) => change(Math.max(0, Math.min(100, next)) / 100);
  return (
    <View className="flex-row items-center gap-3">
      <Pressable
        className="h-12 flex-1 justify-center"
        testID={`studio.level.${layer}`}
        accessibilityRole="adjustable"
        accessibilityLabel={t('studio.volume', { name })}
        accessibilityValue={{ min: 0, max: 100, now: percent, text: `${percent}%` }}
        accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={({ nativeEvent }) => adjust(percent + (nativeEvent.actionName === 'increment' ? 5 : -5))}
        onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)}
        onPress={({ nativeEvent }) => {
          if (width > 0) adjust(Math.round(nativeEvent.locationX / width * 20) * 5);
        }}>
        <View className="flex-row items-center justify-between" pointerEvents="none">
          {Array.from({ length: 41 }, (_, i) => (
            <View key={i} className="rounded-full bg-champagne"
              style={{ width: 3, flexShrink: 1, height: 6 + Math.abs(14 * Math.sin(i * 0.44) * Math.cos(i * 0.19)),
                opacity: percent && i * 2.5 <= percent ? 1 : 0.24 }} />
          ))}
        </View>
      </Pressable>
      <Text variant="caption" style={{ fontVariant: ['tabular-nums'] }}>{percent}%</Text>
    </View>
  );
}

export function SoundMixer({ mix, onChange, appearance }: Props) {
  const [expanded, setExpanded] = useState<Layer | null>(null);
  const { t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const colors = Themes[appearance];
  const label = (id: WorldSoundAssetId | null) => id ? t(`sound.${id}`) : t('studio.none');
  const cover = (id: WorldSoundAssetId | null) => id ? (
    <Image source={getSessionArtwork(ART[id], appearance)} accessible={false}
      style={{ height: 46, width: 46, borderRadius: 23 }} />
  ) : (
    <View className="items-center justify-center" style={{ height: 46, width: 46 }}>
      <IconSymbol name="speaker.slash.fill" size={22} color={colors.textSecondary} />
    </View>
  );

  return (
    <ArtworkGlassPanel appearance={appearance} contentStyle={{ paddingHorizontal: 16, paddingVertical: 8 }}>
      {(['primary', 'secondary'] as const).map(layer => {
        const id = mix[layer];
        const main = layer === 'primary';
        const title = t(main ? 'studio.main' : 'studio.layer');
        const open = layer === expanded;
        const levelKey = main ? 'primaryLevel' : 'secondaryLevel';
        const choices = main ? SOUND_IDS : [null, ...SOUND_IDS];
        return (
          <View key={layer} className={main ? '' : 'border-t border-hairline'}>
            <Pressable accessibilityRole="button" testID={`btn.studio.${layer}`}
              accessibilityLabel={`${title}, ${label(id)}`} accessibilityState={{ expanded: open }}
              className="flex-row items-center gap-3 pt-2 active:opacity-70"
              style={{ paddingBottom: id ? 0 : 10 }}
              onPress={() => setExpanded(open ? null : layer)}>
              {cover(id)}
              <View className="flex-1">
                <Text variant="caption" tone="muted">{title}</Text>
                <Text variant="h3">{label(id)}</Text>
              </View>
              <IconSymbol name={open ? 'chevron.up' : 'chevron.down'} size={20} color={colors.accentText} />
            </Pressable>
            {open ? (
              <View className="flex-row flex-wrap py-3">
                {choices.filter(sound => sound !== mix[main ? 'secondary' : 'primary']).map(sound => (
                  <Pressable key={sound ?? 'none'} testID={`btn.studio.sound.${sound ?? 'none'}`}
                    accessibilityRole="button" accessibilityState={{ selected: sound === id }}
                    accessibilityLabel={label(sound)}
                    className="items-center gap-1 rounded-xl p-2 active:opacity-70"
                    style={{ width: width / fontScale < 340 ? '50%' : '33.33%',
                      backgroundColor: id === sound ? colors.backgroundRaised : undefined }}
                    onPress={() => {
                      onChange({ ...mix, [layer]: sound });
                      setExpanded(null);
                    }}>
                    {cover(sound)}
                    <Text variant="caption" tone={sound === id ? 'accent' : 'default'}
                      className="text-center">{label(sound)}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {id ? <Level name={label(id)} layer={layer} value={mix[levelKey]}
              change={level => onChange({ ...mix, [levelKey]: level })} /> : null}
          </View>
        );
      })}
    </ArtworkGlassPanel>
  );
}
