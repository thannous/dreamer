import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { withUniwind } from 'uniwind';

import { MeltedPainting, PaintedPage, PaintedRow } from '@/components/page';
import { Button, IconSymbol, Text } from '@/components/ui';
import { getSessionArtwork } from '@/constants/catalogArtwork';
import { Themes } from '@/constants/theme';
import { isWorldId, resolveAccessibleWorld, type MeditationWorld } from '@/constants/worlds';
import { SESSIONS, SESSION_BY_ID } from '@/content/sessions';
import { useTranslation } from '@/context/LanguageContext';
import { useLibrary } from '@/context/LibraryContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import type { TranslationKey } from '@/lib/i18n';
import { toMinutes } from '@/lib/library';
import { RESUME_MAX_RATIO, RESUME_MIN_RATIO } from '@/lib/types';

const Artwork = withUniwind(Image);
const CONNECTOR = require('@/assets/worlds/journey-thread.png');

/** One editorial path, with an uninterrupted thread between its chapters. */
function JourneyContent({ world }: { world: MeditationWorld }) {
  const { suggestion } = useLocalSearchParams<{ suggestion?: string }>();
  const { progress } = useLibrary();
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const colors = Themes[world.appearance];
  const router = useRouter();
  const chapters = world.personality.progression.map((step) => {
    const session = SESSION_BY_ID[step.sessionId];
    const entry = progress[session.id];
    const ratio = entry ? entry.positionSec / session.durationSec : 0;
    return {
      step, session, entry,
      done: (entry?.completedCount ?? 0) > 0,
      resumable: ratio >= RESUME_MIN_RATIO && ratio <= RESUME_MAX_RATIO,
    };
  });
  const completedCount = chapters.filter((chapter) => chapter.done).length;
  const resumableChapters = chapters.filter((chapter) => chapter.resumable);
  const suggested = chapters.find(({ session }) => session.id === suggestion);
  // A personal suggestion can come from the wider catalogue. Show it as
  // a separate invitation without adding a fourth step to this world's path.
  const invitation = !suggested && world.access === 'free'
    ? SESSIONS.find(({ id }) => id === suggestion)
    : undefined;
  const featured = suggested ?? resumableChapters.sort((a, b) =>
    (b.entry?.lastPlayedISO ?? '').localeCompare(a.entry?.lastPlayedISO ?? '')
  )[0] ?? chapters.find((chapter) => !chapter.done) ?? chapters[0];

  return (
    <PaintedPage world={world} testID="screen.journey" title={t('journey.title')} overline={t(world.nameKey)}
      contentClassName="gap-6">
      {invitation ? (
        <PaintedRow testID="journey.invitation"
          title={t(`session.${invitation.id}.title` as TranslationKey)}
          accessibilityLabel={[t('journey.suggestion'), t(`session.${invitation.id}.title` as TranslationKey),
            t('home.journey.minutes', { count: toMinutes(invitation.durationSec) })].join('. ')}
          meta={t('home.journey.minutes', { count: toMinutes(invitation.durationSec) })}
          artwork={getSessionArtwork(invitation.id, world.appearance)}
          onPress={() => router.push(`/session/${invitation.id}?worldId=${world.id}`)}>
          <Text variant="overline">{t('journey.suggestion')}</Text>
        </PaintedRow>
      ) : null}
      <Text variant="bodySm" className="text-center" testID="journey.complete">
        {t('journey.practised', { count: completedCount, total: chapters.length })}
      </Text>
      <View>
        {chapters.map(({ step, session, done, resumable }, index) => {
          const isFeatured = !invitation && session.id === featured.session.id;
          const title = t(`session.${session.id}.title` as TranslationKey);
          const position = t('journey.position', { current: index + 1, total: chapters.length });
          const stage = t(`world.${world.id}.progress.${step.id}` as TranslationKey);
          const status = t(done ? 'journey.done' : resumable ? 'journey.ongoing' : 'journey.todo');
          const meta = `${t('home.journey.minutes', { count: toMinutes(session.durationSec) })} · ${t(
            `category.${session.categorySlug}.name` as TranslationKey
          )}`;
          const openSession = () => router.push(`/session/${session.id}?worldId=${world.id}`);
          return (
            <View key={step.id} className="flex-row gap-3" testID={`journey.step.${session.id}`}>
              <View className="w-11 items-center" accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants" pointerEvents="none">
                <Text variant="chapter" tone="accent" maxFontSizeMultiplier={1.3} numberOfLines={1}>
                  {String(index + 1).padStart(2, '0')}
                </Text>
                <View className="mt-1 h-px w-5 bg-champagne" />
                {index < chapters.length - 1 ? (
                  <View className="my-2 w-11 flex-1 overflow-hidden">
                    <Artwork source={CONNECTOR} contentFit="fill" className="absolute -left-[58px] bottom-0 top-0 w-40"
                      tintColor={world.appearance === 'light' ? colors.accentDark : undefined} />
                  </View>
                ) : null}
              </View>
              <View className={`min-w-0 flex-1 pb-6 ${index < chapters.length - 1 ? 'mb-6 border-b border-hairline' : ''}`}>
                <Pressable testID={`btn.journey.session.${session.id}`} accessibilityRole="button"
                  accessibilityLabel={[position, stage, title, meta, status, suggested?.session.id === session.id
                    ? t('journey.suggestion') : null, t('journey.details')].filter(Boolean).join('. ')}
                  onPress={openSession} className="min-h-12 gap-1 active:opacity-80">
                  {suggested?.session.id === session.id ? (
                    <Text variant="overline">{t('journey.suggestion')}</Text>
                  ) : null}
                  <View className="flex-row items-center gap-2">
                    <Text variant="chapter" className="min-w-0 flex-1">{title}</Text>
                    {isFeatured && fontScale < 1.3 ? <MeltedPainting source={getSessionArtwork(session.id, world.appearance)}
                      style={{ width: 72, height: 64 }} /> : null}
                    {isFeatured ? null : <IconSymbol name="chevron.right" size={24} color={colors.textSecondary} />}
                  </View>
                  <Text variant="bodySm">{meta}</Text>
                  {done || resumable ? (
                  <View className="mt-1 flex-row items-center gap-2">
                    {done ? (
                      <View className="h-5 w-5 items-center justify-center rounded-full bg-champagne">
                        <IconSymbol name="checkmark" size={15} color={colors.textOnAccent} />
                      </View>
                    ) : null}
                    <Text variant="bodySm" tone="default">{status}</Text>
                  </View>
                  ) : null}
                </Pressable>
                {isFeatured ? (
                  <Button className="mt-5" size="md" arrow
                    testID={resumable ? `btn.journey.resume.${session.id}` : `btn.journey.featured.${session.id}`}
                    label={t(resumable ? 'session.resume' : 'journey.details')}
                    onPress={resumable
                      ? () => router.push(`/player/${session.id}?worldId=${world.id}&intent=resume`)
                      : openSession} />
                ) : null}
              </View>
            </View>
          );
        })}
      </View>
    </PaintedPage>
  );
}

export default function JourneyScreen() {
  const { worldId } = useLocalSearchParams<{ worldId?: string }>();
  const { world: selectedWorld } = useWorld();
  const { isWorldOwned } = useWorldPurchases();
  const requestedWorldId = isWorldId(worldId) ? worldId : selectedWorld.id;
  const world = resolveAccessibleWorld([requestedWorldId], isWorldOwned);

  return <JourneyContent world={world} />;
}
