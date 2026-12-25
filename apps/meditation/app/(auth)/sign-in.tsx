import { useRouter } from 'expo-router';
import React from 'react';
import { View } from 'react-native';

import { WorldPage } from '@/components/worlds/WorldPage';
import { Button } from '@/components/ui';
import { useTranslation } from '@/context/LanguageContext';

/**
 * Providers are wired in a later batch, behind `authService`. The guest path is
 * the one that works today, and it is deliberately not the small print: an
 * account is never required to meditate.
 */
export default function SignInScreen() {
  const router = useRouter();
  const { t } = useTranslation();

  return (
    <WorldPage title={t('auth.title')} footer={(
      <View className="gap-3">
        <Button label={t('auth.apple')} />
        <Button label={t('auth.google')} variant="secondary" />
        <Button
          label={t('auth.email')}
          variant="secondary"
          onPress={() => router.push('/email')}
        />
        <Button label={t('auth.guest')} variant="ghost" onPress={() => router.replace('/')} />
      </View>
    )} />
  );
}
