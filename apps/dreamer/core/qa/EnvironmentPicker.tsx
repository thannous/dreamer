import { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useTranslation } from '@/shared/i18n/useTranslation';
import type { QaEnvironment } from '@/shared/platform/qaEnvironment';

import { canSelectQaEnvironment, currentQaEnvironment, switchQaEnvironment } from '@/shared/platform/qaEnvironmentBootstrap';

const options = ['mock', 'real'] as const;

export function QAEnvironmentPicker() {
  const { t } = useTranslation();
  const switching = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  if (!canSelectQaEnvironment) return null;

  async function select(environment: QaEnvironment) {
    if (switching.current || environment === currentQaEnvironment) return;
    switching.current = true;
    setLoading(true);
    setError(false);
    try {
      await switchQaEnvironment(environment);
    } catch {
      setError(true);
      setLoading(false);
      switching.current = false;
    }
  }

  return (
    <View className="mb-5 gap-2 rounded-xl border border-ivory/15 bg-ink-card px-4 py-3" testID="qa.environment">
      <Text accessibilityRole="header" className="font-sans-semibold text-base text-ivory">
        {t('settings.qaEnvironment.title')}
      </Text>
      <View accessibilityRole="radiogroup" className="flex-row gap-2">
        {options.map(environment => {
          const selected = environment === currentQaEnvironment;
          return (
            <Pressable
              key={environment}
              testID={'qa.environment.' + environment}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected, disabled: loading }}
              disabled={loading}
              onPress={() => void select(environment)}
              className={selected
                ? 'min-h-12 flex-1 items-center justify-center rounded-full bg-champagne px-3'
                : 'min-h-12 flex-1 items-center justify-center rounded-full border border-ivory/25 px-3'}
            >
              <Text className={selected ? 'font-sans-semibold text-on-champagne' : 'font-sans-semibold text-ivory'}>
                {t(environment === 'mock' ? 'settings.qaEnvironment.mock' : 'settings.qaEnvironment.real')}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Text accessibilityLiveRegion="polite" className="font-sans text-sm text-ivory-muted" testID="qa.environment.status">
        {loading ? t('settings.qaEnvironment.reloading')
          : error ? t('settings.qaEnvironment.error')
          : t(currentQaEnvironment === 'mock' ? 'settings.qaEnvironment.mockDescription' : 'settings.qaEnvironment.realDescription')}
      </Text>
    </View>
  );
}
