import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { SoundMixer } from '@/components/studio/SoundMixer';
import { BackLink, Button, Chip, IconSymbol, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Themes, NightTheme, OnboardingScrim } from '@/constants/theme';
import { TIMER_MAX_MINUTES } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { usePlayerState } from '@/context/PlayerContext';
import { useWorld } from '@/context/WorldContext';
import { useMixPreview } from '@/hooks/useMixPreview';
import { encodeMix, initialMix, isSilentMix } from '@/lib/soundMix';

export default function StudioScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { world } = useWorld();
  const colors = Themes[world.appearance];
  const [minutes, setMinutes] = useState(10);
  const [mix, setMix] = useState(() => initialMix(world.id));
  const { status } = usePlayerState();
  const busy = status === 'playing' || status === 'loading';
  const preview = useMixPreview(world.id, mix, busy);
  const silent = isSilentMix(mix);

  const step = (delta: number) => {
    const next = minutes + delta;
    const disabled = next < 1 || next > TIMER_MAX_MINUTES;
    return (
      <Pressable testID={delta > 0 ? 'btn.studio.more' : 'btn.studio.less'}
        accessibilityLabel={t(delta > 0 ? 'studio.more' : 'studio.less')}
        accessibilityRole="button" disabled={disabled} accessibilityState={{ disabled }}
        className="h-12 w-12 items-center justify-center rounded-full border border-hairline bg-ink-card active:opacity-70"
        style={{ opacity: disabled ? 0.3 : 1 }} onPress={() => setMinutes(next)}>
        <IconSymbol name={delta > 0 ? 'plus' : 'minus'} color={colors.accentText} size={20} />
      </Pressable>
    );
  };

  return (
    <WorldScene world={world} artwork="trainer" quietGround>
      <BackLink label={t('common.back')} fallbackHref="/(drawer)/(tabs)"
        iconColor={colors.accentText} className="self-start px-gutter py-2" />
      <ScrollView testID="screen.studio" contentContainerClassName="grow justify-center px-gutter py-2">
        <View className="w-full max-w-md gap-3 self-center">
          <Text variant="h2" accessibilityRole="header" className="text-center">{t('studio.timer')}</Text>
          <View className="flex-row items-center justify-evenly">
            {step(-1)}
            <View className="aspect-square w-[49%] max-w-48 items-center justify-center overflow-hidden rounded-full border border-hairline">
              <Image accessible={false} style={StyleSheet.absoluteFill} source={getSessionArtwork('free-10')} />
              <View style={[StyleSheet.absoluteFill, { backgroundColor: OnboardingScrim.experience }]} />
              <Text testID="studio.minutes" variant="hero" tone="inherit" maxFontSizeMultiplier={1.2}
                accessibilityLabel={t('common.minutes', { count: minutes })} accessibilityLiveRegion="polite"
                style={{ color: NightTheme.textPrimary, fontVariant: ['tabular-nums'] }}>{minutes}</Text>
              <Text variant="caption" tone="inherit" style={{ color: NightTheme.textPrimary }}>min</Text>
            </View>
            {step(1)}
          </View>
          <View className="flex-row flex-wrap justify-center gap-3 py-1">
            {[1, 5, 10, 20, 30, 60].map(value => (
              <Chip compact key={value} label={String(value)} selected={minutes === value}
                testID={`btn.studio.minutes.${value}`} accessibilityLabel={t('common.minutes', { count: value })}
                onPress={() => setMinutes(value)} />
            ))}
          </View>
          <SoundMixer mix={mix} appearance={world.appearance} onChange={setMix} />
          {silent || busy ? (
            <Text variant="bodySm" className="text-center">{t(silent ? 'studio.silence' : 'studio.busy')}</Text>
          ) : (
            <Pressable className="min-h-12 flex-row items-center justify-center gap-2 active:opacity-70"
              accessibilityRole="button" testID="btn.studio.preview" onPress={preview.toggle}>
              <IconSymbol name={preview.active ? 'pause.fill' : 'play.fill'} size={18} color={colors.accentText} />
              <Text variant="label" tone="accent">{t(preview.active ? 'studio.stop' : 'studio.listen')}</Text>
            </Pressable>
          )}
          {preview.failed ? <Text variant="bodySm" accessibilityRole="alert">{t('player.unavailable.title')}</Text> : null}
        </View>
      </ScrollView>
      <View className="w-full max-w-md self-center px-gutter py-3">
        <Button testID="btn.studio.start" luminous label={t('studio.start')} onPress={() => {
          preview.stop();
          router.push(`/player/free-${minutes}?worldId=${world.id}&intent=start&mix=${encodeMix(mix)}`);
        }} />
      </View>
    </WorldScene>
  );
}
