import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import React from 'react';

import { WorldPage } from '@/components/worlds/WorldPage';
import { SettingsGroup, SettingsRow } from '@/components/settings/SettingsRow';
import { useTranslation } from '@/context/LanguageContext';
import { useSubscription } from '@/context/SubscriptionContext';
import { TID } from '@/lib/testIDs';
import { useSettings } from '@/context/SettingsContext';
import { useWorld } from '@/context/WorldContext';
import type { TranslationKey } from '@/lib/i18n';
import { formatHour } from '@/lib/reminders';

export default function SettingsScreen() {
  const router = useRouter();
  const { t, language } = useTranslation();
  const { world } = useWorld();
  const { reminders, videoBackgrounds, setVideoBackgrounds } = useSettings();
  const { subscriptionsEnabled = true } = useSubscription();

  const version = Constants.expoConfig?.version ?? '—';

  return (
    <WorldPage testID={TID.Screen.Settings} title={t('settings.title')} contentClassName="gap-6">
      <SettingsGroup title={t('settings.group.practice')}>
        <SettingsRow
          label={t('settings.reminders')}
          value={
            reminders.enabled
              ? formatHour(reminders.hour, reminders.minute)
              : t('settings.reminders.off')
          }
          onPress={() => router.push('/settings/reminders')}
        />
        <SettingsRow
          label={t('settings.account')}
          onPress={() => router.push('/settings/account')}
        />
        {subscriptionsEnabled ? (
          <SettingsRow
            testID="btn.settings.restore"
            label={t('paywall.restore')}
            value={t('paywall.title')}
            onPress={() => router.push('/paywall')}
          />
        ) : null}
      </SettingsGroup>

      <SettingsGroup title={t('settings.group.app')}>
        <SettingsRow
          testID={TID.Button.SettingsWorld}
          label={t('settings.world')}
          value={t(world.nameKey)}
          onPress={() => router.dismissTo('/(drawer)/(tabs)')}
        />
        <SettingsRow
          label={t('settings.video')}
          value={videoBackgrounds ? t('settings.video.on') : t('settings.video.off')}
          inline
          onPress={() => setVideoBackgrounds(!videoBackgrounds)}
        />
        <SettingsRow
          testID="settings.motion"
          label={t('settings.motion')}
          value={t('settings.motion.system')}
        />
        <SettingsRow
          testID={TID.Button.SettingsLanguage}
          label={t('settings.language')}
          value={t(`language.${language}` as TranslationKey)}
          onPress={() => router.push('/settings/language')}
        />
      </SettingsGroup>

      <SettingsGroup title={t('settings.group.about')}>
        <SettingsRow label={t('settings.help')} onPress={() => router.push('/settings/help')} />
        <SettingsRow label={t('settings.legal')} onPress={() => router.push('/settings/legal')} />
        <SettingsRow label={t('settings.version')} value={version} />
      </SettingsGroup>
    </WorldPage>
  );
}
