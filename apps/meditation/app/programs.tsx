import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';

import { ProgramCover } from '@/components/programs/ProgramCover';
import { ProgramDays } from '@/components/programs/ProgramDays';
import { PracticePortal, usePortalSize } from '@/components/session/PracticePortal';
import { ArtworkGlassPanel, BackLink, Button, IconSymbol, Text } from '@/components/ui';
import { WorldScene } from '@/components/worlds/WorldScene';
import { Themes } from '@/constants/theme';
import {
  PROGRAM_COPY, PROGRAM_IDS, PROGRAM_LENGTH, PROGRAM_SESSIONS, isProgramId, type ProgramId,
} from '@/content/programs';
import { SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useWorld } from '@/context/WorldContext';
import { usePrograms, useProgramsToday } from '@/hooks/usePrograms';
import type { TranslationKey } from '@/lib/i18n';
import { toMinutes } from '@/lib/library';
import { didProgramToday, type Programs } from '@/lib/programs';

function Collection({ data }: { data: Programs }) {
  const router = useRouter();
  const { world: { appearance } } = useWorld();
  const { language } = useTranslation();
  const copy = PROGRAM_COPY[language];
  const { width, fontScale } = useWindowDimensions();
  const narrow = width / fontScale < 280;
  return (
    <View className="gap-4">
      <View className="gap-1">
        <Text variant={narrow ? 'h2' : 'h1'} accessibilityRole="header">{copy.collection}</Text>
        <Text variant="bodySm">{copy.duration}</Text>
      </View>
      {PROGRAM_IDS.map(id => {
        const dates = data.dates[id];
        const count = dates?.length ?? 0;
        const active = data.active === id;
        const status = !dates ? null : active ? copy.current : count === PROGRAM_LENGTH ? copy.done : copy.paused;
        const progress = status ? `${status} · ${count}/${PROGRAM_LENGTH}` : null;
        return (
          <Pressable
            key={id}
            className="active:opacity-80"
            testID={`btn.programs.${id}`}
            accessibilityRole="button"
            accessibilityLabel={[copy.titles[id], progress].filter(Boolean).join('. ')}
            onPress={() => router.push(`/programs?program=${id}`)}>
            <ArtworkGlassPanel appearance={appearance}
              contentStyle={{ padding: 16, ...(active && { borderColor: Themes[appearance].accent }) }}>
              <View className={narrow ? 'items-center gap-3' : 'flex-row items-center gap-4'}>
                <ProgramCover id={id} size={narrow ? 68 : 82} appearance={appearance} />
                <View className={narrow ? 'w-full flex-row items-center gap-2' : 'flex-1 flex-row items-center gap-2'}>
                  <View className="flex-1 gap-2">
                    <Text variant={narrow ? 'h3' : 'h2'}>{copy.titles[id]}</Text>
                    {progress ? <Text variant="bodySm" tone="accent">{progress}</Text> : null}
                  </View>
                  <IconSymbol name="chevron.right" color={Themes[appearance].accentText} size={20} />
                </View>
              </View>
            </ArtworkGlassPanel>
          </Pressable>
        );
      })}
    </View>
  );
}

