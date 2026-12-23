import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { PaintedRow } from '@/components/page';
import { ProgramDays } from '@/components/programs/ProgramDays';
import { Button, Text } from '@/components/ui';
import { WorldPage } from '@/components/worlds/WorldPage';
import { getSessionArtwork } from '@/constants/catalogArtwork';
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

const PROGRAMS_BACK = { testID: 'btn.programs.back' } as const;

function Collection({ data }: { data: Programs }) {
  const router = useRouter();
  const { world: { appearance } } = useWorld();
  const { language } = useTranslation();
  const copy = PROGRAM_COPY[language];
  return (
    <WorldPage testID="screen.programs" back={PROGRAMS_BACK} title={copy.collection} subtitle={copy.duration}>
      {PROGRAM_IDS.map(id => {
        const dates = data.dates[id];
        const count = dates?.length ?? 0;
        const status = !dates ? null : data.active === id ? copy.current : count === PROGRAM_LENGTH ? copy.done : copy.paused;
        const progress = status ? `${status} · ${count}/${PROGRAM_LENGTH}` : undefined;
        return (
          <PaintedRow
            key={id}
            testID={`btn.programs.${id}`}
            accessibilityLabel={[copy.titles[id], progress].filter(Boolean).join('. ')}
            title={copy.titles[id]}
            meta={progress}
            artwork={getSessionArtwork(PROGRAM_SESSIONS[id][Math.min(count, PROGRAM_LENGTH - 1)], appearance)}
            onPress={() => router.push(`/programs?program=${id}`)}
          />
        );
      })}
    </WorldPage>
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
    <WorldPage
      hero
      testID="screen.programs"
      back={PROGRAMS_BACK}
      title={copy.titles[id]}
      painting={getSessionArtwork(session.id, world.appearance)}
      paintingTestID="programs.artwork"
      overline={`${copy.day(day + 1)} · ${duration}`}
      overlineTestID="programs.day"
      contentClassName="gap-4">
      <View className="items-center gap-2">
        <Text variant="quote" className="text-center" testID="programs.ritual">{copy.rituals[id][day]}</Text>
        {status ? (
          <Text variant="label" tone="accent" className="text-center" accessibilityLiveRegion="polite"
            testID="programs.status">{status}</Text>
        ) : null}
      </View>
      <ProgramDays id={id} appearance={world.appearance} selected={day} completed={count}
        onSelect={index => setPreview(index === featured ? null : index)} />

      {enrolling ? (
        <View className="gap-2">
          <Text variant="bodySm" className="text-center">{copy.rule}</Text>
          {data.active ? (
            <Text variant="bodySm" className="text-center">{copy.switchNotice(copy.titles[data.active])}</Text>
          ) : null}
          <Button testID={dates ? 'btn.programs.resume' : 'btn.programs.start'}
            disabled={!ready} arrow
            label={[dates ? copy.resume : copy.start, day !== featured && copy.day(count + 1)]
              .filter(Boolean).join(' · ')}
            onPress={() => { setPreview(null); select(id); }} />
        </View>
      ) : null}
      <Button
        testID="btn.programs.session"
        variant={enrolling ? 'secondary' : 'primary'}
        arrow
        accessibilityLabel={`${t('journey.details')}. ${title}. ${duration}`}
        label={title}
        onPress={open} />
      {active ? (
        <Button testID="btn.programs.pause" variant="ghost" size="md" labelVariant="label"
          disabled={!ready} label={copy.pause} onPress={() => select(null)} />
      ) : null}
    </WorldPage>
  );
}

export default function ProgramsScreen() {
  const { program } = useLocalSearchParams<{ program?: string }>();
  const { world } = useWorld();
  const { language, t } = useTranslation();
  const { data, select, ready, loading, retry, error } = usePrograms();

  if (error) {
    return (
      <WorldPage testID="screen.programs" back={PROGRAMS_BACK} title={PROGRAM_COPY[language].collection}
        contentClassName="gap-4">
        <Text accessibilityRole="alert" className="text-center">{PROGRAM_COPY[language].error}</Text>
        <Button label={t('library.persistence.retry')} onPress={() => void retry()} />
      </WorldPage>
    );
  }
  if (loading) {
    return (
      <WorldPage testID="screen.programs" back={PROGRAMS_BACK} title={PROGRAM_COPY[language].collection}>
        <ActivityIndicator color={Themes[world.appearance].accentText} />
      </WorldPage>
    );
  }
  return isProgramId(program) ? (
    <Program key={program} data={data} ready={ready} select={select} id={program} />
  ) : (
    <Collection data={data} />
  );
}
