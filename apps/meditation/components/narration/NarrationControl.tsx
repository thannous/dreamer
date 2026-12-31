import { useIsFocused } from 'expo-router';
import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScopedTheme } from 'uniwind';

import { Fading, IconSymbol, Text } from '@/components/ui';
import { isGuidedSession, NARRATIONS } from '@/content/narration';
import type { NarrationId } from '@/content/narration.types';
import { useTranslation } from '@/context/LanguageContext';
import { usePlayerState } from '@/context/PlayerContext';
import { useTheme } from '@/context/ThemeContext';
import { useNarration } from '@/hooks/useNarration';
import type { AppLanguage } from '@/lib/types';

type Props = {
  sessionId: string;
  hidden?: boolean;
  /** Only the words stay: the controls around them have left. */
  quiet?: boolean;
  /** Said by the place before the practice speaks. A voice already on starts with the practice. */
  arrival?: React.ReactNode;
};

export function NarrationControl({ sessionId, hidden, quiet = false, arrival }: Props) {
  const { language } = useTranslation();
  const focused = useIsFocused();
  const { session, status } = usePlayerState();
  // Leaving the player, even under another route on the same stack, releases
  // its speech before a breathing exercise can take over the system voice.
  if (!focused || !isGuidedSession(sessionId) || session?.id !== sessionId ||
    status === 'idle' || status === 'unavailable') return null;
  return (
    <NarrationPanel
      key={sessionId + language}
      id={sessionId}
      language={language}
      playing={status === 'playing'}
      hidden={hidden}
      quiet={quiet}
      arrival={arrival}
    />
  );
}

function NarrationPanel({ id, language, hidden, quiet, arrival, playing }: {
  id: NarrationId;
  language: AppLanguage;
  hidden?: boolean;
  quiet: boolean;
  arrival?: React.ReactNode;
  playing: boolean;
}) {
  const { colors, mode } = useTheme();
  const { line, voice, toggle } = useNarration(id, language, playing);
  const [reading, setReading] = useState(false);
  const { labels, stories } = NARRATIONS[language];
  const story = id === 'story-tide' || id === 'story-forest' ? stories[id] : null;
  const enabled = typeof voice === 'object';
  const checking = voice === 'checking';
  if (hidden) return null;

  return (
    <View className="w-full items-center gap-1">
      {arrival && !enabled ? arrival : (
        <View testID="narration.step" className="w-full items-center gap-1">
          {line.chapter ? (
            <Text variant="overline" className="text-center">{line.chapter}</Text>
          ) : null}
          <Text testID="narration.text" variant="body" className="text-center">
            {line.text}
          </Text>
        </View>
      )}
      <Fading away={quiet} className="flex-row flex-wrap items-center justify-center gap-x-4">
        <Pressable
          testID="narration.voice"
          accessibilityRole="switch"
          accessibilityLabel={labels.voice}
          accessibilityHint={labels.voiceHint}
          accessibilityState={{ checked: enabled, busy: checking }}
          aria-checked={enabled}
          className="min-h-12 flex-row items-center justify-center gap-2 px-1 active:opacity-70"
          onPress={toggle}>
          <IconSymbol
            name={enabled ? 'speaker.wave.2.fill' : 'speaker.slash.fill'}
            size={18}
            color={enabled ? colors.accentText : colors.textSecondary}
          />
          <Text variant="label" tone={enabled ? 'accent' : 'muted'} className="shrink">
            {checking ? labels.searching : labels.voice}
          </Text>
        </Pressable>
        {story ? (
          <Pressable
            testID="narration.transcript"
            accessibilityRole="button"
            onPress={() => setReading(true)}
            className="min-h-12 justify-center px-1 active:opacity-70">
            <Text variant="label" tone="accent">{labels.fullText}</Text>
          </Pressable>
        ) : null}
      </Fading>
      {voice === 'unavailable' ? (
        <Text
          testID="narration.unavailable"
          variant="bodySm"
          accessibilityRole="alert"
          className="text-center">
          {labels.unavailable}
        </Text>
      ) : null}
      {story && reading ? (
        <Modal visible onRequestClose={() => setReading(false)} presentationStyle="fullScreen">
          <ScopedTheme theme={mode}>
            <SafeAreaView testID="narration.paper" style={{ flex: 1, backgroundColor: colors.background }} accessibilityViewIsModal>
              <View className="flex-row justify-end px-gutter">
                <Pressable
                  testID="narration.close"
                  accessibilityRole="button"
                  onPress={() => setReading(false)}
                  className="min-h-12 justify-center px-1 active:opacity-70">
                  <Text variant="label" tone="accent">{labels.close}</Text>
                </Pressable>
              </View>
              <ScrollView
                testID="narration.book"
                contentContainerClassName="w-full max-w-lg self-center gap-8 px-gutter pb-12">
                {story.map(({ title, lines }) => (
                  <View key={title} className="gap-3">
                    <Text accessibilityRole="header" variant="h2">{title}</Text>
                    {lines.map((text) => <Text key={text}>{text}</Text>)}
                  </View>
                ))}
              </ScrollView>
            </SafeAreaView>
          </ScopedTheme>
        </Modal>
      ) : null}
    </View>
  );
}
