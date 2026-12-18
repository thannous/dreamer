import React from 'react';
import { BottomSheet as ExpoBottomSheet } from '@expo/ui';
import { BottomSheet as SwiftSheet, Group, Host } from '@expo/ui/swift-ui';
import { frame, interactiveDismissDisabled, padding, presentationBackground, presentationDragIndicator } from '@expo/ui/swift-ui/modifiers';
import { useTheme } from '@/shared/design/ThemeContext';
import type { BottomSheetSurfaceProps } from './BottomSheetSurface.types';

export function BottomSheetSurface({
  dismissible,
  containerColor,
  onDismissedIOS,
  ...props
}: BottomSheetSurfaceProps) {
  const { colors } = useTheme();
  const modifiers = [
    presentationBackground(containerColor ?? colors.backgroundCard),
    interactiveDismissDisabled(!dismissible),
  ];
  const top = props.showDragIndicator ? 24 : 0;
  // Expo's universal onDismiss only reports a user request. Content-sized
  // previews also need SwiftUI's completion event for a controlled close.
  if (onDismissedIOS) {
    return (
      <Host style={{ position: 'absolute' }} pointerEvents="none">
        <SwiftSheet isPresented={props.isPresented} fitToContents testID={props.testID}
          onIsPresentedChange={(presented) => { if (!presented) props.onDismiss(); }}
          onDismiss={onDismissedIOS}>
          <Group modifiers={[
            frame({ maxWidth: Infinity, alignment: 'topLeading' }),
            padding({ top, bottom: 0, leading: 0, trailing: 0 }),
            presentationDragIndicator(props.showDragIndicator ? 'visible' : 'hidden'),
            ...modifiers,
          ]}>
            {props.children}
          </Group>
        </SwiftSheet>
      </Host>
    );
  }
  return (
    <ExpoBottomSheet
      {...props}
      contentPadding={{ top }}
      modifiers={modifiers}
    />
  );
}
