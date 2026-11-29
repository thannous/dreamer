import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import {
  LUCID_TAB_BAR_INSET,
  LucidButton,
  LucidCard,
  LucidIconAction,
  LucidPill,
  LucidScreen,
  LucidSectionHeader,
} from '@/apps/lucid/core/ui/LucidUI';
import {
  getLucidPalette,
  LucidIcon,
  LucidRadius,
  LucidSpace,
  LucidType,
} from '@/apps/lucid/core/theme';
import { useLucidObservations } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';
import type { LucidObservation } from '@/apps/lucid/core/lib/observations';

const PAGE_SIZE = 50;

const COPY = {
  en: {
    eyebrow: 'Your dream memory', title: 'Journal', subtitle: 'Real dreams stay at the centre of your practice.',
    profile: 'Open profile', capture: 'Capture a dream', signs: 'Dream signs', signsHint: 'Review patterns before they can guide training.',
    atlas: 'Dream atlas', atlasHint: 'See confirmed signs and the dreams they come from.',
    voice: 'Morning voice notes', voiceHint: 'Speak a local morning note. Nothing is uploaded.',
    search: 'Search your dreams', dreams: 'Dreams', dreamCount: (count: number) => `${count} ${count === 1 ? 'dream' : 'dreams'}`,
    empty: 'Your recorded dreams will appear here.', noResults: 'No dream matches this search.', untitled: 'Untitled dream',
    more: (count: number) => `${count} more dreams remain available in your journal.`, openDream: (title: string) => `Open dream: ${title}`,
  },
  fr: {
    eyebrow: 'Votre mémoire onirique', title: 'Journal', subtitle: 'Vos rêves réels restent au centre de votre pratique.',
    profile: 'Ouvrir le profil', capture: 'Noter un rêve', signs: 'Signes oniriques', signsHint: 'Examinez les motifs avant qu’ils puissent guider l’entraînement.',
    atlas: 'Atlas des rêves', atlasHint: 'Voir les signes confirmés et les rêves sources.',
    voice: 'Notes vocales du matin', voiceHint: 'Enregistrez une note locale du matin. Rien n’est envoyé.',
    search: 'Rechercher dans vos rêves', dreams: 'Rêves', dreamCount: (count: number) => `${count} rêve${count > 1 ? 's' : ''}`,
    empty: 'Vos rêves enregistrés apparaîtront ici.', noResults: 'Aucun rêve ne correspond à cette recherche.', untitled: 'Rêve sans titre',
    more: (count: number) => `${count} autres rêves restent disponibles dans votre journal.`, openDream: (title: string) => `Ouvrir le rêve : ${title}`,
  },
  es: {
    eyebrow: 'Tu memoria onírica', title: 'Diario', subtitle: 'Tus sueños reales siguen en el centro de la práctica.',
    profile: 'Abrir perfil', capture: 'Anotar un sueño', signs: 'Señales oníricas', signsHint: 'Revisa los patrones antes de que puedan guiar el entrenamiento.',
    atlas: 'Atlas de sueños', atlasHint: 'Ver las señales confirmadas y los sueños de origen.',
    voice: 'Notas de voz de la mañana', voiceHint: 'Habla una nota local de la mañana. Nada se envía.',
    search: 'Buscar en tus sueños', dreams: 'Sueños', dreamCount: (count: number) => `${count} ${count === 1 ? 'sueño' : 'sueños'}`,
    empty: 'Tus sueños guardados aparecerán aquí.', noResults: 'Ningún sueño coincide con esta búsqueda.', untitled: 'Sueño sin título',
    more: (count: number) => `${count} sueños más siguen disponibles en tu diario.`, openDream: (title: string) => `Abrir sueño: ${title}`,
  },
  de: {
    eyebrow: 'Deine Traumerinnerung', title: 'Journal', subtitle: 'Deine echten Träume bleiben der Mittelpunkt der Übung.',
    profile: 'Profil öffnen', capture: 'Traum notieren', signs: 'Traumzeichen', signsHint: 'Prüfe Muster, bevor sie das Training beeinflussen dürfen.',
    atlas: 'Traumatlas', atlasHint: 'Bestätigte Zeichen und ihre Quellträume ansehen.',
    voice: 'Morgendliche Sprachnotizen', voiceHint: 'Sprich eine lokale Morgennotiz. Nichts wird hochgeladen.',
    search: 'Träume durchsuchen', dreams: 'Träume', dreamCount: (count: number) => `${count} ${count === 1 ? 'Traum' : 'Träume'}`,
    empty: 'Deine gespeicherten Träume erscheinen hier.', noResults: 'Kein Traum passt zu dieser Suche.', untitled: 'Traum ohne Titel',
    more: (count: number) => `${count} weitere Träume bleiben in deinem Journal verfügbar.`, openDream: (title: string) => `Traum öffnen: ${title}`,
  },
  it: {
    eyebrow: 'La tua memoria onirica', title: 'Diario', subtitle: 'I tuoi sogni reali restano al centro della pratica.',
    profile: 'Apri profilo', capture: 'Annota un sogno', signs: 'Segnali onirici', signsHint: 'Rivedi gli schemi prima che possano guidare l’allenamento.',
    atlas: 'Atlante dei sogni', atlasHint: 'Vedi i segni confermati e i sogni da cui nascono.',
    voice: 'Note vocali del mattino', voiceHint: 'Parla una nota locale del mattino. Nulla viene caricato.',
    search: 'Cerca nei tuoi sogni', dreams: 'Sogni', dreamCount: (count: number) => `${count} ${count === 1 ? 'sogno' : 'sogni'}`,
    empty: 'I sogni salvati appariranno qui.', noResults: 'Nessun sogno corrisponde alla ricerca.', untitled: 'Sogno senza titolo',
    more: (count: number) => `${count} altri sogni restano disponibili nel diario.`, openDream: (title: string) => `Apri sogno: ${title}`,
  },
} as const;

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function searchableDreamText(dream: LucidObservation): string {
  return normalizeSearchText([
    dream.title,
    dream.transcript,
    ...(dream.symbols?.map((symbol) => symbol.name) ?? []),
    ...(dream.emotions?.map((emotion) => emotion.name) ?? []),
  ].join(' '));
}

