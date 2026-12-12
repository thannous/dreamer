import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, View, useWindowDimensions } from 'react-native';

import { SessionArtwork } from '@/components/session/SessionArtwork';
import { ArtworkGlassPanel, BackLink, Button, IconSymbol, Text } from '@/components/ui';
import { WorldPage } from '@/components/worlds/WorldPage';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Themes } from '@/constants/theme';
import { isBreathingPatternId } from '@/content/breathing';
import { SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useLibrary } from '@/context/LibraryContext';
import { usePlayerState } from '@/context/PlayerContext';
import { useWorld } from '@/context/WorldContext';
import { formatTime } from '@/lib/audio';
import type { TranslationKey } from '@/lib/i18n';
import { resumableSession } from '@/lib/library';

/** Recorded local days and durations; never infer an hour or a world. */
export default function HistoryScreen() {
  const router = useRouter();
  const { language, t } = useTranslation();
  const { world } = useWorld();
  const colors = Themes[world.appearance];
  const { width, fontScale } = useWindowDimensions();
  const stacked = width / fontScale < 280;
  const [showCountingRule, setShowCountingRule] = useState(false);
  const { practiceLog, progress } = useLibrary();
  const { session: active, status } = usePlayerState();
  const hasPlayer = !!active && status !== 'idle' && status !== 'unavailable';
  const resume = useMemo(() => hasPlayer ? null : resumableSession(progress), [hasPlayer, progress]);
  const entries = useMemo(() => practiceLog.map((entry, index) => ({ ...entry, index }))
    .sort((a, b) => b.dateISO.localeCompare(a.dateISO) || b.index - a.index), [practiceLog]);
  // One action, on the most recent matching row. An unfinished first listen
  // has no history entry yet and must never create one just to offer resume.
  const resumeIndex = resume ? entries.find(entry => entry.sessionId === resume.session.id)?.index : undefined;
  const time = resume ? formatTime(Math.ceil(resume.remainingSec)) : '';
  const resumeAction = resume ? (
    <Button
      testID="btn.history.resume"
      label={`${t('session.resume')} · ${time}`}
      accessibilityLabel={`${t('session.resume')}. ${t(`session.${resume.session.id}.title` as TranslationKey)}. ${t('mini.remaining', { time })}`}
      size="md"
      labelVariant="body"
      onPress={() => router.push(`/player/${resume.session.id}?intent=resume`)}
    />
  ) : null;

  return (
    <WorldPage>
      <BackLink label={t('common.back')} className="px-gutter pb-2 pt-2" />
      <FlatList
        testID="screen.history"
        data={entries}
        keyExtractor={(entry) => String(entry.index)}
        contentContainerClassName="gap-3 px-gutter pb-8 pt-4"
        ListHeaderComponent={
          <View className="gap-4 pb-2">
            <Text variant={stacked ? 'h2' : 'h1'} accessibilityRole="header"
              accessibilityLabel={`${entries.length === 1
                ? t('session.completed.one')
                : t('session.completed', { count: entries.length })}. ${t('history.title')}`}>
              {t('history.title')}
            </Text>
            {resume && resumeIndex === undefined ? (
              <ArtworkGlassPanel appearance={world.appearance} contentStyle={{ gap: 12, padding: 16 }}>
                <Text variant="h3">{t(`session.${resume.session.id}.title` as TranslationKey)}</Text>
                {resumeAction}
              </ArtworkGlassPanel>
            ) : null}
          </View>
        }
        ListFooterComponent={(
          <ArtworkGlassPanel appearance={world.appearance} contentStyle={{ paddingHorizontal: 16 }}>
            <Pressable
              className="min-h-12 flex-row items-center gap-3 py-3 active:opacity-70"
              accessibilityRole="button"
              accessibilityLabel={t('history.how')}
              accessibilityState={{ expanded: showCountingRule }}
              testID="btn.history.counted"
              onPress={() => setShowCountingRule(shown => !shown)}>
              <IconSymbol name="info.circle" size={20} color={colors.accentText} />
              <Text variant="bodySm" tone="default" className="flex-1">{t('history.how')}</Text>
              <IconSymbol name={showCountingRule ? 'chevron.up' : 'chevron.down'} size={18} color={colors.accentText} />
            </Pressable>
            {showCountingRule ? (
              <Text variant="bodySm" className="pb-4" testID="history.counted">{t('history.counted')}</Text>
            ) : null}
          </ArtworkGlassPanel>
        )}
        ListEmptyComponent={
          <ArtworkGlassPanel testID="history.empty" appearance={world.appearance} contentStyle={{ padding: 16 }}>
            <Text variant="bodySm">{t('history.empty')}</Text>
          </ArtworkGlassPanel>
        }
        renderItem={({ item }) => {
          const session = item.sessionId ? SESSION_BY_ID[item.sessionId] : undefined;
          const pattern = !session && item.patternId && isBreathingPatternId(item.patternId) ? item.patternId : null;
          const title = session ? t(`session.${session.id}.title` as TranslationKey)
            : pattern ? t(`breathe.pattern.${pattern}.name` as TranslationKey) : t('history.practice');
          const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(item.dateISO);
          const date = dateParts ? new Date(Number(dateParts[1]), Number(dateParts[2]) - 1, Number(dateParts[3]))
            .toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' }) : item.dateISO;
          const seconds = Math.max(0, Math.round(item.seconds));
          const duration = t('history.duration', { minutes: Math.floor(seconds / 60), seconds: seconds % 60 });
          const open = () => {
            if (session) router.push(`/session/${session.id}`);
            else if (pattern) router.push(`/breathe/${pattern}`);
          };
          return (
            <ArtworkGlassPanel appearance={world.appearance} contentStyle={{ padding: 14, gap: 12 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${date}. ${duration}`}
                accessibilityHint={session || pattern ? t('history.open') : undefined}
                accessibilityState={{ disabled: !session && !pattern }} disabled={!session && !pattern}
                onPress={open} testID={`history.entry.${item.index}`}
                className={`min-h-12 gap-3 active:opacity-70 ${stacked ? '' : 'flex-row items-center'}`}>
                {session ? (
                  <SessionArtwork
                    accent={session.accent}
                    source={getSessionArtwork(session.id, world.appearance)}
                    className={stacked ? 'h-20 w-full' : 'h-14 w-14'}
                    rounded="md"
                  />
                ) : pattern ? (
                  <View className="h-14 w-14 items-center justify-center rounded-full border border-hairline">
                    <IconSymbol name="wind" size={24} color={colors.accentText} />
                  </View>
                ) : null}
                <View className={stacked ? 'gap-1' : 'flex-1 gap-1'}>
                  <Text variant="h3">{title}</Text>
                  <Text variant="bodySm">{date} · {duration}</Text>
                </View>
              </Pressable>
              {item.index === resumeIndex ? resumeAction : null}
            </ArtworkGlassPanel>
          );
        }}
      />
    </WorldPage>
  );
}
