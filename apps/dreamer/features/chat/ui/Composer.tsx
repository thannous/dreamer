import { LanguagePackMissingSheet } from '@/apps/dreamer/core/speech/ui/LanguagePackMissingSheet';
import { getNoctaliaDesignTokens } from '@/shared/design/noctaliaDesign';
import { Fonts } from '@/shared/design/theme';
import { useComposerHeightContext, useKeyboardStateContext } from '@/apps/dreamer/features/chat/ChatContext';
import { useScrollPerf } from '@/apps/dreamer/core/ui/ScrollPerfContext';
import { useTheme } from '@/shared/design/ThemeContext';
import { useKeyboardUp } from '@/apps/dreamer/features/chat/useChatList';
import { usePrefersReducedMotion } from '@/shared/design/usePrefersReducedMotion';
import { useRecordingSession } from '@/apps/dreamer/core/speech/useRecordingSession';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { whileHeld } from '@/shared/platform/attempt';
import { useDictationAvailability } from '@/apps/dreamer/core/speech/useDictationAvailability';
import {
  openGoogleVoiceSettingsBestEffort,
  openSpeechRecognitionLanguageSettings,
} from '@/apps/dreamer/core/speech/recognitionSettings';
import { BlurView } from 'expo-blur';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  NativeModules,
  Platform,
  StyleSheet,
  TextInput,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
  type ViewInstance,
  type TextInputInstance,
} from 'react-native';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { Pressable } from 'react-native-gesture-handler';

import Animated, {
  runOnUI,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { TypeScale } from '@/shared/design/typeScale';
import { EASING } from '@/shared/ui/motion';
import { CHAT_TEXT_LIMIT } from '../suggestions';

// Try to import KeyboardStickyView if the native module exists.
// Guard with NativeModules so Expo Go (no native module) doesn't throw during require.
const KeyboardStickyView: React.ComponentType<{
  offset?: { closed?: number; opened?: number };
  style?: ViewStyle;
  pointerEvents?: 'box-none';
  children: React.ReactNode;
}> | null = (() => {
  // A block rather than an early return, so Metro drops the require from the
  // Android bundle. The deep path skips the package index (see
  // lib/__tests__/keyboardControllerPaths.test.ts).
  if (Platform.OS === 'ios' && NativeModules?.KeyboardController) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      return require('react-native-keyboard-controller/src/components/KeyboardStickyView').default ?? null;
    } catch {
      return null;
    }
  }
  return null;
})();

type ComposerContextValue = {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (text?: string) => void;
  placeholder?: string;
  isLoading: boolean;
  isDisabled: boolean;
  transcriptionLocale: string;
  testID?: string;
  micTestID?: string;
  sendTestID?: string;
  isRecording: boolean;
  /** False when the device cannot capture speech at all: the mic is hidden, not just disabled. */
  isVoiceSupported: boolean;
  canSend: boolean;
  handleTextInputPress: () => void;
  handleSend: () => void;
  toggleRecording: () => void;
  textInputRef: React.RefObject<TextInputInstance | null>;
};

const ComposerContext = createContext<ComposerContextValue | null>(null);

const useComposerContext = () => {
  const context = useContext(ComposerContext);
  if (!context) {
    throw new Error('Composer components must be used within Composer.Root');
  }
  return context;
};

interface ComposerRootProps {
  value: string;
  onChangeText: (text: string) => void;
  onSend: (text?: string) => void;
  placeholder?: string;
  isLoading?: boolean;
  isDisabled?: boolean;
  sendDisabled?: boolean;
  onRecordingChange?: (recording: boolean) => void;
  transcriptionLocale?: string;
  testID?: string;
  micTestID?: string;
  sendTestID?: string;
  /** On a wide window the composer lines up with the conversation's reading column. */
  contentMaxWidth?: number;
  children: React.ReactNode;
}