function dreamPreview(dream: LucidObservation): string {
  return dream.transcript.trim();
}

export default function LucidJournalScreen() {
  const { dreams, loaded } = useLucidObservations();
  const { content } = useLucidTrainer();
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const copy = COPY[content.locale];
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const normalizedQuery = normalizeSearchText(query.trim());
  const filteredDreams = useMemo(
    () => normalizedQuery
      ? dreams.filter((dream) => searchableDreamText(dream).includes(normalizedQuery))
      : dreams,
    [dreams, normalizedQuery]
  );
  const visibleDreams = filteredDreams.slice(0, visibleCount);
  const hiddenCount = Math.max(0, filteredDreams.length - visibleDreams.length);

  return (
    <LucidScreen
      bottomInset={LUCID_TAB_BAR_INSET}
      eyebrow={copy.eyebrow}
      subtitle={copy.subtitle}
      testID="lucid-journal"
      title={copy.title}
      trailing={(
        <LucidIconAction
          icon="person-outline"
          label={copy.profile}
          onPress={() => router.push('/lucid/(tabs)/settings')}
        />
      )}
    >
      <View style={styles.actions}>
        <LucidButton
          icon="create-outline"
          label={copy.capture}
          onPress={() => router.push('/lucid/morning')}
          testID="lucid-journal-capture"
        />
        <LucidCard
          accessibilityLabel={`${copy.signs}. ${copy.signsHint}`}
          onPress={() => router.push('/lucid/dream-signs' as never)}
          style={styles.signsCard}
          testID="lucid-journal-signs"
        >
          <View style={[styles.signsIcon, { backgroundColor: palette.accentSoft }]}>
            <Ionicons color={palette.accent} name="shapes-outline" size={LucidIcon.lg} />
          </View>
          <View style={styles.signsCopy}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>{copy.signs}</Text>
            <Text style={[styles.cardBody, { color: palette.textSecondary }]}>{copy.signsHint}</Text>
          </View>
          <Ionicons color={palette.accent} name="chevron-forward" size={LucidIcon.md} />
        </LucidCard>
        <LucidCard
          accessibilityLabel={`${copy.atlas}. ${copy.atlasHint}`}
          onPress={() => router.push('/lucid/dream-atlas' as never)}
          style={styles.atlasCard}
          testID="lucid-journal-atlas"
        >
          <View style={[styles.signsIcon, { backgroundColor: palette.accentSoft }]}>
            <Ionicons color={palette.accent} name="map-outline" size={LucidIcon.lg} />
          </View>
          <View style={styles.signsCopy}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>{copy.atlas}</Text>
            <Text style={[styles.cardBody, { color: palette.textSecondary }]}>{copy.atlasHint}</Text>
          </View>
          <Ionicons color={palette.accent} name="chevron-forward" size={LucidIcon.md} />
        </LucidCard>
        <LucidCard
          accessibilityLabel={`${copy.voice}. ${copy.voiceHint}`}
          onPress={() => router.push('/lucid/morning-voice' as never)}
          style={styles.atlasCard}
          testID="lucid-journal-voice"
        >
          <View style={[styles.signsIcon, { backgroundColor: palette.accentSoft }]}>
            <Ionicons color={palette.accent} name="mic-outline" size={LucidIcon.lg} />
          </View>
          <View style={styles.signsCopy}>
            <Text style={[styles.cardTitle, { color: palette.text }]}>{copy.voice}</Text>
            <Text style={[styles.cardBody, { color: palette.textSecondary }]}>{copy.voiceHint}</Text>
          </View>
          <Ionicons color={palette.accent} name="chevron-forward" size={LucidIcon.md} />
        </LucidCard>
      </View>

      <View
        style={[
          styles.searchShell,
          { backgroundColor: palette.surface, borderColor: palette.borderInteractive },
        ]}
      >
        <Ionicons color={palette.textMuted} name="search" size={LucidIcon.md} />
        <TextInput
          accessibilityLabel={copy.search}
          autoCapitalize="none"
          autoCorrect={false}
          clearButtonMode="while-editing"
          onChangeText={setQuery}
          placeholder={copy.search}
          placeholderTextColor={palette.textMuted}
          returnKeyType="search"
          style={[styles.searchInput, { color: palette.text }]}
          testID="lucid-journal-search"
          value={query}
        />
      </View>

      <LucidSectionHeader
        action={<LucidPill label={copy.dreamCount(filteredDreams.length)} tone="neutral" />}
        title={copy.dreams}
      />

      {!loaded ? (
        <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: palette.textSecondary }]}>
          {content.chrome.common.loading}
        </Text>
      ) : null}
      {loaded && visibleDreams.length === 0 ? (
        <Text style={[styles.empty, { color: palette.textSecondary }]}>
          {dreams.length === 0 ? copy.empty : copy.noResults}
        </Text>
      ) : null}
      {visibleDreams.map((dream) => {
        const title = dream.title.trim() || copy.untitled;
        const preview = dreamPreview(dream);
        const date = new Intl.DateTimeFormat(content.locale, { dateStyle: 'medium' }).format(dream.occurredAt);
        return (
          <LucidCard
            accessibilityLabel={copy.openDream(title)}
            key={dream.id}
            onPress={() => router.push(`/lucid/observation?id=${encodeURIComponent(dream.id)}`)}
            style={styles.dreamCard}
            testID={`lucid-journal-dream-${dream.id}`}
          >
            <View style={styles.dreamHeader}>
              <Text numberOfLines={2} style={[styles.cardTitle, styles.dreamTitle, { color: palette.text }]}>
                {title}
              </Text>
              <Text style={[styles.date, { color: palette.textMuted }]}>{date}</Text>
            </View>
            {preview ? (
              <Text numberOfLines={3} style={[styles.cardBody, { color: palette.textSecondary }]}>
                {preview}
              </Text>
            ) : null}
          </LucidCard>
        );
      })}
      {hiddenCount > 0 ? (
        <LucidButton label={copy.more(hiddenCount)} onPress={() => setVisibleCount(count => count + PAGE_SIZE)} testID="lucid-journal-more" />
      ) : null}
    </LucidScreen>
  );
}

