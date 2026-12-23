import { useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { PaintedRow } from '@/components/page';
import { Button, IconSymbol, Text } from '@/components/ui';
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

  const renderItem = ({ item }: { item: (typeof entries)[number] }) => {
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
    const entryRow = (
      <PaintedRow accessibilityLabel={`${title}. ${date}. ${duration}`}
        accessibilityHint={session || pattern ? t('history.open') : undefined}
        accessibilityState={{ disabled: !session && !pattern }} disabled={!session && !pattern}
        onPress={session || pattern ? open : undefined} testID={`history.entry.${item.index}`}
        title={title} meta={`${date} · ${duration}`}
        artwork={session ? getSessionArtwork(session.id, world.appearance) : undefined}
        leading={pattern ? (
          <View className="h-[72px] w-20 items-center justify-center">
            <IconSymbol name="wind" size={28} color={colors.accentText} />
          </View>
        ) : undefined} />
    );
    return item.index === resumeIndex ? <View>{entryRow}<View className="py-3">{resumeAction}</View></View> : entryRow;
  };

  const countingRule = (
    <View className="pt-4">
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
    </View>
  );

  return (
    <WorldPage
      testID="screen.history"
      title={t('history.title')}
      titleLabel={`${entries.length === 1
        ? t('session.completed.one')
        : t('session.completed', { count: entries.length })}. ${t('history.title')}`}
      list={{ data: entries, keyExtractor: (entry) => String(entry.index), renderItem, footer: countingRule }}>
      {resume && resumeIndex === undefined ? (
        <View className="gap-3 pb-4">
          <Text variant="h2" className="text-center">{t(`session.${resume.session.id}.title` as TranslationKey)}</Text>
          {resumeAction}
        </View>
      ) : null}
      {entries.length === 0 ? (
        <Text variant="body" tone="muted" className="py-6 text-center" testID="history.empty">{t('history.empty')}</Text>
      ) : null}
    </WorldPage>
  );
}
