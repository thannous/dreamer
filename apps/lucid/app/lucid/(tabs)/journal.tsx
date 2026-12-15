import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';

import {
  LUCID_TAB_BAR_INSET,
  LucidButton,
  LucidCard,
  LucidIconAction,
  LucidPill,
  LucidScreen,
} from '@/apps/lucid/core/ui/LucidUI';
import {
  getLucidPalette,
  LucidIcon,
  LucidRadius,
  LucidSpace,
  LucidType,
} from '@/apps/lucid/core/theme';
import { useLucidObservations, useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { takeLucidMorningConfirmation } from '@/apps/lucid/core/lib/morningCapture';
import { type LucidObservation, truncateLucidTextAtWordBoundary } from '@/apps/lucid/core/lib/observations';

const PAGE_SIZE = 50;

const COPY = {
  en: {
    eyebrow: 'Your dream memory', title: 'Journal',
    saved: 'Saved on this device', neutralSaved: 'Morning check-in saved. You can add a dream later.',
    profile: 'Open profile', capture: 'Capture a dream', signs: 'Dream signs', signsHint: 'Review patterns before they can guide training.',
    atlas: 'Dream atlas', atlasHint: 'See confirmed signs and the dreams they come from.',
    voice: 'Morning voice notes', voiceHint: 'Speak a local morning note. Nothing is uploaded.',
    search: 'Search your dreams', dreamCount: (count: number) => `${count} ${count === 1 ? 'dream' : 'dreams'}`,
    empty: 'Your recorded dreams will appear here.', noResults: 'No dream matches this search.', untitled: 'Untitled dream',
    more: (count: number) => `${count} more dreams remain available in your journal.`, openDream: (title: string) => `Open dream: ${title}`,
  },
  fr: {
    eyebrow: 'Votre mémoire onirique', title: 'Journal',
    saved: 'Enregistré sur cet appareil', neutralSaved: 'Bilan enregistré. Vous pourrez noter un rêve plus tard.',
    profile: 'Ouvrir le profil', capture: 'Noter un rêve', signs: 'Signes oniriques', signsHint: 'Examinez les motifs avant qu’ils puissent guider l’entraînement.',
    atlas: 'Atlas des rêves', atlasHint: 'Voir les signes confirmés et les rêves sources.',
    voice: 'Notes vocales du matin', voiceHint: 'Enregistrez une note locale du matin. Rien n’est envoyé.',
    search: 'Rechercher dans vos rêves', dreamCount: (count: number) => `${count} rêve${count > 1 ? 's' : ''}`,
    empty: 'Vos rêves enregistrés apparaîtront ici.', noResults: 'Aucun rêve ne correspond à cette recherche.', untitled: 'Rêve sans titre',
    more: (count: number) => `${count} autres rêves restent disponibles dans votre journal.`, openDream: (title: string) => `Ouvrir le rêve : ${title}`,
  },
  es: {
    eyebrow: 'Tu memoria onírica', title: 'Diario',
    saved: 'Guardado en este dispositivo', neutralSaved: 'Mañana registrada. Puedes anotar un sueño más tarde.',
    profile: 'Abrir perfil', capture: 'Anotar un sueño', signs: 'Señales oníricas', signsHint: 'Revisa los patrones antes de que puedan guiar el entrenamiento.',
    atlas: 'Atlas de sueños', atlasHint: 'Ver las señales confirmadas y los sueños de origen.',
    voice: 'Notas de voz de la mañana', voiceHint: 'Habla una nota local de la mañana. Nada se envía.',
    search: 'Buscar en tus sueños', dreamCount: (count: number) => `${count} ${count === 1 ? 'sueño' : 'sueños'}`,
    empty: 'Tus sueños guardados aparecerán aquí.', noResults: 'Ningún sueño coincide con esta búsqueda.', untitled: 'Sueño sin título',
    more: (count: number) => `${count} sueños más siguen disponibles en tu diario.`, openDream: (title: string) => `Abrir sueño: ${title}`,
  },
  de: {
    eyebrow: 'Deine Traumerinnerung', title: 'Journal',
    saved: 'Auf diesem Gerät gespeichert', neutralSaved: 'Morgen gespeichert. Du kannst einen Traum später notieren.',
    profile: 'Profil öffnen', capture: 'Traum notieren', signs: 'Traumzeichen', signsHint: 'Prüfe Muster, bevor sie das Training beeinflussen dürfen.',
    atlas: 'Traumatlas', atlasHint: 'Bestätigte Zeichen und ihre Quellträume ansehen.',
    voice: 'Morgendliche Sprachnotizen', voiceHint: 'Sprich eine lokale Morgennotiz. Nichts wird hochgeladen.',
    search: 'Träume durchsuchen', dreamCount: (count: number) => `${count} ${count === 1 ? 'Traum' : 'Träume'}`,
    empty: 'Deine gespeicherten Träume erscheinen hier.', noResults: 'Kein Traum passt zu dieser Suche.', untitled: 'Traum ohne Titel',
    more: (count: number) => `${count} weitere Träume bleiben in deinem Journal verfügbar.`, openDream: (title: string) => `Traum öffnen: ${title}`,
  },
  it: {
    eyebrow: 'La tua memoria onirica', title: 'Diario',
    saved: 'Salvato su questo dispositivo', neutralSaved: 'Mattina registrata. Potrai annotare un sogno più tardi.',
    profile: 'Apri profilo', capture: 'Annota un sogno', signs: 'Segnali onirici', signsHint: 'Rivedi gli schemi prima che possano guidare l’allenamento.',
    atlas: 'Atlante dei sogni', atlasHint: 'Vedi i segni confermati e i sogni da cui nascono.',
    voice: 'Note vocali del mattino', voiceHint: 'Parla una nota locale del mattino. Nulla viene caricato.',
    search: 'Cerca nei tuoi sogni', dreamCount: (count: number) => `${count} ${count === 1 ? 'sogno' : 'sogni'}`,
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

// Lucid derives titles from the first line. Keep that line intact in the
// heading, and use only the remaining lines as a preview. A distinct title
// supplied by another source should leave the entire transcript available.
function dreamText(dream: LucidObservation) {
  const title = dream.title.trim();
  const transcript = dream.transcript.trim();
  const [first, ...rest] = transcript.split('\n');
  if (title && title === truncateLucidTextAtWordBoundary(first, 80)) {
    return { title: first, preview: rest.join('\n').trim() };
  }
  return { title, preview: transcript };
}

export default function LucidJournalScreen() {
  const { dreams, loaded } = useLucidObservations();
  const { content, userScope } = useLucidTrainer();
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const copy = COPY[content.locale];
  const [confirmation, setConfirmation] = useState<'saved' | 'neutralSaved' | null>(null);
  const [query, setQuery] = useState('');
  useFocusEffect(useCallback(() => {
    const message = takeLucidMorningConfirmation(userScope);
    if (!message) return;
    setQuery('');
    setConfirmation(message);
  }, [userScope]));
  useEffect(() => {
    if (!confirmation) return;
    const timeout = setTimeout(() => setConfirmation(null), 5000);
    return () => clearTimeout(timeout);
  }, [confirmation]);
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

  const renderDream = (dream: LucidObservation, featured: boolean) => {
    const { title, preview } = dreamText(dream);
    const fallback = dream.voiceCapture ? copy.voice : copy.untitled;
    const date = new Intl.DateTimeFormat(content.locale, { dateStyle: 'medium' }).format(dream.occurredAt);
    return (
      <LucidCard
        accessibilityLabel={copy.openDream(dream.title.trim() || fallback)}
        key={dream.id}
        onPress={() => router.push(`/lucid/observation?id=${encodeURIComponent(dream.id)}`)}
        style={styles.dreamCard}
        testID={`lucid-journal-dream-${dream.id}`}
      >
        <View style={styles.dreamHeader}>
          <Ionicons color={palette.accent} name={dream.voiceCapture ? 'mic-outline' : 'moon-outline'} size={LucidIcon.sm} />
          <Text style={[styles.date, { color: palette.textMuted }]}>{date}</Text>
          <Ionicons color={palette.accent} name="chevron-forward" size={LucidIcon.sm} />
        </View>
        <Text numberOfLines={featured ? 4 : 3} style={[featured ? styles.featuredTitle : styles.cardTitle, { color: palette.text }]}>
          {title || fallback}
        </Text>
        {preview ? (
          <Text numberOfLines={3} style={[styles.cardBody, { color: palette.textSecondary }]}>
            {preview}
          </Text>
        ) : null}
      </LucidCard>
    );
  };

  return (
    <LucidScreen
      bottomInset={LUCID_TAB_BAR_INSET}
      eyebrow={copy.eyebrow}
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
      {confirmation ? (
        <View style={[styles.confirmation, { backgroundColor: palette.successSoft }]} testID="lucid-journal-saved">
          <Ionicons color={palette.success} name="checkmark-circle-outline" size={LucidIcon.md} />
          <Text accessibilityLiveRegion="polite" style={[styles.confirmationText, { color: palette.success }]}>
            {copy[confirmation]}
          </Text>
        </View>
      ) : null}
      <LucidButton
        icon="create-outline"
        label={copy.capture}
        onPress={() => router.push('/lucid/morning')}
        testID="lucid-journal-capture"
      />
      {dreams.length > 0 ? (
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
          <View><LucidPill label={copy.dreamCount(filteredDreams.length)} tone="neutral" /></View>
        </View>
      ) : null}

      {!loaded ? (
        <Text accessibilityLiveRegion="polite" style={[styles.empty, { color: palette.textSecondary }]}>
          {content.chrome.common.loading}
        </Text>
      ) : null}
      {loaded && visibleDreams.length === 0 ? (
        <View style={styles.emptyState}>
          {dreams.length === 0 ? (
            <Image
              source={require('@/assets/images/lucid/today-dream-atlas.webp')}
              accessible={false}
              contentFit="cover"
              style={styles.art}
            />
          ) : null}
          <Text style={[styles.empty, { color: palette.textSecondary }]}>
            {dreams.length === 0 ? copy.empty : copy.noResults}
          </Text>
        </View>
      ) : null}
      {visibleDreams[0] ? renderDream(visibleDreams[0], true) : null}
      {!normalizedQuery ? (
        <View style={styles.tools}>
          {([
            { id: 'signs', icon: 'shapes-outline', title: copy.signs, hint: copy.signsHint, route: '/lucid/dream-signs' },
            { id: 'atlas', icon: 'map-outline', title: copy.atlas, hint: copy.atlasHint, route: '/lucid/dream-atlas' },
            { id: 'voice', icon: 'mic-outline', title: copy.voice, hint: copy.voiceHint, route: '/lucid/morning-voice' },
          ] as const).map(tool => (
            <LucidCard
              key={tool.id}
              accessibilityLabel={`${tool.title}. ${tool.hint}`}
              onPress={() => router.push(tool.route as never)}
              style={styles.tool}
              testID={`lucid-journal-${tool.id}`}
            >
              <Ionicons color={palette.accent} name={tool.icon} size={LucidIcon.lg} />
              <Text style={[styles.toolTitle, { color: palette.text }]}>{tool.title}</Text>
            </LucidCard>
          ))}
        </View>
      ) : null}
      {visibleDreams.slice(1).map(dream => renderDream(dream, false))}
      {hiddenCount > 0 ? (
        <LucidButton label={copy.more(hiddenCount)} onPress={() => setVisibleCount(count => count + PAGE_SIZE)} testID="lucid-journal-more" />
      ) : null}
    </LucidScreen>
  );
}

const styles = StyleSheet.create({
  tools: { flexDirection: 'row', flexWrap: 'wrap', gap: LucidSpace.sm },
  tool: { flexBasis: 94, flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: LucidSpace.sm, padding: LucidSpace.sm },
  toolTitle: { fontFamily: 'Outfit_500Medium', fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1], textAlign: 'center' },
  confirmation: { flexDirection: 'row', alignItems: 'center', borderRadius: LucidRadius.md, gap: LucidSpace.sm, padding: LucidSpace.md },
  confirmationText: { flex: 1, fontFamily: 'Outfit_500Medium', fontSize: LucidType.bodySm[0], lineHeight: LucidType.bodySm[1] },
  emptyState: { gap: LucidSpace.sm },
  art: { width: '100%', height: 156, borderRadius: LucidRadius.lg },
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
    minWidth: 0,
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
    alignItems: 'center',
    gap: LucidSpace.md,
  },
  featuredTitle: { fontFamily: 'Fraunces_400Regular', fontSize: LucidType.h2[0], lineHeight: LucidType.h2[1] },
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
    flex: 1,
    fontFamily: 'Outfit_500Medium',
    fontSize: LucidType.caption[0],
    lineHeight: LucidType.caption[1],
  },
});
