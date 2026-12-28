import { Image } from 'expo-image';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { getDreamOriginalImageSource, getPictureCachePolicy } from '@/apps/dreamer/core/dream/images';
import { getDreamRouteParams } from '@/apps/dreamer/core/dream/route';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { useDreamMedia } from '@/apps/dreamer/features/journal/media/useDreamMedia';
import { DreamPages } from '@/apps/dreamer/features/journal/ui/DreamPages';
import { designPrint } from '@/apps/dreamer/features/trends/monthlyPrint';
import { PrintArtwork } from '@/apps/dreamer/features/trends/PrintArtwork';
import { useSkyVisible } from '@/apps/dreamer/features/trends/useSkyVisible';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { PressableScale } from '@/shared/ui/motion';
import { letterDreams, letterSections } from './letterReading';
import { MOON_REPLY_LIMIT as REPLY_LIMIT, saveMoonReply, type MoonLetter } from './moonLetterService';

function DreamSource({ dream }: { dream: DreamAnalysis }) {
  const { t } = useTranslation();
  const { formatDate } = useLocaleFormatting();
  const media = useDreamMedia(dream);
  const source = media.thumbnailUrl ? { uri: media.thumbnailUrl, cacheKey: media.thumbnailCacheKey }
    : getDreamOriginalImageSource(dream, media);
  const date = formatDate(dream.id, { day: 'numeric', month: 'long' });
  const title = dream.title?.trim() || t('trends.nights.untitled');
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={`${t('moon_letter.read')}, ${title}, ${date}`}
      testID={`moon.source.${dream.id}`} onPress={() => router.push({ pathname: '/journal/[id]', params: getDreamRouteParams(dream) })}
      style={{ flexDirection: 'row', gap: 14, alignItems: 'center', minHeight: 60 }}>
      {source?.uri ? <Image source={source} accessible={false} contentFit="cover" recyclingKey={String(dream.id)}
        cachePolicy={getPictureCachePolicy(source.uri)}
        style={{ width: 68, height: 68, borderRadius: 34 }} /> : null}
      <View className="flex-1 gap-1">
        <Text className="font-sans-medium text-caption text-champagne-on">{date}</Text>
        <Text className="font-serif text-body text-ivory">{title}</Text>
      </View>
      <IconSymbol name="chevron.right" size={16} color="#b39768" />
    </PressableScale>
  );
}

function Passage({ children }: React.PropsWithChildren) {
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);
  const { ref, visible, onLayout } = useSkyVisible(!reduced);
  useEffect(() => {
    if (visible) progress.set(withTiming(1, { duration: 420 }));
  }, [visible, progress]);
  const arrival = useAnimatedStyle(() => ({
    opacity: 0.6 + 0.4 * progress.get(), transform: [{ translateY: 10 * (1 - progress.get()) }],
  }));
  return (
    <View ref={ref} onLayout={onLayout} collapsable={false}>
      <Animated.View style={[{ gap: 14 }, !reduced && arrival]}>{children}</Animated.View>
    </View>
  );
}

