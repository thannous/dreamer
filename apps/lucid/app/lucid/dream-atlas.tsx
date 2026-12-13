import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { type Href, router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Alert, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';

import {
  LucidButton,
  LucidCard,
  LucidDisclosure,
  LucidIconAction,
  LucidPill,
  LucidScreen,
  LucidSectionHeader,
} from '@/apps/lucid/core/ui/LucidUI';
import {
  getLucidPalette,
  LucidIcon,
  LucidPress,
  LucidRadius,
  LucidScene,
  LucidSpace,
  LucidType,
} from '@/apps/lucid/core/theme';
import { useLucidObservations, useLucidTrainer } from '@/apps/lucid/core/context/LucidTrainerContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useLucidDreamAtlas } from '@/apps/lucid/features/dream-atlas/useLucidDreamAtlas';
import { useLucidReducedMotion } from '@/apps/lucid/core/hooks/useLucidReducedMotion';
import { lucidArtworkDepth } from '@/apps/lucid/core/ui/LucidArtworkEdge';
import { LucidAtlasConstellation } from '@/apps/lucid/features/dream-atlas/LucidAtlasConstellation';
import { resolveLucidDreamAtlasRehearsalSignId, type LucidDreamAtlasNode } from '@/apps/lucid/features/dream-atlas/model';
import { reconcileLucidDreamSignDecisions } from '@/apps/lucid/core/lib/dreamSigns';
import { closeLucidRoute } from '@/apps/lucid/core/lib/routes';

const COPY = {
  en: {
    title: 'Dream atlas',
    close: 'Close',
    retry: 'Try again',
    empty: 'Confirm a recurring dream sign to start this atlas.',
    emptyCta: 'Review dream signs',
    nodes: 'Signs',
    hidden: 'Hidden',
    visible: 'Visible',
    frequency: (count: number) => `Seen in ${count} ${count === 1 ? 'dream' : 'dreams'}`,
    lastSeen: 'Last appearance',
    sources: 'Source dreams',
    sourceFallback: 'Historical source unavailable',
    map: 'Map of visible signs',
    sharedDreams: (left: string, right: string, count: number) =>
      `${left} · ${right}: ${count} shared ${count === 1 ? 'dream' : 'dreams'}`,
    rename: 'Personal name',
    save: 'Save name',
    hide: 'Hide',
    unhide: 'Show again',
    merge: 'Merge into another sign',
    mergeConfirmTitle: 'Merge these signs?',
    mergeConfirmBody: 'Their source dreams will be kept together. This stays on this device.',
    delete: 'Remove from atlas',
    deleteConfirmTitle: 'Remove this sign?',
    deleteConfirmBody: 'Source dreams are not deleted. Only this atlas entry is removed.',
    cancel: 'Cancel',
    pause: 'Mindful pause',
    repeatScene: (title: string) => `Rehearse this scene: ${title}`,
    first: 'Your first sign',
    linked: 'Your signs are linked',
    starting: 'Your sky awaits',
    allHidden: 'All signs are hidden',
    chosen: 'Selected sign',
    manage: 'Manage this sign',
    rehearse: 'Rehearse',
    privacy: 'These signs and their names stay on this device.',
    sharedCount: (count: number) => `${count} shared ${count === 1 ? 'dream' : 'dreams'}`,
    persistenceFailed: 'The atlas could not be saved on this device. Try again.',
    storageFull: 'This device is out of storage for the atlas.',
    invalidScope: 'This atlas is not available for the current account.',
    invalidMetadata: 'This atlas entry could not be updated.',
    category: {
      person: 'Person',
      place: 'Place',
      object: 'Object',
      emotion: 'Emotion',
      anomaly: 'Anomaly',
      action: 'Action',
    },
    nodeSummary: (label: string, category: string, visibility: string, frequency: string, lastSeen: string) =>
      `${label}. ${category}. ${visibility}. ${frequency}. ${lastSeen}.`,
  },
  fr: {
    title: 'Atlas des rêves',
    close: 'Fermer',
    retry: 'Réessayer',
    empty: 'Confirmez un signe onirique récurrent pour commencer cet atlas.',
    emptyCta: 'Examiner les signes',
    nodes: 'Signes',
    hidden: 'Masqué',
    visible: 'Visible',
    frequency: (count: number) => `Vu dans ${count} rêve${count > 1 ? 's' : ''}`,
    lastSeen: 'Dernière apparition',
    sources: 'Rêves sources',
    sourceFallback: 'Source historique indisponible',
    map: 'Carte des signes visibles',
    sharedDreams: (left: string, right: string, count: number) =>
      `${left} · ${right} : ${count} rêve${count > 1 ? 's' : ''} en commun`,
    rename: 'Nom personnel',
    save: 'Enregistrer le nom',
    hide: 'Masquer',
    unhide: 'Réafficher',
    merge: 'Fusionner dans un autre signe',
    mergeConfirmTitle: 'Fusionner ces signes ?',
    mergeConfirmBody: 'Leurs rêves sources resteront ensemble. Cela reste sur cet appareil.',
    delete: 'Retirer de l’atlas',
    deleteConfirmTitle: 'Retirer ce signe ?',
    deleteConfirmBody: 'Les rêves sources ne sont pas supprimés. Seule cette entrée d’atlas disparaît.',
    cancel: 'Annuler',
    pause: 'Pause attentive',
    repeatScene: (title: string) => `Répéter cette scène : ${title}`,
    first: 'Votre premier signe',
    linked: 'Vos signes reliés',
    starting: 'Votre ciel se dessine',
    allHidden: 'Tous les signes sont masqués',
    chosen: 'Signe choisi',
    manage: 'Gérer ce signe',
    rehearse: 'Répéter',
    privacy: 'Les signes et leurs noms restent sur cet appareil.',
    sharedCount: (count: number) => `${count} rêve${count === 1 ? '' : 's'} en commun`,
    persistenceFailed: 'L’atlas n’a pas pu être enregistré sur cet appareil. Réessayez.',
    storageFull: 'Cet appareil n’a plus assez d’espace pour l’atlas.',
    invalidScope: 'Cet atlas n’est pas disponible pour le compte actuel.',
    invalidMetadata: 'Cette entrée d’atlas n’a pas pu être mise à jour.',
    category: {
      person: 'Personne',
      place: 'Lieu',
      object: 'Objet',
      emotion: 'Émotion',
      anomaly: 'Anomalie',
      action: 'Action',
    },
    nodeSummary: (label: string, category: string, visibility: string, frequency: string, lastSeen: string) =>
      `${label}. ${category}. ${visibility}. ${frequency}. ${lastSeen}.`,
  },
  es: {
    title: 'Atlas de sueños',
    close: 'Cerrar',
    retry: 'Reintentar',
    empty: 'Confirma una señal onírica recurrente para empezar este atlas.',
    emptyCta: 'Revisar señales',
    nodes: 'Señales',
    hidden: 'Oculta',
    visible: 'Visible',
    frequency: (count: number) => `Aparece en ${count} ${count === 1 ? 'sueño' : 'sueños'}`,
    lastSeen: 'Última aparición',
    sources: 'Sueños de origen',
    sourceFallback: 'Fuente histórica no disponible',
    map: 'Mapa de señales visibles',
    sharedDreams: (left: string, right: string, count: number) =>
      `${left} · ${right}: ${count} ${count === 1 ? 'sueño compartido' : 'sueños compartidos'}`,
    rename: 'Nombre personal',
    save: 'Guardar nombre',
    hide: 'Ocultar',
    unhide: 'Mostrar de nuevo',
    merge: 'Fusionar en otra señal',
    mergeConfirmTitle: '¿Fusionar estas señales?',
    mergeConfirmBody: 'Sus sueños de origen se conservarán juntos. Esto permanece en este dispositivo.',
    delete: 'Quitar del atlas',
    deleteConfirmTitle: '¿Quitar esta señal?',
    deleteConfirmBody: 'Los sueños de origen no se eliminan. Solo desaparece esta entrada del atlas.',
    cancel: 'Cancelar',
    pause: 'Pausa atenta',
    repeatScene: (title: string) => `Repetir esta escena: ${title}`,
    first: 'Tu primera señal',
    linked: 'Tus señales conectadas',
    starting: 'Tu cielo toma forma',
    allHidden: 'Todas las señales están ocultas',
    chosen: 'Señal elegida',
    manage: 'Gestionar esta señal',
    rehearse: 'Repetir',
    privacy: 'Las señales y sus nombres se quedan en este dispositivo.',
    sharedCount: (count: number) => `${count} ${count === 1 ? 'sueño compartido' : 'sueños compartidos'}`,
    persistenceFailed: 'No se pudo guardar el atlas en este dispositivo. Inténtalo de nuevo.',
    storageFull: 'Este dispositivo no tiene espacio para el atlas.',
    invalidScope: 'Este atlas no está disponible para la cuenta actual.',
    invalidMetadata: 'No se pudo actualizar esta entrada del atlas.',
    category: {
      person: 'Persona',
      place: 'Lugar',
      object: 'Objeto',
      emotion: 'Emoción',
      anomaly: 'Anomalía',
      action: 'Acción',
    },
    nodeSummary: (label: string, category: string, visibility: string, frequency: string, lastSeen: string) =>
      `${label}. ${category}. ${visibility}. ${frequency}. ${lastSeen}.`,
  },
  de: {
    title: 'Traumatlas',
    close: 'Schließen',
    retry: 'Erneut versuchen',
    empty: 'Bestätige ein wiederkehrendes Traumzeichen, um diesen Atlas zu starten.',
    emptyCta: 'Traumzeichen prüfen',
    nodes: 'Zeichen',
    hidden: 'Ausgeblendet',
    visible: 'Sichtbar',
    frequency: (count: number) => `In ${count} ${count === 1 ? 'Traum' : 'Träumen'} gesehen`,
    lastSeen: 'Letztes Erscheinen',
    sources: 'Quellträume',
    sourceFallback: 'Historische Quelle nicht verfügbar',
    map: 'Karte sichtbarer Zeichen',
    sharedDreams: (left: string, right: string, count: number) =>
      `${left} · ${right}: ${count} ${count === 1 ? 'gemeinsamer Traum' : 'gemeinsame Träume'}`,
    rename: 'Persönlicher Name',
    save: 'Name speichern',
    hide: 'Ausblenden',
    unhide: 'Wieder anzeigen',
    merge: 'In ein anderes Zeichen mergen',
    mergeConfirmTitle: 'Diese Zeichen mergen?',
    mergeConfirmBody: 'Ihre Quellträume bleiben zusammen. Das bleibt auf diesem Gerät.',
    delete: 'Aus dem Atlas entfernen',
    deleteConfirmTitle: 'Dieses Zeichen entfernen?',
    deleteConfirmBody: 'Quellträume werden nicht gelöscht. Nur dieser Atlas-Eintrag verschwindet.',
    cancel: 'Abbrechen',
    pause: 'Achtsame Pause',
    repeatScene: (title: string) => `Diese Szene wiederholen: ${title}`,
    first: 'Dein erstes Zeichen',
    linked: 'Deine Zeichen im Zusammenhang',
    starting: 'Dein Himmel entsteht',
    allHidden: 'Alle Zeichen sind ausgeblendet',
    chosen: 'Gewähltes Zeichen',
    manage: 'Zeichen verwalten',
    rehearse: 'Üben',
    privacy: 'Die Zeichen und ihre Namen bleiben auf diesem Gerät.',
    sharedCount: (count: number) => `${count} ${count === 1 ? 'gemeinsamer Traum' : 'gemeinsame Träume'}`,
    persistenceFailed: 'Der Atlas konnte auf diesem Gerät nicht gespeichert werden. Versuche es erneut.',
    storageFull: 'Auf diesem Gerät ist kein Speicher mehr für den Atlas frei.',
    invalidScope: 'Dieser Atlas ist für das aktuelle Konto nicht verfügbar.',
    invalidMetadata: 'Dieser Atlas-Eintrag konnte nicht aktualisiert werden.',
    category: {
      person: 'Person',
      place: 'Ort',
      object: 'Objekt',
      emotion: 'Emotion',
      anomaly: 'Anomalie',
      action: 'Handlung',
    },
    nodeSummary: (label: string, category: string, visibility: string, frequency: string, lastSeen: string) =>
      `${label}. ${category}. ${visibility}. ${frequency}. ${lastSeen}.`,
  },
  it: {
    title: 'Atlante dei sogni',
    close: 'Chiudi',
    retry: 'Riprova',
    empty: 'Conferma un segnale onirico ricorrente per iniziare questo atlante.',
    emptyCta: 'Rivedi i segnali',
    nodes: 'Segnali',
    hidden: 'Nascosto',
    visible: 'Visibile',
    frequency: (count: number) => `Presente in ${count} ${count === 1 ? 'sogno' : 'sogni'}`,
    lastSeen: 'Ultima comparsa',
    sources: 'Sogni di origine',
    sourceFallback: 'Fonte storica non disponibile',
    map: 'Mappa dei segnali visibili',
    sharedDreams: (left: string, right: string, count: number) =>
      `${left} · ${right}: ${count} ${count === 1 ? 'sogno in comune' : 'sogni in comune'}`,
    rename: 'Nome personale',
    save: 'Salva nome',
    hide: 'Nascondi',
    unhide: 'Mostra di nuovo',
    merge: 'Unisci in un altro segnale',
    mergeConfirmTitle: 'Unire questi segnali?',
    mergeConfirmBody: 'I sogni di origine resteranno insieme. Resta su questo dispositivo.',
    delete: 'Rimuovi dall’atlante',
    deleteConfirmTitle: 'Rimuovere questo segnale?',
    deleteConfirmBody: 'I sogni di origine non vengono eliminati. Scompare solo questa voce dell’atlante.',
    cancel: 'Annulla',
    pause: 'Pausa consapevole',
    repeatScene: (title: string) => `Ripeti questa scena: ${title}`,
    first: 'Il tuo primo segnale',
    linked: 'I tuoi segnali collegati',
    starting: 'Il tuo cielo prende forma',
    allHidden: 'Tutti i segnali sono nascosti',
    chosen: 'Segnale scelto',
    manage: 'Gestisci questo segnale',
    rehearse: 'Ripeti',
    privacy: 'I segnali e i loro nomi restano su questo dispositivo.',
    sharedCount: (count: number) => `${count} ${count === 1 ? 'sogno in comune' : 'sogni in comune'}`,
    persistenceFailed: 'L’atlante non è stato salvato su questo dispositivo. Riprova.',
    storageFull: 'Questo dispositivo non ha spazio per l’atlante.',
    invalidScope: 'Questo atlante non è disponibile per l’account attuale.',
    invalidMetadata: 'Questa voce dell’atlante non è stata aggiornata.',
    category: {
      person: 'Persona',
      place: 'Luogo',
      object: 'Oggetto',
      emotion: 'Emozione',
      anomaly: 'Anomalia',
      action: 'Azione',
    },
    nodeSummary: (label: string, category: string, visibility: string, frequency: string, lastSeen: string) =>
      `${label}. ${category}. ${visibility}. ${frequency}. ${lastSeen}.`,
  },
} as const;

function persistenceCopy(
  copy: (typeof COPY)[keyof typeof COPY],
  reason: string | null
) {
  if (reason === 'storage_full') return copy.storageFull;
  if (reason === 'invalid_scope') return copy.invalidScope;
  if (reason === 'invalid_metadata') return copy.invalidMetadata;
  return copy.persistenceFailed;
}

function formatDate(value: number, locale: string) {
  if (!Number.isFinite(value) || value <= 0) return '—';
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(new Date(value));
  } catch {
    return new Date(value).toDateString();
  }
}

