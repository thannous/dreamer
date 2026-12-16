import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CONTACT_EMAIL, openContactMail } from '@/apps/dreamer/core/lib/contact';
import { openStoreReviewPage } from '@/apps/dreamer/core/lib/storeReview';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { useTheme } from '@/shared/design/ThemeContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';

/** User-initiated Android destinations. Only Google Play collects the rating. */
export function FeedbackModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const tokens = getNoctaliaDesignTokens(colors, mode);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const opening = useRef(false);
  useEffect(() => () => { opening.current = false; }, []);

  const open = async (target: 'play' | 'mail') => {
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    if (target === 'play') {
      if (!(await openStoreReviewPage())) {
        opening.current = false;
        setBusy(false);
        setUnavailable(true);
        return;
      }
    } else {
      void openContactMail({
        unavailableTitle: t('settings.legal.contact'),
        unavailableMessage: t('contact.mail_unavailable', { email: CONTACT_EMAIL }),
      });
    }
    if (opening.current) onClose();
  };

  const choices = [
    { id: 'play', icon: 'star.fill', label: t('settings.feedback.play'), detail: t('settings.feedback.public') },
    { id: 'mail', icon: 'envelope', label: t('settings.legal.contact'), detail: t('settings.feedback.private') },
  ] as const;

  return (
    <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}
      statusBarTranslucent navigationBarTranslucent>
      <View className="flex-1 items-center justify-center bg-black/60"
        style={{ paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16,
          paddingLeft: insets.left + 16, paddingRight: insets.right + 16 }}>
        <Pressable className="absolute inset-0" onPress={onClose} accessible={false} />
        <View className="w-full max-w-[440px] shrink rounded-3xl border border-line bg-ink p-5"
          testID="settings.feedback" accessibilityViewIsModal>
          <View className="mb-3 flex-row items-center gap-2">
            <Text accessibilityRole="header" className="min-w-0 flex-1 font-display text-h2 leading-[32px] text-ivory">
              {t('settings.feedback.title')}
            </Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={t('settings.feedback.close')}
              testID="settings.feedback.close" className="h-12 w-12 items-center justify-center rounded-full bg-ink-soft">
              <IconSymbol name="xmark" size={20} color={tokens.text.primary} />
            </Pressable>
          </View>
          <ScrollView className="shrink grow-0" contentContainerClassName="gap-3">
            {choices.map(({ id, icon, label, detail }) => {
              const play = id === 'play';
              const ink = play ? tokens.action.primaryText : tokens.text.primary;
              return (
                <Pressable key={id} onPress={() => void open(id)} disabled={busy}
                  accessibilityRole="link" accessibilityLabel={`${label}. ${detail}`}
                  accessibilityState={{ disabled: busy }} testID={`settings.feedback.${id}`}
                  className={`flex-row items-center gap-3 rounded-2xl border px-4 py-4 active:opacity-75 ${play ? 'border-champagne-soft bg-champagne' : 'border-line bg-ink-soft'}`}>
                  <IconSymbol name={icon} size={24} color={ink} />
                  <View className="min-w-0 flex-1 gap-1">
                    <Text className={`font-sans-bold text-body ${play ? 'text-on-champagne' : 'text-ivory'}`}>{label}</Text>
                    <Text className={`font-sans text-body-sm ${play ? 'text-on-champagne' : 'text-ivory-muted'}`}>{detail}</Text>
                  </View>
                  <IconSymbol name="chevron.right" size={16} color={ink} />
                </Pressable>
              );
            })}
            {unavailable ? <Text accessibilityRole="alert" accessibilityLiveRegion="polite"
              className="font-sans text-body-sm text-ivory">{t('settings.feedback.unavailable')}</Text> : null}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
