import React from 'react';
import { Linking } from 'react-native';

import { WorldPage } from '@/components/worlds/WorldPage';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { ArtworkGlassPanel, Text } from '@/components/ui';
import { getLegalLink } from '@/constants/legalLinks';
import { useTranslation } from '@/context/LanguageContext';

export default function LegalScreen() {
  const { t, language } = useTranslation();

  const open = (url: string) => Linking.openURL(url).catch(() => {});

  return (
    <WorldPage title={t('legal.title')} contentClassName="gap-6">
      <ArtworkGlassPanel>
        <SettingsRow
          label={t('legal.privacy')}
          onPress={() => open(getLegalLink('privacyPolicy', language))}
        />
        <SettingsRow
          label={t('legal.terms')}
          onPress={() => open(getLegalLink('termsOfUse', language))}
        />
      </ArtworkGlassPanel>
      <Text variant="bodySm" className="text-center">{t('account.subtitle')}</Text>
    </WorldPage>
  );
}
