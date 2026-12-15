import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScopedTheme } from 'uniwind';

import { Button, Text } from '@/components/ui';
import { OnboardingScrim, Themes, type ThemeMode } from '@/constants/theme';
import type { SoundMix } from '@/content/worldSounds';
import { useTranslation } from '@/context/LanguageContext';
import { isSilentMix } from '@/lib/soundMix';

import { SoundMixer } from './SoundMixer';

export function MixEditor({ initial, appearance, close, apply }: {
  initial: SoundMix; appearance: ThemeMode; close: () => void; apply: (mix: SoundMix) => void;
}) {
  const { t } = useTranslation();
  const [mix, setMix] = useState(initial);
  return (
    <Modal visible animationType="fade" transparent onRequestClose={close}>
      <ScopedTheme theme={appearance}>
        <View className="flex-1 justify-end" style={{ backgroundColor: OnboardingScrim.experience }}>
          <SafeAreaView edges={['bottom']} accessibilityViewIsModal testID="player.mix"
            style={{ backgroundColor: Themes[appearance].background, maxHeight: '90%', width: '100%',
              alignSelf: 'center', maxWidth: 448, borderTopLeftRadius: 28, borderTopRightRadius: 28 }}>
            <View className="flex-row items-center justify-between gap-3 px-gutter py-2">
              <Text variant="h2" className="flex-1">{t('studio.mix')}</Text>
              <Pressable testID="btn.mix.close" accessibilityRole="button"
                className="min-h-12 justify-center" onPress={close}>
                <Text variant="label" tone="accent">{t('studio.close')}</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerClassName="px-gutter">
              <SoundMixer appearance={appearance} mix={mix} onChange={setMix} />
              {isSilentMix(mix) ? <Text variant="bodySm" className="pt-2 text-center">{t('studio.silence')}</Text> : null}
            </ScrollView>
            <View className="px-gutter py-4">
              <Button testID="btn.mix.apply" label={t('studio.apply')} onPress={() => apply(mix)} />
            </View>
          </SafeAreaView>
        </View>
      </ScopedTheme>
    </Modal>
  );
}
