import { BottomSheet as ExpoBottomSheet, RNHostView } from '@expo/ui';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheetSurface } from './BottomSheetSurface';

import { blurActiveElement } from '@/shared/platform/accessibility';

export type BottomSheetProps = {
  visible: boolean;
  onClose: () => void;
  /** For content-sized iOS sheets whose owner unmounts them after dismissal. */
  onDismissedIOS?: () => void;
  children: React.ReactNode;
  /** Optional style override for the React Native sheet content. */
  style?: StyleProp<ViewStyle>;
  /** Optional class override for the React Native sheet content. Applied last, so it wins. */
  className?: string;
  /**
   * Kept for API compatibility. Expo UI owns the native/Vaul backdrop.
   */
  backdropColor?: string;
  /** Opaque native sheet background, including the handle and safe area. */
  surfaceColor?: string;
  /** Let the platform host alone paint the surface, including handle and safe area. */
  transparentContent?: boolean;
  /** Test ID for E2E testing. */
  testID?: string;
  /** 'confirm-back' sends Android Back to onClose while keeping gestures disabled. */
  dismissBehavior?: 'pan' | 'none' | 'confirm-back';
  /** Show the native gesture handle above the hosted content. */
  showDragIndicator?: boolean;
  /** Disable when the caller owns scrolling and a fixed action area. */
  scrollable?: boolean;
  /** Optional native sheet heights. Omit to keep content-sized behavior. */
  snapPoints?: React.ComponentProps<typeof ExpoBottomSheet>['snapPoints'];
};

const NATIVE_SHEET_HORIZONTAL_INSET = 0;
const IOS_SHEET_MAX_WIDTH = 540;
const ANDROID_SHEET_MAX_WIDTH = 640;

/** The tallest a sheet's content gets in this window, leaving the scrim in sight above it. */
export function getBottomSheetMaximumHeight(viewportHeight: number, insets: { top: number; bottom: number }) {
  return Math.max(160, viewportHeight - insets.top - insets.bottom - 72);
}

export function getNativeBottomSheetContentWidth(
  viewportWidth: number,
  platform: 'android' | 'ios',
) {
  const sheetMaxWidth = platform === 'ios' ? IOS_SHEET_MAX_WIDTH : ANDROID_SHEET_MAX_WIDTH;
  return Math.max(0, Math.min(viewportWidth, sheetMaxWidth) - NATIVE_SHEET_HORIZONTAL_INSET * 2);
}

/**
 * Universal Expo UI sheet that hosts the existing branded React Native content.
 *
 * The single RN child is intentionally responsible for styling and test IDs:
 * RNHostView does not forward every React Native prop on all native platforms.
 */
export function BottomSheet({
  visible,
  onClose,
  onDismissedIOS,
  children,
  style,
  className,
  backdropColor,
  surfaceColor,
  transparentContent = false,
  testID,
  dismissBehavior = 'pan',
  showDragIndicator = true,
  scrollable = true,
  snapPoints,
}: BottomSheetProps) {
  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const maximumHeight = getBottomSheetMaximumHeight(viewportHeight, insets);
  // On iOS the platform sheet paints the background, edge to edge: content that painted it again
  // drew a second edge wherever it stops short of the sheet (above the home indicator, beside the
  // iPhone Duo's status bar column), in another colour when a caller sets the sheet's surface.
  const contentBackground = transparentContent || Platform.OS === 'ios' ? undefined : 'bg-ink-solid';
  const previouslyFocusedElementRef = useRef<{ focus?: () => void } | null>(null);
  const wasVisibleRef = useRef(false);
  const [presentationEpoch, setPresentationEpoch] = useState(0);

  useEffect(() => {
    const wasVisible = wasVisibleRef.current;
    wasVisibleRef.current = visible;

    if (visible && !wasVisible) {
      blurActiveElement();
      if (typeof document !== 'undefined') {
        previouslyFocusedElementRef.current = document.activeElement as {
          focus?: () => void;
        } | null;
      }
    }

    if (!visible && wasVisible) {
      const previouslyFocusedElement = previouslyFocusedElementRef.current;
      previouslyFocusedElementRef.current = null;
      setTimeout(() => previouslyFocusedElement?.focus?.(), 0);
    }
  }, [visible]);

  const normalizedChildren = useMemo(
    () =>
      React.Children.toArray(children).map((child, index) => {
        if (typeof child === 'string' || typeof child === 'number') {
          return (
            <Text key={`bs-text-${index}`} accessibilityRole="text">
              {child}
            </Text>
          );
        }
        return child;
      }),
    [children],
  );

  const handleDismiss = () => {
    if (dismissBehavior === 'pan') {
      onClose();
      return;
    }

    // Native hosts block the gesture before dismissal. Keep the web fallback
    // presented if its underlying library still reports a dismissal.
    setPresentationEpoch((epoch) => epoch + 1);
  };

  const nativeContentWidth =
    Platform.OS === 'web'
      ? undefined
      : getNativeBottomSheetContentWidth(viewportWidth, Platform.OS === 'ios' ? 'ios' : 'android');
  const fillsViewport =
    snapPoints?.some(
      (snapPoint) =>
        snapPoint === 'full' ||
        (typeof snapPoint === 'object' && 'fraction' in snapPoint && snapPoint.fraction >= 1),
    ) ?? false;

  return (
    <BottomSheetSurface
      key={`${testID ?? 'bottom-sheet'}-${presentationEpoch}`}
      isPresented={visible}
      {...(Platform.OS === 'ios' && onDismissedIOS ? { onDismissedIOS } : {})}
      dismissible={dismissBehavior === 'pan'}
      {...(Platform.OS === 'android' && dismissBehavior === 'confirm-back' ? { onRequestBack: onClose } : {})}
      scrimColor={backdropColor}
      containerColor={surfaceColor}
      onDismiss={handleDismiss}
      showDragIndicator={showDragIndicator && dismissBehavior === 'pan'}
      snapPoints={snapPoints}
      testID={testID}
    >
      {/* On iOS and the web the content takes its width from the platform sheet (a
          content-sized sheet takes its height from what it holds): the window is no measure of
          the sheet, which the folded iPhone Duo draws narrower, clear of its status bar column.
          On iOS a content-sized sheet stays within the window width, capped at the sheet's
          widest, which also bounds its first layout before the sheet reports its own width.
          Android keeps sizing the content itself, as Expo UI's own Android sheet does. */}
      <RNHostView matchContents={fillsViewport ? false : Platform.OS === 'android' ? true : { vertical: true }}>
        <View
          accessibilityViewIsModal
          style={[
            { maxHeight: maximumHeight },
            fillsViewport && { flex: 1 },
            nativeContentWidth != null && (Platform.OS === 'android'
              ? { width: nativeContentWidth }
              : !fillsViewport && { maxWidth: nativeContentWidth }),
          ]}
        >
          {scrollable ? (
            <ScrollView
              style={{ flexShrink: 1 }}
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            >
              <View
                className={[contentBackground, 'px-6 pt-2 pb-6', className].filter(Boolean).join(' ')}
                style={style}
              >
                {normalizedChildren}
              </View>
            </ScrollView>
          ) : (
            <View
              className={[contentBackground, 'px-6 pt-2 pb-6', className, fillsViewport ? 'flex-1' : undefined]
                .filter(Boolean)
                .join(' ')}
              style={[{ maxHeight: maximumHeight }, style]}
            >
              {normalizedChildren}
            </View>
          )}
        </View>
      </RNHostView>
    </BottomSheetSurface>
  );
}