const styles = StyleSheet.create({
  actions: { gap: LucidSpace.sm },
  signsCard: {
    minHeight: 88,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LucidSpace.md,
  },
  atlasCard: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LucidSpace.md,
  },
  signsIcon: {
    width: 48,
    height: 48,
    borderRadius: LucidRadius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signsCopy: { flex: 1, minWidth: 0, gap: 2 },
  searchShell: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: LucidSpace.sm,
    borderWidth: 1,
    borderRadius: LucidRadius.lg,
    paddingHorizontal: LucidSpace.md,
  },
  searchInput: {
    minHeight: 50,
    flex: 1,
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.body[0],
    lineHeight: LucidType.body[1],
  },
  empty: {
    paddingVertical: LucidSpace.xl,
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.body[0],
    lineHeight: LucidType.body[1],
    textAlign: 'center',
  },
  dreamCard: { gap: LucidSpace.sm },
  dreamHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: LucidSpace.md,
  },
  dreamTitle: { flex: 1, minWidth: 0 },
  cardTitle: {
    fontFamily: 'Outfit_700Bold',
    fontSize: LucidType.body[0],
    lineHeight: LucidType.body[1],
  },
  cardBody: {
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
  date: {
    flexShrink: 0,
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
  more: {
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
    textAlign: 'center',
  },
});
