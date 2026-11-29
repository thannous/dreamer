import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Platform,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { RitualPickerSurface } from "./RitualPickerSurface";
import { IconSymbol } from "@/shared/ui/icon-symbol";
import { PressableScale } from "@/shared/ui/motion";
import { getNoctaliaDesignTokens } from "@/shared/design/noctaliaDesign";
import { useTheme } from "@/shared/design/ThemeContext";
import { useTranslation } from "@/shared/i18n/useTranslation";
import { whileHeld } from "@/shared/platform/attempt";
import { RITUALS, type RitualId } from "@/apps/dreamer/features/ritual/rituals";

const ORDER: RitualId[] = ["starter", "memory", "lucid"];

export function RitualPickerSheet({
  currentId,
  onClose,
  onConfirm,
}: {
  currentId: RitualId;
  onClose: () => void;
  onConfirm: (id: RitualId) => Promise<void>;
}) {
  const { t } = useTranslation();
  const { colors, mode } = useTheme();
  const palette = getNoctaliaDesignTokens(colors, mode);
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState(currentId);
  const previousDraft = useRef(currentId);
  useEffect(() => {
    if (previousDraft.current === draft) return;
    previousDraft.current = draft;
    // On Android, the radio's updated checked state is read on refocus but
    // may be silent after a TalkBack double tap. Announce the draft only
    // after the change commits; opening or reselecting must stay silent.
    if (Platform.OS === "android") {
      const ritual = RITUALS.find((item) => item.id === draft)!;
      AccessibilityInfo.announceForAccessibility(
        t("explore.ritual.selection_announcement", { ritual: t(ritual.labelKey) }),
      );
    }
  }, [draft, t]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const inFlight = useRef(false);
  const close = () => {
    if (!inFlight.current) onClose();
  };
  const confirm = async () => {
    if (inFlight.current) return;
    if (draft === currentId) {
      onClose();
      return;
    }
    setSaving(true);
    setError(false);
    await whileHeld(inFlight, () => onConfirm(draft), {
      catch: () => { setError(true); },
      finally: () => { setSaving(false); },
    });
  };

  return (
    <RitualPickerSurface onClose={close} saving={saving}>
      <View
        className="px-5 pt-2 pb-4"
        style={{
          maxHeight: Math.max(160, height - insets.top - insets.bottom - 80),
        }}
      >
        <View className="mb-3 flex-row items-start gap-3">
          <Text
            accessibilityRole="header"
            className="flex-1 font-display-semibold text-h2 text-ivory"
          >
            {t("explore.ritual.change")}
          </Text>
          <PressableScale
            onPress={close}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
            testID="ritual-picker-close"
            className="min-h-12 min-w-12 items-center justify-center rounded-full"
          >
            <IconSymbol name="xmark" size={24} color={palette.text.primary} />
          </PressableScale>
        </View>
        <Text className="mb-5 font-sans text-body text-ivory-muted">
          {t("explore.ritual.choose_hint")}
        </Text>
        <ScrollView
          style={{ flexShrink: 1 }}
          nestedScrollEnabled
          contentContainerStyle={{ paddingBottom: 24 }}
        >
          <View className="gap-3">
            {ORDER.map((id) => {
              const ritual = RITUALS.find((item) => item.id === id)!;
              return (
                <PressableScale
                  key={id}
                  onPress={() => setDraft(id)}
                  disabled={saving}
                  accessibilityRole="radio"
                  aria-checked={draft === id}
                  accessibilityState={{
                    checked: draft === id,
                    disabled: saving,
                  }}
                  accessibilityLabel={`${t(ritual.labelKey)}. ${t(`explore.ritual.description.${id}`)}${id === currentId ? `. ${t("explore.ritual.current")}` : ""}`}
                  testID={`ritual-choice-${id}`}
                  className={`min-h-24 flex-row items-center gap-4 rounded-[20px] border p-4 ${draft === id ? "border-champagne-soft bg-ink-soft" : "border-line bg-ink"}`}
                >
                  <View className="h-12 w-12 shrink-0 items-center justify-center rounded-[16px] border border-line bg-ink-soft">
                    <IconSymbol
                      name={
                        id === "starter"
                          ? "moon.stars.fill"
                          : id === "memory"
                            ? "book.closed.fill"
                            : "sparkles"
                      }
                      size={26}
                      color={palette.accent.text}
                    />
                  </View>
                  <View className="flex-1 gap-2">
                    <View className="flex-row flex-wrap items-center justify-between gap-2">
                      <Text className="font-display-semibold text-h2 text-ivory">
                        {t(ritual.labelKey)}
                      </Text>
                      {id === currentId ? (
                        <View className="rounded-full border border-line bg-ink-soft px-3 py-1">
                          <Text className="font-sans-medium text-body-sm text-ivory-muted">
                            {t("explore.ritual.current")}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text className="font-sans text-body text-ivory-muted">
                      {t(`explore.ritual.description.${id}`)}
                    </Text>
                  </View>
                  <View
                    accessible={false}
                    className={`h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${draft === id ? "border-champagne-soft" : "border-line"}`}
                  >
                    {draft === id ? (
                      <View className="h-3.5 w-3.5 rounded-full bg-champagne" />
                    ) : null}
                  </View>
                </PressableScale>
              );
            })}
          </View>
        </ScrollView>
        {error ? (
          <Text
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            className="mb-4 font-sans text-body text-ivory"
          >
            {t("explore.ritual.save_error")}
          </Text>
        ) : null}
        <PressableScale
          onPress={() => void confirm()}
          disabled={saving}
          accessibilityRole="button"
          accessibilityState={{ disabled: saving, busy: saving }}
          testID="ritual-picker-confirm"
          className="min-h-14 items-center justify-center rounded-[20px] bg-champagne px-5 py-4"
        >
          <Text className="text-center font-sans-bold text-body text-on-champagne">
            {t(saving ? "explore.ritual.saving" : "explore.ritual.confirm")}
          </Text>
        </PressableScale>
      </View>
    </RitualPickerSurface>
  );
}