function Program({ id, data, ready, select }: {
  id: ProgramId;
  data: Programs;
  ready: boolean;
  select: (next: ProgramId | null) => void;
}) {
  const router = useRouter();
  const { t, language } = useTranslation();
  const copy = PROGRAM_COPY[language];
  const { world } = useWorld();
  const today = useProgramsToday();
  const [preview, setPreview] = useState<number | null>(null);
  const size = usePortalSize();
  const { height, fontScale } = useWindowDimensions();
  const compact = height < 700 || fontScale > 1.15;
  const dates = data.dates[id];
  const count = dates?.length ?? 0;
  const active = data.active === id;
  const finished = count === PROGRAM_LENGTH;
  const credited = didProgramToday(data, today);
  const featured = dates?.includes(today) ? dates.indexOf(today) : Math.min(count, PROGRAM_LENGTH - 1);
  const day = preview ?? featured;
  const session = SESSION_BY_ID[PROGRAM_SESSIONS[id][day]];
  const title = t(`session.${session.id}.title` as TranslationKey);
  const duration = t('common.minutes', { count: toMinutes(session.durationSec) });
  const status = finished ? copy.finished : day !== featured ? copy.preview
    : credited ? copy.today : !active && dates ? copy.paused : null;
  const open = () => router.push(`/session/${session.id}?worldId=${world.id}`);
  const enrolling = !active && !finished;

  return (
    <View className={compact ? 'gap-2' : 'gap-4'}>
      <Text variant={compact ? 'h2' : 'h1'} className="text-center" accessibilityRole="header">
        {copy.titles[id]}
      </Text>
      <ProgramDays id={id} appearance={world.appearance} selected={day} completed={count}
        onSelect={index => setPreview(index === featured ? null : index)} />
      <PracticePortal appearance={world.appearance} session={session}
        size={Math.min(size, compact ? 118 : 184)} testID="programs.artwork" />
      <View className="items-center gap-2">
        <Text variant="overline" testID="programs.day">
          {copy.day(day + 1)} · {duration}
        </Text>
        <Text variant={compact ? 'body' : 'quote'} className="text-center" tone="default"
          testID="programs.ritual">{copy.rituals[id][day]}</Text>
        {status ? (
          <Text variant="label" tone="accent" className="text-center" accessibilityLiveRegion="polite"
            testID="programs.status">{status}</Text>
        ) : null}
      </View>

      {enrolling ? (
        <View className="gap-2">
          <Text variant="bodySm" className="text-center">{copy.rule}</Text>
          {data.active ? (
            <Text variant="bodySm" className="text-center">{copy.switchNotice(copy.titles[data.active])}</Text>
          ) : null}
          <Button testID={dates ? 'btn.programs.resume' : 'btn.programs.start'}
            disabled={!ready} luminous size="md" labelVariant="body"
            label={[dates ? copy.resume : copy.start, day !== featured && copy.day(count + 1)]
              .filter(Boolean).join(' · ')}
            onPress={() => { setPreview(null); select(id); }} />
        </View>
      ) : null}
      <Pressable
        testID="btn.programs.session"
        accessibilityRole="button"
        accessibilityLabel={`${t('journey.details')}. ${title}. ${duration}`}
        className={`flex-row items-center gap-3 rounded-3xl px-4 py-3 active:opacity-80 ${enrolling
          ? 'min-h-12' : 'min-h-14 bg-champagne'}`}
        onPress={open}>
        <Text variant="label" className="flex-1 text-center" tone={enrolling ? 'default' : 'onAccent'}>
          {title}
        </Text>
        <IconSymbol name="chevron.right" size={18}
          color={enrolling ? Themes[world.appearance].accentText : Themes[world.appearance].textOnAccent} />
      </Pressable>
      {active ? (
        <Button testID="btn.programs.pause" variant="ghost" size="md" labelVariant="label"
          disabled={!ready} label={copy.pause} onPress={() => select(null)} />
      ) : null}
    </View>
  );
}

export default function ProgramsScreen() {
  const { program } = useLocalSearchParams<{ program?: string }>();
  const { world } = useWorld();
  const { language, t } = useTranslation();
  const { data, select, ready, loading, retry, error } = usePrograms();

  return (
    <WorldScene world={world} artwork="journey" quietGround>
      <BackLink className="px-gutter py-3" label={t('common.back')} testID="btn.programs.back" />
      <ScrollView testID="screen.programs" contentContainerClassName="px-gutter pb-8 pt-3"
        showsVerticalScrollIndicator={false}>
        <View className="w-full max-w-md self-center">
          {error ? (
            <ArtworkGlassPanel appearance={world.appearance} contentStyle={{ padding: 16, gap: 12 }}>
              <Text accessibilityRole="alert">{PROGRAM_COPY[language].error}</Text>
              <Button label={t('library.persistence.retry')} onPress={() => void retry()} />
            </ArtworkGlassPanel>
          ) : loading ? (
            <ActivityIndicator color={Themes[world.appearance].accentText} />
          ) : isProgramId(program) ? (
            <Program key={program} data={data} ready={ready} select={select} id={program} />
          ) : (
            <Collection data={data} />
          )}
        </View>
      </ScrollView>
    </WorldScene>
  );
}