function Root({
  value,
  onChangeText,
  onSend,
  placeholder,
  isLoading = false,
  isDisabled = false,
  sendDisabled = false,
  onRecordingChange,
  transcriptionLocale = 'en-US',
  testID,
  micTestID,
  sendTestID,
  contentMaxWidth,
  children,
}: ComposerRootProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { composerHeight } = useComposerHeightContext();
  const { keyboardHeight } = useKeyboardStateContext();

  const [languagePackMissingInfo, setLanguagePackMissingInfo] = useState<{
    locale: string;
    installedLocales: string[];
  } | null>(null);
  const containerRef = useRef<ViewInstance>(null);
  const textInputRef = useRef<TextInputInstance>(null);
  const localHeight = useSharedValue(0);
  const [finishingDictation, setFinishingDictation] = useState(false);
  const stoppingRef = useRef(false);

  const handleLanguagePackMissingClose = useCallback(() => {
    setLanguagePackMissingInfo(null);
  }, []);

  const handleLanguagePackMissingOpenSettings = useCallback(() => {
    handleLanguagePackMissingClose();
    void openSpeechRecognitionLanguageSettings();
  }, [handleLanguagePackMissingClose]);

  const handleLanguagePackMissingOpenGoogleSettings = useCallback(() => {
    handleLanguagePackMissingClose();
    void openGoogleVoiceSettingsBestEffort();
  }, [handleLanguagePackMissingClose]);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const height = event.nativeEvent.layout.height;
    localHeight.set(height);
    runOnUI(() => {
      'worklet';
      composerHeight.set(height);
    })();
  }, [composerHeight, localHeight]);

  const isVoiceSupported = useDictationAvailability(transcriptionLocale);

  const handlePartialTranscript = useCallback((text: string, { baseTranscript }: { baseTranscript: string }) => {
    const base = baseTranscript.trim();
    onChangeText(base ? `${base} ${text}` : text);
  }, [onChangeText]);

  const handleLanguagePackMissing = useCallback(({ locale, installedLocales }: {
    locale: string;
    installedLocales: string[];
  }) => {
    setLanguagePackMissingInfo({ locale, installedLocales });
  }, []);

  const recordingSession = useRecordingSession({
    transcriptionLocale,
    t,
    onPartialTranscript: handlePartialTranscript,
    onLanguagePackMissing: handleLanguagePackMissing,
  });

  const {
    isRecording,
    baseTranscriptRef,
    startRecording: startSessionRecording,
    stopRecording: stopSessionRecording,
    setupAppStateListener,
    forceStopRecording,
  } = recordingSession;

  useEffect(() => {
    onRecordingChange?.(isRecording || finishingDictation);
  }, [finishingDictation, isRecording, onRecordingChange]);

  useEffect(() => {
    const cleanup = setupAppStateListener();
    return () => {
      cleanup();
      void forceStopRecording('unmount');
    };
  }, [forceStopRecording, setupAppStateListener]);

  const startRecording = useCallback(async () => {
    const response = await startSessionRecording(value);
    if (response.success) {
      return;
    }
    // Lifecycle cancellation is silent; permission recovery is owned by the hook.
    if (response.error === 'cancelled' || response.error === 'permission_denied' || response.error === 'offline_model_not_ready') {
      return;
    }
    Alert.alert(t('common.error_title'), t('recording.alert.start_failed'));
  }, [startSessionRecording, t, value]);

  const stopRecording = useCallback(async (): Promise<string | undefined> => {
    // The native hook leaves recording mode before the last words arrive. Keep
    // the field and the send button locked through that final transition.
    if (stoppingRef.current) return;
    setFinishingDictation(true);
    const result = await whileHeld(stoppingRef, stopSessionRecording, {
      catch: () => {
        Alert.alert(t('common.error_title'), t('recording.alert.stop_failed'));
        return { transcript: '', error: 'stop_failed' };
      },
      finally: () => setFinishingDictation(false),
    });

    const base = baseTranscriptRef.current.trim();
    const transcript = result.transcript?.trim();
    if (transcript && !result.error) {
      const finalText = base ? `${base} ${transcript}` : transcript;
      onChangeText(finalText);
      return finalText;
    }

    if (result.error === 'rate_limited') {
      Alert.alert(t('common.error_title'), t('error.rate_limit'));
      return;
    }

    if (result.error === 'no_speech') {
      Alert.alert(
        t('recording.alert.no_speech.title'),
        t('recording.alert.no_speech.message')
      );
    }

    // Leave the draft visible for review. A failed dictation authorizes no send.
    return undefined;
  }, [baseTranscriptRef, onChangeText, stopSessionRecording, t]);

  const handleTextInputPress = useCallback(async () => {
    if (isRecording) {
      await stopRecording();
      // Focus input and place cursor at the end
      setTimeout(() => {
        textInputRef.current?.focus();
        const textLength = value.length;
        textInputRef.current?.setSelection(textLength, textLength);
      }, 0);
    }
  }, [isRecording, stopRecording, value]);

  const toggleRecording = useCallback(async () => {
    if (isRecording) {
      await stopRecording();
    } else {
      await startRecording();
    }
  }, [isRecording, startRecording, stopRecording]);

  const disabled = isDisabled || finishingDictation;
  const canSend = value.trim().length > 0 && value.length <= CHAT_TEXT_LIMIT && !sendDisabled && !isLoading && !disabled;

  const handleSend = useCallback(async () => {
    if (!canSend || stoppingRef.current) return;
    let textOverride: string | undefined;
    if (isRecording) {
      textOverride = await stopRecording();
      if (!textOverride) return;
    }
    onSend(textOverride?.trim());
  }, [canSend, isRecording, onSend, stopRecording]);

  const contextValue = useMemo<ComposerContextValue>(() => ({
    value,
    onChangeText,
    onSend,
    placeholder,
    isLoading,
    isDisabled: disabled,
    transcriptionLocale,
    testID,
    micTestID,
    sendTestID,
    isRecording,
    isVoiceSupported,
    canSend,
    handleTextInputPress,
    handleSend,
    toggleRecording,
    textInputRef,
  }), [
    value,
    onChangeText,
    onSend,
    placeholder,
    isLoading,
    disabled,
    transcriptionLocale,
    testID,
    micTestID,
    sendTestID,
    isRecording,
    isVoiceSupported,
    canSend,
    handleTextInputPress,
    handleSend,
    toggleRecording,
    textInputRef,
  ]);

  // Lift the composer above the keyboard on Android (KeyboardStickyView handles iOS)
  const animatedWrapperStyle = useAnimatedStyle(() => {
    const offset = Platform.OS === 'android' ? keyboardHeight.get() : 0;
    return {
      transform: [{ translateY: withTiming(-offset, { duration: 160, easing: EASING.out }) }],
    };
  }, [keyboardHeight]);

  // The composer's transparent margins let a drag or a tap reach the conversation under them.
  const composerContent = (
    <Animated.View
      ref={containerRef}
      style={[
        styles.container,
        { backgroundColor: 'transparent' },
        contentMaxWidth ? { width: '100%', maxWidth: contentMaxWidth, alignSelf: 'center' } : null,
      ]}
      onLayout={handleLayout}
      pointerEvents="box-none"
    >
      <ComposerContext.Provider value={contextValue}>
        {children}
      </ComposerContext.Provider>
    </Animated.View>
  );

  const keyboardWrapper = Platform.OS === 'ios' && KeyboardStickyView ? (
    <KeyboardStickyView
      style={styles.stickyWrapper}
      offset={{ closed: -insets.bottom, opened: -8 }}
      pointerEvents="box-none"
    >
      {composerContent}
    </KeyboardStickyView>
  ) : (
    <Animated.View
      style={[styles.fallbackWrapper, { paddingBottom: insets.bottom }, animatedWrapperStyle]}
      pointerEvents="box-none"
    >
      {composerContent}
    </Animated.View>
  );

  return (
    <>
      {keyboardWrapper}
      <LanguagePackMissingSheet
        visible={Boolean(languagePackMissingInfo)}
        onClose={handleLanguagePackMissingClose}
        locale={languagePackMissingInfo?.locale ?? transcriptionLocale}
        installedLocales={languagePackMissingInfo?.installedLocales ?? []}
        onOpenSettings={handleLanguagePackMissingOpenSettings}
        onOpenGoogleAppSettings={handleLanguagePackMissingOpenGoogleSettings}
      />
    </>
  );
}

