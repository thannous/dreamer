import React, { createContext, useContext } from 'react';

import { StandardBottomSheet, type StandardBottomSheetProps } from '@/shared/ui/StandardBottomSheet';

export type AuthBottomSheetProps = StandardBottomSheetProps & {
  actions: NonNullable<StandardBottomSheetProps['actions']>;
};

/**
 * The sheet the sign-in dialogs are drawn with, chosen by the host app. Without a provider
 * it is the standard sheet (Dreamer); Lucid's root provides its own.
 */
const AuthBottomSheetContext = createContext<React.ComponentType<AuthBottomSheetProps>>(StandardBottomSheet);

export const AuthBottomSheetProvider = AuthBottomSheetContext.Provider;

export function AuthBottomSheet(props: AuthBottomSheetProps) {
  // A module-level component given once by the host root: its identity never changes between
  // renders, so the sheet is not remounted.
  const Sheet = useContext(AuthBottomSheetContext);
  return React.createElement(Sheet, props);
}
