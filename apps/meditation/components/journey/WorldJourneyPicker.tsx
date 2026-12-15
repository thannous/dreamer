import { Image, type ImageProps } from 'expo-image';
import { Pressable, View, useWindowDimensions, type GestureResponderEvent } from 'react-native';
import * as Haptics from 'expo-haptics';
import React from 'react';

import { IconSymbol, Text } from '@/components/ui';
import { NightTheme, Themes } from '@/constants/theme';
import type { MeditationWorld, WorldId } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import type { WorldAccess, WorldPurchaseResourceStatus } from '@/context/WorldPurchaseContext';

/** Each name is a 48 pt row of its own, so wrapped rows never share a target;
 * the slop only widens the short names sideways. */
const HIT_SLOP = { left: 6, right: 6 } as const;
const PRESS_RETENTION = { top: 12, bottom: 12, left: 12, right: 12 } as const;
/** A soft night halo keeps short copy legible where it crosses a highlight
 * of a dark artwork. Light artworks already carry dark text. */
export const ARTWORK_TEXT_HALO = {
  textShadowColor: NightTheme.background,
  textShadowOffset: { width: 0, height: 0 },
  textShadowRadius: 10,
} as const;
export const ACTIVE_JOURNEY_CTA_TEST_ID = 'home.journey.cta';
/** Literal IDs keep the automation anchors stable and searchable while the
 * names are still rendered from the world registry. */
export const WORLD_JOURNEY_TEST_ID: Record<WorldId, string> = {
  constellation: 'home.world-switcher.constellation',
  dawn: 'home.world-switcher.dawn',
  forest: 'home.world-switcher.forest',
  tide: 'home.world-switcher.tide',
  sanctuary: 'home.world-switcher.sanctuary',
  cloud: 'home.world-switcher.cloud',
};

type Props = {
  worlds: readonly MeditationWorld[];
  selectedWorldId: WorldId;
  previewedWorldId?: WorldId | null;
  onSelect: (worldId: WorldId) => void;
  isWorldOwned: (worldId: WorldId) => boolean;
  worldAccess?: (worldId: WorldId) => WorldAccess;
  offersStatus?: WorldPurchaseResourceStatus;
  priceForWorld: (worldId: WorldId) => string | undefined;
  /** Appearance of the artwork the index sits on, for the lock glyph. */
  appearance?: MeditationWorld['appearance'];
  accessibilityLabel?: string;
  testID?: string;
};

function WorldIndexEntry({
  world,
  selected,
  previewed,
  isWorldOwned,
  worldAccess,
  offersStatus,
  priceForWorld,
  onSelect,
  appearance,
  testID,
}: {
  world: MeditationWorld;
  selected: boolean;
  previewed: boolean;
  isWorldOwned: (worldId: WorldId) => boolean;
  worldAccess?: (worldId: WorldId) => WorldAccess;
  offersStatus?: WorldPurchaseResourceStatus;
  priceForWorld: (worldId: WorldId) => string | undefined;
  onSelect: (worldId: WorldId) => void;
  appearance: MeditationWorld['appearance'];
  testID?: string;
}) {
  const { t } = useTranslation();
  const { width, fontScale } = useWindowDimensions();
  const singleColumn = width < 405 || fontScale > 1.15;
  const name = t(world.nameKey);
  const purchasable = world.access === 'purchase';
  const owned = purchasable && isWorldOwned(world.id);
  const access = worldAccess?.(world.id) ?? (owned ? 'owned' : purchasable ? 'not-owned' : 'free');
  const locked = purchasable && access === 'not-owned';
  const priceLabel = priceForWorld(world.id);
  const offerLabel =
    priceLabel ??
    t(offersStatus === 'loading' ? 'world.purchase.offer.checking' : 'world.purchase.offer.unavailable');
  const commercialHint = priceLabel
    ? `${t('world.purchase.oneTime')}. ${priceLabel}`
    : offerLabel;
  const ownedLabel = t('world.purchase.owned');
  const accessibilityHint = locked ? commercialHint : owned ? ownedLabel : undefined;
  const highlighted = selected || previewed;

  const handlePress = (_event: GestureResponderEvent) => {
    if (highlighted) return;
    Haptics.selectionAsync().catch(() => {});
    onSelect(world.id);
  };

  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={name}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: selected, selected }}
      hitSlop={HIT_SLOP}
      pressRetentionOffset={PRESS_RETENTION}
      onPress={handlePress}
      className="min-h-12 flex-row items-center gap-2 py-1.5"
      style={{ width: singleColumn ? '100%' : '48%' }}
      testID={testID}>
      <Image source={world.thumbnail as ImageProps['source']} accessible={false}
        testID={testID ? `${testID}.preview` : undefined}
        style={{ width: 44, height: 44, borderRadius: 22,
          borderColor: highlighted ? Themes[appearance].accent : Themes[appearance].divider,
          borderWidth: highlighted ? 2 : 1 }} />
      <Text
        variant={highlighted ? 'label' : 'bodySm'}
        tone="default"
        className="min-w-0 flex-1"
        style={appearance === 'dark' ? ARTWORK_TEXT_HALO : undefined}
        testID={testID ? `${testID}.name` : undefined}>
        {name}
      </Text>
      {selected && !locked ? (
        <View testID={`home.world-switcher.current.${world.id}`}>
          <IconSymbol name="checkmark" size={15} color={Themes[appearance].accentText} />
        </View>
      ) : null}
      {locked ? (
        <View
          className="flex-row items-center gap-1"
          testID={testID ? `${testID}.locked` : undefined}>
          <IconSymbol name="lock.fill" size={11} color={Themes[appearance].textTertiary} />
          {/* Only a price fits beside a name; the loading or unavailable
              sentence stays in the hint and in the recovery card below. */}
          {priceLabel ? (
            <Text variant="caption" tone="faint">
              {priceLabel}
            </Text>
          ) : null}
        </View>
      ) : null}
    </Pressable>
  );
}

/**
 * The home's index of worlds, in the manner of the landing's symbol index: six
 * thumbnail choices with names. Worlds never advance by themselves.
 * A flat, wrapping row has no nested scroll, so a screen reader walks the six
 * radios in visual order, then leaves for the session below.
 */
export function WorldJourneyPicker({
  worlds,
  selectedWorldId,
  previewedWorldId,
  onSelect,
  isWorldOwned,
  worldAccess,
  offersStatus,
  priceForWorld,
  appearance = 'dark',
  accessibilityLabel,
  testID,
}: Props) {
  return (
    <View
      accessible={false}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      importantForAccessibility="no"
      className="mt-3 flex-row flex-wrap justify-between rounded-xl border border-hairline bg-ink-raised px-3 py-1"
      testID={testID}>
      {worlds.map((world) => (
        <WorldIndexEntry
          key={world.id}
          world={world}
          selected={world.id === selectedWorldId}
          previewed={world.id === previewedWorldId}
          isWorldOwned={isWorldOwned}
          worldAccess={worldAccess}
          offersStatus={offersStatus}
          priceForWorld={priceForWorld}
          onSelect={onSelect}
          appearance={appearance}
          testID={testID ? WORLD_JOURNEY_TEST_ID[world.id] : undefined}
        />
      ))}
    </View>
  );
}
