import React from 'react';
import { BottomSheet as ExpoBottomSheet } from '@expo/ui';
import { BottomSheet as SwiftSheet, Group, Host } from '@expo/ui/swift-ui';
import { frame, interactiveDismissDisabled, padding, presentationBackground, presentationDragIndicator, presentationSizing } from '@expo/ui/swift-ui/modifiers';
import { Platform } from 'react-native';
import { useTheme } from '@/shared/design/ThemeContext';
import type { BottomSheetSurfaceProps } from './BottomSheetSurface.types';

export function BottomSheetSurface({
  dismissible,
  containerColor,
  onDismissedIOS,
  ...props
}: BottomSheetSurfaceProps) {
  const { colors } = useTheme();
  // An iPad opens a sheet as a card near full height, whatever it holds. This one is as wide
  // as the content (540 points) and as tall. An iPhone already fits the sheet to its content.
  const fitsCard = Platform.OS === 'ios' && Platform.isPad && !props.snapPoints?.length;
  const modifiers = [
    ...(fitsCard ? [presentationSizing('form', { fitted: { horizontal: false, vertical: true } })] : []),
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
