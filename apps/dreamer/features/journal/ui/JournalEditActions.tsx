import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from '@/shared/i18n/useTranslation';

/** The same pair of actions for editing the story and writing a personal note. */
export function JournalEditActions({ onCancel, onSave, saveLabel, cancelDisabled, saveDisabled, cancelTestID, saveTestID }: {
  onCancel: () => void;
  onSave: () => void;
  saveLabel: string;
  cancelDisabled: boolean;
  saveDisabled: boolean;
  cancelTestID: string;
  saveTestID: string;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap justify-end gap-3">
      <Pressable onPress={onCancel} testID={cancelTestID} accessibilityRole="button"
        disabled={cancelDisabled} className="min-h-[44px] max-w-full justify-center px-3">
        <Text className="font-sans-medium text-ivory">{t('common.cancel')}</Text>
      </Pressable>
      <Pressable onPress={onSave} testID={saveTestID} accessibilityRole="button"
        disabled={saveDisabled} className={`min-h-[44px] max-w-full justify-center rounded-md bg-champagne px-4 ${saveDisabled ? 'opacity-60' : ''}`}>
        <Text className="text-center font-sans-bold text-on-champagne">{saveLabel}</Text>
      </Pressable>
    </View>
  );
}
