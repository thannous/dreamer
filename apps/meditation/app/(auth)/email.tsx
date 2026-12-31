import React, { useState } from 'react';
import { View } from 'react-native';

import { WorldPage } from '@/components/worlds/WorldPage';
import { Button, TextField } from '@/components/ui';
import { useTranslation } from '@/context/LanguageContext';

export default function EmailScreen() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const canSubmit = email.includes('@') && password.length >= 8;

  return (
    <WorldPage title={t('auth.email.title')} contentClassName="gap-4"
      scrollProps={{ automaticallyAdjustKeyboardInsets: true, keyboardShouldPersistTaps: 'handled' }}
      footer={(
        <View className="gap-3">
          <Button label={t('auth.email.cta')} disabled={!canSubmit} />
          <Button label={t('auth.email.forgot')} variant="ghost" />
        </View>
      )}>
      <TextField
        label={t('auth.email.field')}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        inputMode="email"
      />
      <TextField
        label={t('auth.email.password')}
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoComplete="current-password"
        secureTextEntry
      />
    </WorldPage>
  );
}
