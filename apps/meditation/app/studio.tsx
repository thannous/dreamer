import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';

import { PaintedPage } from '@/components/page';
import { SoundMixer } from '@/components/studio/SoundMixer';
import { Button, Chip, IconSymbol, Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Themes } from '@/constants/theme';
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
    <PaintedPage world={world} testID="screen.studio" title={t('studio.timer')}
      painting={getSessionArtwork('free-10')} paintingPosition={{ top: '12%', left: '50%' }}
      contentClassName="gap-4"
      footer={(
        <Button testID="btn.studio.start" arrow label={t('studio.start')} onPress={() => {
          preview.stop();
          router.push(`/player/free-${minutes}?worldId=${world.id}&intent=start&mix=${encodeMix(mix)}`);
        }} />
      )}>
      <View className="flex-row items-center justify-evenly">
        {step(-1)}
        <View className="aspect-square w-[42%] max-w-44 items-center justify-center rounded-full border border-hairline">
          <Text testID="studio.minutes" variant="saga" maxFontSizeMultiplier={1.2}
            accessibilityLabel={t('common.minutes', { count: minutes })} accessibilityLiveRegion="polite"
            style={{ fontVariant: ['tabular-nums'] }}>{minutes}</Text>
          <Text variant="caption" tone="muted">min</Text>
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
    </PaintedPage>
  );
}
