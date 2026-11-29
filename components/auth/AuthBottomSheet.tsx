import React from 'react';

import LucidAuthBottomSheet from '@/apps/lucid/core/ui/LucidAuthBottomSheet';
import { StandardBottomSheet, type StandardBottomSheetProps } from '@/components/ui/StandardBottomSheet';
import { isLucidTrainer } from '@/shared/platform/appVariant';

export type AuthBottomSheetProps = StandardBottomSheetProps & {
  actions: NonNullable<StandardBottomSheetProps['actions']>;
};

export function AuthBottomSheet(props: AuthBottomSheetProps) {
  return isLucidTrainer ? <LucidAuthBottomSheet {...props} /> : <StandardBottomSheet {...props} />;
}
