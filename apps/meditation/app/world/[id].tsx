import * as Haptics from 'expo-haptics';
import type { ImageProps } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';

import { PaintedPage } from '@/components/page';
import { Button, IconSymbol, Text } from '@/components/ui';
import { Themes } from '@/constants/theme';
import { DEFAULT_WORLD_ID, isWorldId, WORLD_BY_ID } from '@/constants/worlds';
import { useTranslation } from '@/context/LanguageContext';
import { useWorld } from '@/context/WorldContext';
import { useWorldPurchases } from '@/context/WorldPurchaseContext';
import { useWorldSoundscape } from '@/hooks/useWorldSoundscape';
import type { TranslationKey } from '@/lib/i18n';
import { TID } from '@/lib/testIDs';


export default function WorldPurchaseScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const router = useRouter();
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const { setWorld } = useWorld();
  const {
    ownershipStatus,
    offersStatus,
    isWorldOwned,
    worldAccess,
    offerForWorld,
    retryOwnership,
    retryOffers,
    purchaseWorld,
    restoreWorlds,
  } = useWorldPurchases();
  const worldId = isWorldId(id) ? id : DEFAULT_WORLD_ID;
  const world = WORLD_BY_ID[worldId];
  const colors = Themes[world.appearance];
  const offer = offerForWorld(worldId);
  const access =
    typeof worldAccess === 'function'
      ? worldAccess(worldId)
      : isWorldOwned(worldId)
        ? 'owned'
        : 'not-owned';
  const owned = access === 'free' || access === 'owned';
  const ownershipUnknown = access === 'unknown';
  const largeText = fontScale >= 1.5;
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<TranslationKey | null>(null);
  const [previewRequested, setPreviewRequested] = useState(false);
  const soundscape = useWorldSoundscape(worldId, previewRequested);
  const previewPlaying = previewRequested && soundscape.soundEnabled;
  const worldName = t(world.nameKey);
  const worldCopy = { world: worldName };

  const handlePreviewSound = () => {
    if (!previewRequested) {
      setPreviewRequested(true);
      return;
    }
    soundscape.toggleSound();
  };

  const ctaLabel = useMemo(
    () =>
      owned
        ? t('world.purchase.choose')
        : ownershipUnknown
          ? t(
              ownershipStatus === 'loading'
                ? 'world.purchase.access.checking'
                : 'world.purchase.access.retry'
            )
          : offer
            ? t('world.purchase.buy', { price: offer.priceLabel })
            : t(
                offersStatus === 'loading'
                  ? 'world.purchase.offer.checking'
                  : 'world.purchase.offer.retry'
              ),
    [offer, offersStatus, owned, ownershipStatus, ownershipUnknown, t]
  );

  const enterWorld = async (withSuccessFeedback: boolean) => {
    // `setWorld` updates the shared scene synchronously, then persists it. The
    // native fade therefore reveals the same universe instead of a generic
    // success screen or a mismatched home background.
    const selection = setWorld(worldId);
    if (withSuccessFeedback) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    await selection;
    router.dismissTo('/(drawer)/(tabs)');
  };

  const handleBuy = async () => {
    if (owned) {
      await enterWorld(false);
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      const purchased = await purchaseWorld(worldId);
      if (purchased) {
        await enterWorld(true);
      } else {
        setMessage('world.purchase.error');
      }
    } catch {
      setMessage('world.purchase.error');
    } finally {
      setBusy(false);
    }
  };

  const handlePrimaryAction = async () => {
    if (owned) {
      await handleBuy();
      return;
    }

    setBusy(true);
    setMessage(null);
    try {
      if (ownershipUnknown) {
        await retryOwnership();
      } else if (!offer) {
        await retryOffers();
      } else {
        setBusy(false);
        await handleBuy();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const restored = await restoreWorlds();
      const restoredCurrentWorld = restored.includes(worldId);
      if (restoredCurrentWorld) {
        await enterWorld(true);
      } else {
        setMessage('world.purchase.restore.empty');
      }
    } catch {
      setMessage('world.purchase.error');
    } finally {
      setBusy(false);
    }
  };

  const purchaseActions = (
    <View testID="world.purchase.actions-backing" className="gap-2">
      {access !== 'free' ? (
        <Text variant="bodySm" tone="accent" className="text-center">
          {owned
            ? t('world.purchase.owned')
            : ownershipUnknown
              ? t(
                  ownershipStatus === 'loading'
                    ? 'world.purchase.access.checking'
                    : 'world.purchase.access.unavailable'
                )
              : offersStatus === 'error' && !offer
                ? t('world.purchase.offer.unavailable')
                : t('world.purchase.oneTime')}
        </Text>
      ) : null}

      <Button
        label={ctaLabel}
        arrow={owned || !!offer}
        loading={busy}
        disabled={
          busy ||
          (ownershipUnknown && ownershipStatus === 'loading') ||
          (!owned && !ownershipUnknown && !offer && offersStatus === 'loading')
        }
        onPress={() => void handlePrimaryAction()}
        className="w-full"
        testID={TID.Button.WorldPurchaseBuy}
      />

      {world.access === 'purchase' ? (
        <Button
          label={t('world.purchase.restore')}
          labelVariant="body"
          labelTone="muted"
          variant="ghost"
          size="md"
          disabled={busy}
          onPress={() => void handleRestore()}
          testID={TID.Button.WorldPurchaseRestore}
        />
      ) : null}

      {message ? (
        <Text variant="caption" tone="muted" className="text-center">
          {t(message)}
        </Text>
      ) : null}
    </View>
  );

  return (
    <PaintedPage
      hero
      world={world}
      painting={world.artwork.purchase as ImageProps['source']}
      title={t(world.nameKey)}
      testID={TID.Screen.WorldPurchase}
      back={{ testID: TID.Button.WorldPurchaseBack }}
      contentClassName="gap-3"
      // At 150–200% text a sticky footer would cover the copy it belongs to.
      footer={largeText ? null : purchaseActions}>
      <Text variant="quote" className="text-center">
        {t(`world.${worldId}.purchaseDescription` as TranslationKey)}
      </Text>
      <Text variant="bodySm" className="text-center" testID="world.purchase.benefits-backing">
        {t('world.purchase.preview.summary')}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: previewPlaying }}
        accessibilityLabel={
          previewPlaying
            ? t('world.purchase.preview.soundOff', worldCopy)
            : t('world.purchase.preview.soundOn', worldCopy)
        }
        hitSlop={8}
        onPress={handlePreviewSound}
        className="min-h-12 flex-row items-center gap-2 self-center px-2 active:opacity-70"
        testID="btn.worldPurchase.sound">
        <IconSymbol
          name={previewPlaying ? 'speaker.wave.2.fill' : 'speaker.slash.fill'}
          size={22}
          color={colors.accentText}
        />
        <Text variant="caption" tone="accent">
          {previewPlaying
            ? t('world.purchase.preview.soundOff', worldCopy)
            : t('world.purchase.preview.listen')}
        </Text>
      </Pressable>
      {world.access === 'purchase' ? (
        <Text variant="caption" tone="muted" className="text-center" testID="world.purchase.offer-backing">
          {t('world.purchase.notPlus.detail', worldCopy)}
        </Text>
      ) : null}
      {largeText ? purchaseActions : null}
    </PaintedPage>
  );
}