function formatCategory(
  copy: (typeof COPY)[keyof typeof COPY],
  category: keyof (typeof COPY)['en']['category'] | null | undefined
) {
  return category ? copy.category[category] : '—';
}

const MAX_VISIBLE_GRAPH_NODES = 12;

const SCENES = {
  mild: require('@/assets/images/lucid/program-mild-destination.webp'),
  ssild: require('@/assets/images/lucid/program-ssild-destination.webp'),
  wbtb: require('@/assets/images/lucid/program-wbtb-destination.webp'),
  journal: require('@/assets/images/lucid/today-dream-atlas.webp'),
};

function confirmAtlasChange(title: string, message: string, cancel: string, action: string, perform: () => void) {
  // React Native Web does not implement Alert.
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm?.(`${title}\n\n${message}`)) perform();
    return;
  }
  Alert.alert(title, message, [
    { text: cancel, style: 'cancel' },
    { text: action, style: 'destructive', onPress: perform },
  ]);
}

export default function LucidDreamAtlasScreen() {
  const { dreams, loaded } = useLucidObservations();
  const { content, state, dreamSignCandidates } = useLucidTrainer();
  const { colors, mode } = useTheme();
  const palette = getLucidPalette(colors, mode);
  const reduceMotion = useLucidReducedMotion();
  const copy = COPY[content.locale];
  const [skyHeight, setSkyHeight] = useState<number>();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ nodeId: string; value: string } | null>(null);
  const [linkedId, setLinkedId] = useState<string | null>(null);
  const [fromList, setFromList] = useState(false);
  const { fontScale } = useWindowDimensions();

  const signs = useMemo(() => {
    const candidates = dreamSignCandidates;
    return reconcileLucidDreamSignDecisions(candidates, state?.dreamSignDecisions ?? []);
  }, [dreamSignCandidates, state?.dreamSignDecisions]);

  const atlas = useLucidDreamAtlas({
    signs,
  });

  const nodes = atlas.snapshot?.nodes ?? [];
  const visible = nodes.filter((node) => !node.hidden);
  const selected = nodes.find((node) => node.id === selectedId) ?? visible[0] ?? nodes[0];
  const draftName = selected
    ? draft?.nodeId === selected.id
      ? draft.value
      : selected.label
    : '';
  const dreamsById = useMemo(
    () => new Map(dreams.map((dream) => [String(dream.id), dream] as const)),
    [dreams]
  );

  const techniques = useMemo(
    () => new Map((state?.experiments ?? []).map(({ id, technique }) => [id, technique] as const)),
    [state?.experiments]
  );

  // The list always contains every sign. Keep a sign chosen there on the bounded map, too.
  const graphNodes = visible.slice(0, MAX_VISIBLE_GRAPH_NODES);
  if (selected && !selected.hidden && !graphNodes.includes(selected)) {
    graphNodes[graphNodes.length - 1] = selected;
  }
  const loading = !loaded || atlas.isLoading;
  const showMap = !loading && !atlas.error && !reduceMotion && fontScale < 1.3 && visible.length > 0;
  const inlineDetail = fromList || !showMap;
  const sourceIds = new Set(selected?.sourceDreamIds);
  const relations = !selected || selected.hidden ? [] : graphNodes
    .filter((node) => node.id !== selected.id)
    .map((node) => ({ node, shared: node.sourceDreamIds.filter((id) => sourceIds.has(id)) }))
    .filter(({ shared }) => shared.length > 0);
  const linked = relations.find(({ node }) => node.id === linkedId);
  const pair = showMap && visible.length === 2;
  const busy = atlas.isMutating;
  const canSaveName = Boolean(
    selected && draftName.trim().length > 0 && draftName.trim() !== selected.label
  );

  const runAtlasAction = (work: () => Promise<void>) => {
    void Promise.resolve(work()).catch(() => undefined);
  };

  const selectNode = (nodeId: string | null, list = false) => {
    setSelectedId(nodeId);
    setLinkedId(null);
    setDraft(null);
    setFromList(list);
  };

  const lastSeen = (node: LucidDreamAtlasNode) =>
    `${copy.lastSeen}: ${formatDate(node.lastAppearanceAt, content.locale)}`;
  const summary = (node: LucidDreamAtlasNode) => copy.nodeSummary(
    node.label,
    formatCategory(copy, node.category),
    node.hidden ? copy.hidden : copy.visible,
    copy.frequency(node.distinctDreamCount),
    lastSeen(node)
  );
  const close = () => closeLucidRoute(router, '/lucid/(tabs)/journal');
  const heading = !nodes.length ? copy.starting : !visible.length ? copy.allHidden :
    nodes.length === 1 ? copy.first : relations.length ? copy.linked : copy.map;

  const links = selected && relations.length > 0 ? (
    <View style={styles.relations} testID="lucid-dream-atlas-map-relations">
      {relations.map(({ node, shared }) => {
        const active = linkedId === node.id;
        const label = copy.sharedDreams(selected.label, node.label, shared.length);
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={label}
            aria-pressed={active}
              accessibilityState={{ selected: active }}
            key={node.id}
            onPress={() => {
              setLinkedId(active ? null : node.id);
              if (pair) setFromList(false);
            }}
            style={({ pressed }) => [
              styles.relation, {
                backgroundColor: pair ? LucidScene.surface : palette.surfaceRaised,
                borderColor: pair ? LucidScene.accent : palette.borderInteractive,
              },
              pressed && styles.pressed,
            ]}
            testID={`lucid-dream-atlas-map-relation-${node.id}`}
          >
            <Text style={[styles.meta, { color: pair ? LucidScene.text : palette.text }]}>
              {pair ? copy.sharedCount(shared.length) : label}
            </Text>
            <Ionicons name={active ? 'close' : 'filter-outline'} color={pair ? LucidScene.accent : palette.accent} size={LucidIcon.sm} />
          </Pressable>
        );
      })}
    </View>
  ) : null;

  const detail = selected ? (
    <View style={styles.detail} key={selected.id} testID={`lucid-dream-atlas-detail-${selected.id}`}>
      {!inlineDetail ? (
        <View accessibilityLiveRegion="polite">
          <Text style={[styles.label, { color: palette.accent }]}>{copy.chosen}</Text>
          <Text accessibilityRole="header" style={[styles.signTitle, { color: palette.text }]}>{selected.label}</Text>
        </View>
      ) : null}
      {!pair ? links : null}
      <Text style={[styles.label, { color: palette.textMuted }]}>{copy.sources}</Text>
      {(linked?.shared ?? selected.sourceDreamIds).map((sourceId) => {
        const dream = dreamsById.get(sourceId);
        const sourceTitle = dream?.title?.trim() || copy.sourceFallback;
        const technique = dream ? techniques.get(dream.provenance.experimentId) : null;
        const rehearsalSignId = dream
          ? resolveLucidDreamAtlasRehearsalSignId({
              nodeId: selected.id,
              sourceDreamId: sourceId,
              signs,
              preferences: atlas.snapshot?.preferences,
            })
          : null;
        return (
          <View
            key={sourceId}
            style={[styles.row, { borderColor: palette.border }]}
            testID={`lucid-dream-atlas-source-row-${sourceId}`}
          >
            <Pressable
              accessibilityRole="link"
              accessibilityState={{ disabled: !dream }}
              disabled={!dream}
              onPress={() => router.push(`/lucid/observation?id=${encodeURIComponent(sourceId)}` as Href)}
              style={({ pressed }) => [styles.source, pressed && styles.pressed]}
              testID={`lucid-dream-atlas-source-${sourceId}`}
            >
              <Image accessible={false} style={styles.thumb} source={SCENES[technique ?? 'journal']} />
              <View style={styles.sourceText}>
                <Text numberOfLines={2} style={[styles.body, { color: palette.text }]}>{sourceTitle}</Text>
                {dream ? (
                  <Text style={[styles.meta, { color: palette.textMuted }]}>{formatDate(dream.occurredAt, content.locale)}{technique ? ` · ${technique.toUpperCase()}` : ''}</Text>
                ) : null}
              </View>
            </Pressable>
            {rehearsalSignId ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={copy.repeatScene(sourceTitle)}
                onPress={() =>
                  router.push(
                    `/lucid/dream-rehearsal?dreamId=${encodeURIComponent(sourceId)}&signId=${encodeURIComponent(rehearsalSignId)}` as Href
                  )}
                style={({ pressed }) => [styles.repeat, pressed && styles.pressed]}
                testID={`lucid-dream-atlas-rehearse-${sourceId}`}
              >
                <Ionicons name="repeat" color={palette.accent} size={LucidIcon.md} />
                <Text style={[styles.meta, { color: palette.accent }]}>{copy.rehearse}</Text>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      <LucidButton
        label={copy.pause}
        icon="eye-outline"
        onPress={() => router.push(`/lucid/reality-check?signId=${encodeURIComponent(selected.id)}` as Href)}
      />
      <LucidDisclosure title={copy.manage} testID="lucid-dream-atlas-manage">
        <TextInput
          accessibilityLabel={copy.rename}
          editable={!busy}
          maxLength={80}
          onChangeText={(value) => setDraft({ nodeId: selected.id, value })}
          placeholder={copy.rename}
          placeholderTextColor={palette.textMuted}
          style={[
            styles.input,
            { backgroundColor: palette.surfaceRaised, borderColor: palette.borderInteractive, color: palette.text },
          ]}
          testID="lucid-dream-atlas-rename"
          value={draftName}
        />
        <LucidButton
          label={copy.save}
          loading={busy}
          disabled={!canSaveName}
          onPress={() => runAtlasAction(() => atlas.renameNode(selected.id, draftName.trim()))}
        />
        <LucidButton
          label={selected.hidden ? copy.unhide : copy.hide}
          loading={busy}
          onPress={() =>
            runAtlasAction(() => (selected.hidden ? atlas.unhideNode(selected.id) : atlas.hideNode(selected.id)))
          }
          variant="secondary"
        />
        {nodes.length > 1 ? (
          <LucidDisclosure title={copy.merge} testID="lucid-dream-atlas-merge">
            {nodes.filter((node) => node.id !== selected.id).map((node) => (
              <LucidButton
                key={node.id}
                label={node.label}
                loading={busy}
                onPress={() => confirmAtlasChange(copy.mergeConfirmTitle, copy.mergeConfirmBody, copy.cancel, copy.merge, () => {
                  runAtlasAction(async () => {
                    await atlas.mergeNodes(selected.id, node.id);
                    selectNode(node.id);
                  });
                })}
                variant="secondary"
              />
            ))}
          </LucidDisclosure>
        ) : null}
        <LucidButton
          label={copy.delete}
          loading={busy}
          onPress={() => confirmAtlasChange(copy.deleteConfirmTitle, copy.deleteConfirmBody, copy.cancel, copy.delete, () => {
            runAtlasAction(async () => {
              await atlas.deleteNode(selected.id);
              selectNode(null);
            });
          })}
          variant="danger"
        />
      </LucidDisclosure>
    </View>
  ) : null;

  const sky = !loading && !atlas.error && (showMap || !visible.length);
  return (
    <LucidScreen
      contentStyle={sky ? styles.fullBleed : undefined}
      darkTop={sky ? lucidArtworkDepth(skyHeight, 0, 0) : undefined}
      testID="lucid-dream-atlas"
      title={sky ? undefined : copy.title}
      trailing={sky ? undefined : <LucidIconAction icon="close" label={copy.close} onPress={close} />}
    >
      {sky ? (
        <LucidAtlasConstellation
          onLayout={({ nativeEvent }) => setSkyHeight(nativeEvent.layout.height)}
          nodes={graphNodes}
          linkedIds={new Set(relations.map(({ node }) => node.id))}
          selectedId={selected?.id}
          title={copy.title}
          heading={heading}
          onClose={close}
          close={copy.close}
          selectNode={selectNode}
          summary={summary}
          fadeColor={palette.background}
          pairAction={pair ? links : null}
        />
      ) : null}

      <View style={[styles.content, sky && styles.inset]}>
        {loading ? (
          <Text accessibilityLiveRegion="polite" style={[styles.body, { color: palette.textSecondary }]}>
            {content.chrome.common.loading}
          </Text>
        ) : null}
        {atlas.error ? (
          <LucidCard style={styles.detail}>
            <Text style={[styles.body, { color: palette.textSecondary }]}>
              {persistenceCopy(copy, atlas.error)}
            </Text>
            <LucidButton label={copy.retry} onPress={() => runAtlasAction(atlas.refresh)} />
          </LucidCard>
        ) : null}
        {!loading && !atlas.error && nodes.length === 0 ? (
          <View style={styles.detail}>
            <Text style={[styles.body, { color: palette.textSecondary }]}>{copy.empty}</Text>
            <LucidButton label={copy.emptyCta} onPress={() => router.push('/lucid/dream-signs' as Href)} />
          </View>
        ) : null}

        {!inlineDetail ? detail : null}
        {nodes.length > 0 ? (
          <LucidSectionHeader action={<LucidPill label={String(nodes.length)} tone="neutral" />} title={copy.nodes} />
        ) : null}
        {nodes.map((node) => {
          const active = selected?.id === node.id;
          const label = summary(node);
          return (
            <View key={node.id}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                aria-pressed={active}
                aria-expanded={active && inlineDetail}
                accessibilityState={{ selected: active, expanded: active && inlineDetail }}
                onPress={() => selectNode(node.id, true)}
                style={({ pressed }) => [
                  styles.row,
                  { borderColor: active ? palette.accent : palette.border },
                  pressed && styles.pressed,
                ]}
                testID={`lucid-dream-atlas-node-${node.id}`}
              >
                <Text testID={`lucid-dream-atlas-node-summary-${node.id}`} style={styles.srOnly}>
                  {label}
                </Text>
                <View style={styles.sourceText}>
                  <Text style={[styles.body, { color: palette.text }]}>{node.label}</Text>
                  <Text style={[styles.meta, { color: palette.textSecondary }]}>{copy.frequency(node.distinctDreamCount)}</Text>
                  <Text
                    testID={`lucid-dream-atlas-node-meta-${node.id}`}
                    style={[styles.meta, { color: palette.textMuted }]}
                  >
                    {formatCategory(copy, node.category)} · {lastSeen(node)}
                  </Text>
                </View>
                {node.hidden ? <LucidPill label={copy.hidden} tone="neutral" /> : null}
                <Ionicons name={active ? 'checkmark-circle-outline' : 'chevron-forward'} size={LucidIcon.md} color={palette.accent} />
              </Pressable>
              {active && inlineDetail ? detail : null}
            </View>
          );
        })}
        <View style={styles.privacy}>
          <Ionicons color={palette.accent} name="phone-portrait-outline" size={LucidIcon.md} />
          <Text style={[styles.meta, styles.sourceText, { color: palette.textSecondary }]}>{copy.privacy}</Text>
        </View>
      </View>
    </LucidScreen>
  );
}

const styles = StyleSheet.create({
  fullBleed: { paddingTop: 0, paddingHorizontal: 0 },
  content: { gap: LucidSpace.md },
  inset: { paddingHorizontal: LucidSpace.gutter },
  privacy: { flexDirection: 'row', gap: LucidSpace.sm, alignItems: 'center', marginTop: LucidSpace.md },
  body: { fontFamily: 'Outfit_500Medium', fontSize: LucidType.body[0], lineHeight: LucidType.body[1] },
  detail: { gap: LucidSpace.md, paddingBottom: LucidSpace.lg },
  relations: { gap: LucidSpace.xs, maxWidth: '100%' },
  relation: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: LucidRadius.xl, gap: LucidSpace.sm, paddingHorizontal: LucidSpace.md,
  },
  signTitle: {
    fontFamily: 'Fraunces_400Regular',
    fontSize: LucidType.h1[0],
    lineHeight: LucidType.h1[1],
    marginTop: LucidSpace.xs,
  },
  meta: {
    flexShrink: 1, fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.caption[0], lineHeight: LucidType.caption[1],
  },
  label: {
    fontFamily: 'Outfit_700Bold', fontSize: LucidType.overline[0], lineHeight: LucidType.overline[1],
    textTransform: 'uppercase', letterSpacing: 1.3,
  },
  row: {
    borderTopWidth: 1, paddingVertical: LucidSpace.sm, flexDirection: 'row', alignItems: 'center', gap: LucidSpace.sm,
  },
  source: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: LucidSpace.md, minHeight: 52 },
  thumb: { width: 48, height: 56, borderRadius: LucidRadius.sm },
  sourceText: { flex: 1, gap: LucidSpace.xs },
  repeat: { minWidth: 56, minHeight: 52, maxWidth: '32%', alignItems: 'center', justifyContent: 'center' },
  input: {
    borderWidth: 1,
    borderRadius: LucidRadius.md,
    paddingHorizontal: LucidSpace.md,
    paddingVertical: LucidSpace.sm,
    fontFamily: 'Outfit_400Regular',
    fontSize: LucidType.body[0],
    lineHeight: LucidType.body[1],
  },
  pressed: { opacity: LucidPress.opacity },
  srOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
