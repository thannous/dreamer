import React from 'react';

import { WorldPage } from '@/components/worlds/WorldPage';
import { SelectableCard } from '@/components/onboarding/SelectableCard';
import { useTranslation } from '@/context/LanguageContext';
import { TID } from '@/lib/testIDs';
import type { TranslationKey } from '@/lib/i18n';
import { SHIPPED_LANGUAGES } from '@/lib/types';

/**
 * Each language is named in itself — a German reader looks for "Deutsch", not
 * for whatever the current interface calls German.
 */
export default function LanguageScreen() {
  const { t, language, setLanguage } = useTranslation();

  return (
    <WorldPage testID={TID.Screen.Language} title={t('language.title')} contentClassName="gap-2">
      {SHIPPED_LANGUAGES.map((code) => (
        <SelectableCard
          key={code}
          testID={`lang.${code}`}
          mode="single"
          label={t(`language.${code}` as TranslationKey)}
          selected={language === code}
          onPress={() => setLanguage(code)}
        />
      ))}
    </WorldPage>
  );
}