function Header({ children }: { children?: React.ReactNode }) {
  if (!children) return null;
  return <View style={styles.headerContainer} pointerEvents="box-none">{children}</View>;
}

function Footer({ children, last = false }: { children?: React.ReactNode; last?: boolean }) {
  const isKeyboardUp = useKeyboardUp();
  if (!children) return null;
  // The footer steps aside while typing and keeps no room above the field. Without a field
  // under it (`last`), it is the composer's foot and keeps no room below either.
  return (
    <View style={[styles.footerContainer, last && styles.footerContainerLast, isKeyboardUp && styles.footerContainerCollapsed]}
      pointerEvents="box-none">
      {children}
    </View>
  );
}

function Body({ children }: { children: React.ReactNode }) {
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const isScrolling = useScrollPerf();
  const prefersReducedMotion = usePrefersReducedMotion();
  const reduceEffects = isScrolling || prefersReducedMotion;
  const blurIntensity = reduceEffects ? 0 : mode === 'dark' ? 15 : 5;
  // Android's blur is not enabled here. A floating input needs an opaque
  // surface so conversation text never shows through the user's draft.
  const shouldUseBlur = Platform.OS === 'ios' && !reduceEffects;
  const glassBackground = shouldUseBlur ? 'transparent' : colors.backgroundCard;

  return (
    <View
      style={[
        styles.inputWrapper,
        {
          backgroundColor: glassBackground,
          borderColor: noctalia.surface.border,
          borderWidth: 1,
          overflow: 'hidden',
        },
      ]}
    >
      {shouldUseBlur && (
        <BlurView
          intensity={blurIntensity}
          tint={mode === 'dark' ? 'dark' : 'light'}
          style={StyleSheet.absoluteFill}
        />
      )}
      {children}
    </View>
  );
}

