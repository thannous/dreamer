import React from 'react';
import { Linking, ScrollView, View } from 'react-native';

import { WorldPage } from '@/components/worlds/WorldPage';
import { SettingsRow } from '@/components/settings/SettingsRow';
import { BackLink, Card, Text } from '@/components/ui';
import { getLegalLink } from '@/constants/legalLinks';
import { useTranslation } from '@/context/LanguageContext';

export default function LegalScreen() {
  const { t, language } = useTranslation();

  const open = (url: string) => Linking.openURL(url).catch(() => {});

  return (
    <WorldPage edges={['top']}>
      <BackLink label={t('common.back')} className="px-gutter pt-2" />

      <ScrollView
        contentContainerClassName="pb-16 pt-2 gap-6"
        showsVerticalScrollIndicator={false}>
        <View className="gap-3 px-gutter">
          <Text variant="h1">{t('legal.title')}</Text>
        </View>

        <Card className="mx-gutter">
          <SettingsRow
            label={t('legal.privacy')}
            onPress={() => open(getLegalLink('privacyPolicy', language))}
          />
          <SettingsRow
            label={t('legal.terms')}
            onPress={() => open(getLegalLink('termsOfUse', language))}
          />
        </Card>
        <Text variant="bodySm" className="px-gutter">{t('account.subtitle')}</Text>
      </ScrollView>
    </WorldPage>
  );
}