function Reply({ letter, owner }: { letter: MoonLetter; owner: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { formatNumber } = useLocaleFormatting();
  const [saved, setSaved] = useState(letter.reply ?? '');
  const [text, setText] = useState(saved);
  const [state, setState] = useState<'idle' | 'saving' | 'error' | 'saved'>('idle');
  const unchanged = saved === text.trim();
  const save = async () => {
    if (unchanged || state === 'saving') return;
    Keyboard.dismiss();
    setState('saving');
    try {
      await saveMoonReply(owner, letter.fullMoonAt, letter.lang, text);
      setSaved(text.trim());
      setText(text.trim());
      setState('saved');
    } catch {
      setState('error');
    }
  };
  return (
    <View className="gap-3 border-t border-line pt-5">
      <Text accessibilityRole="header" className="font-serif text-xl text-ivory">{t('moon_letter.reply')}</Text>
      <TextInput testID="moon.reply.input" multiline maxLength={REPLY_LIMIT} textAlignVertical="top"
        placeholder={t('moon_letter.prompt')} placeholderTextColor={colors.textSecondary}
        className="min-h-[116px] rounded-[16px] border border-line bg-ink-card p-4 font-serif text-body text-ivory"
        accessibilityLabel={t('moon_letter.reply')} value={text} editable={state !== 'saving'}
        onChangeText={value => { setText(value); setState('idle'); }} />
      {text.length >= REPLY_LIMIT - 100 ? (
        <Text testID="moon.reply.length" accessibilityLiveRegion="polite" className="text-right font-sans text-caption text-champagne-on">
          {t(text.length === REPLY_LIMIT ? 'recording.length.reached' : 'recording.length.near',
            { count: formatNumber(text.length), max: formatNumber(REPLY_LIMIT) })}
        </Text>
      ) : null}
      <Text className="font-sans text-caption text-ivory-muted">{t('moon_letter.private')}</Text>
      <Pressable accessibilityRole="button" testID="moon.reply.save" onPress={save}
        disabled={unchanged || state === 'saving'} accessibilityState={{ busy: state === 'saving', disabled: unchanged || state === 'saving' }}
        className="min-h-[48px] items-center justify-center rounded-full bg-champagne px-4 py-3"
        style={{ opacity: unchanged && state !== 'saved' ? 0.55 : 1 }}>
        <Text accessibilityLiveRegion="polite" className="font-sans-bold text-body text-on-champagne">
          {state === 'saving' ? '…' : state === 'error' ? t('moon_letter.failed') : state === 'saved' ? t('moon_letter.saved')
            : saved && !text.trim() ? t('moon_letter.remove') : t('moon_letter.save')}
        </Text>
      </Pressable>
    </View>
  );
}

export function LetterContents({ letter, owner, lastReply }: { letter: MoonLetter; owner: string; lastReply?: string | null }) {
  const { t, currentLang } = useTranslation();
  const { dreams, loaded } = useDreamsData();
  const entries = useMemo(() => loaded ? letterDreams(dreams, letter.fullMoonAt) : [], [loaded, dreams, letter.fullMoonAt]);
  const sections = useMemo(() => letterSections(letter.body ?? '', entries), [letter.body, entries]);
  const print = useMemo(() => entries.length >= 3 ? designPrint(entries, currentLang) : null, [entries, currentLang]);
  const headings = [t('moon_letter.story'), t('moon_letter.motifs'), t('moon_letter.feelings'), t('moon_letter.connection')];
  return (
    <View testID="moon.letter.inside" className="gap-8">
      {lastReply ? (
        <View className="gap-2 border-l border-line pl-4">
          <Text className="font-sans-medium text-caption text-champagne-on">{t('moon_letter.previous_reply')}</Text>
          <Text className="font-serif-italic text-body text-ivory">{lastReply}</Text>
        </View>
      ) : null}
      {sections.map(({ text, question, sources }, index) => (
        <Passage key={index}>
          {question || (sections.length === 5 && index < headings.length) ? (
            <Text accessibilityRole="header" className="font-sans-medium text-overline uppercase text-champagne-on">
              {question ? t('moon_letter.question') : headings[index]}
            </Text>
          ) : null}
          <Text selectable className={question ? 'font-serif-italic text-ivory' : 'font-serif text-ivory'}
            style={question ? { fontSize: 23, lineHeight: 33 } : { fontSize: 18, lineHeight: 29 }}>
            {text}
          </Text>
          {sources.map(dream => <DreamSource key={dream.id} dream={dream} />)}
        </Passage>
      ))}
      <Text className="font-sans text-caption text-ivory-muted">
        {t('moon_letter.footer', { count: letter.dreamCount })}
      </Text>
      <Reply owner={owner} letter={letter} />
      {print ? (
        <Passage>
          <View testID="moon.letter.print" accessibilityRole="image" accessibilityLabel={t('moon_letter.print')}
            style={{ width: '84%', maxWidth: 330, maxHeight: 330, aspectRatio: 1, alignSelf: 'center' }}>
            <PrintArtwork design={print} />
          </View>
          <Text className="text-center font-sans-medium text-overline uppercase text-ivory-muted">{t('moon_letter.print')}</Text>
        </Passage>
      ) : null}
      {entries.length ? (
        <View className="gap-3">
          <Text accessibilityRole="header" className="text-center font-serif text-xl text-ivory">{t('moon_letter.dreams')}</Text>
          <DreamPages id="moon.dreams" dreams={entries} />
        </View>
      ) : null}
    </View>
  );
}