function Input() {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const {
    value,
    onChangeText,
    placeholder,
    isLoading,
    isDisabled,
    isRecording,
    testID,
    textInputRef,
    handleTextInputPress,
  } = useComposerContext();

  return (
    <TextInput
      ref={textInputRef}
      testID={testID}
      style={[styles.input, { color: noctalia.text.primary }]}
      placeholder={
        isRecording
          ? t('dream_chat.input.recording_placeholder')
          : placeholder || t('dream_chat.input.placeholder')
      }
      placeholderTextColor={noctalia.text.secondary}
      accessibilityLabel={t('dream_chat.input.placeholder')}
      value={value}
      onChangeText={onChangeText}
      onPressIn={handleTextInputPress}
      multiline
      maxLength={CHAT_TEXT_LIMIT}
      editable={!isLoading && !isDisabled && !isRecording}
    />
  );
}

function MicButton() {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { isRecording, isVoiceSupported, isLoading, isDisabled, toggleRecording, micTestID } =
    useComposerContext();

  // Nothing on this device can capture speech: hide the control rather than
  // offering a button that can only fail. The text input stays available.
  if (!isVoiceSupported) {
    return null;
  }

  return (
    <Pressable
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: isRecording ? noctalia.action.primary : noctalia.surface.soft,
          borderColor: isRecording ? noctalia.action.primaryBorder : noctalia.surface.border,
        },
        (isLoading || isDisabled) && styles.buttonDisabled,
        pressed && styles.buttonPressed,
      ]}
      onPress={toggleRecording}
      disabled={isLoading || isDisabled}
      accessibilityRole="button"
      accessibilityLabel={isRecording ? t('dream_chat.mic.stop') : t('dream_chat.mic.start')}
      testID={micTestID}
    >
      <IconSymbol
        name={isRecording ? 'stop.fill' : 'mic.fill'}
        size={20}
        color={isRecording ? noctalia.action.primaryText : noctalia.text.secondary}
      />
    </Pressable>
  );
}

function SendButton() {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const noctalia = useMemo(() => getNoctaliaDesignTokens(colors, mode), [colors, mode]);
  const { canSend, handleSend, sendTestID } = useComposerContext();

  return (
    <Pressable
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: noctalia.action.primary,
          borderColor: noctalia.action.primaryBorder,
        },
        !canSend && styles.buttonDisabled,
        pressed && styles.buttonPressed,
      ]}
      onPress={handleSend}
      disabled={!canSend}
      accessibilityRole="button"
      accessibilityLabel={t('dream_chat.send')}
      accessibilityState={{ disabled: !canSend }}
      testID={sendTestID}
    >
      <IconSymbol name="paperplane.fill" size={20} color={noctalia.action.primaryText} />
    </Pressable>
  );
}

export const Composer = {
  Root,
  Header,
  Footer,
  Body,
  Input,
  MicButton,
  SendButton,
};

const styles = StyleSheet.create({
  stickyWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  fallbackWrapper: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
  },
  container: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    borderRadius: 24,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  input: {
    flex: 1,
    fontSize: TypeScale.body.fontSize,
    fontFamily: Fonts.outfit.regular,
    maxHeight: 100,
    paddingVertical: 8,
  },
  iconButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  // Not an animated component: opacity alone, since a scale with no transition would jump.
  buttonPressed: {
    opacity: 0.7,
  },
  footerContainer: {
    marginTop: 8,
    marginBottom: 12,
    alignItems: 'center',
  },
  footerContainerLast: {
    marginBottom: 0,
  },
  footerContainerCollapsed: {
    height: 0,
    marginTop: 0,
    marginBottom: 0,
    overflow: 'hidden',
  },
  headerContainer: {
    marginBottom: 12,
  },
});
