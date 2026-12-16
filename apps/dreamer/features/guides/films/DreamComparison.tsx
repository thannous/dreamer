import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { userTextDirectionStyle } from '@/apps/dreamer/core/dream/textDirection';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import { previewText, repeatsOpening } from '@/apps/dreamer/core/lib/textPreview';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { useDreamsData } from '@/apps/dreamer/features/journal/DreamsContext';
import { sortDreamsByDate } from '@/apps/dreamer/features/journal/filters';
import { Fonts } from '@/shared/design/theme';
import { TypeScale } from '@/shared/design/typeScale';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { PressableScale } from '@/shared/ui/motion';

function JournalExcerpt({ dream }: { dream: DreamAnalysis }) {
  const { t } = useTranslation();
  const { formatDreamStamp } = useLocaleFormatting();
  const [expanded, setExpanded] = useState(false);
  const story = dream.transcript.trim();
  const preview = previewText(story, 140);
  const title = dream.title.trim() || t('journal.detail.untitled_dream');
  return (
    <View style={styles.entry}>
      <Text style={styles.date}>{formatDreamStamp(dream.id)}</Text>
      {!repeatsOpening(title, story) && (
        <Text accessibilityRole="header" style={[styles.title, userTextDirectionStyle(title)]}>{title}</Text>
      )}
      {story && <Text selectable style={[styles.body, userTextDirectionStyle(story)]}>
        {expanded || !preview ? story : preview}
      </Text>}
      {preview && (
        <PressableScale accessibilityRole="button" accessibilityState={{ expanded }}
          style={styles.toggle} onPress={() => setExpanded(!expanded)}>
          <Text style={styles.label}>{t(expanded ? 'common.read_less' : 'common.read_more')}</Text>
        </PressableScale>
      )}
    </View>
  );
}

// Mounted only after the explicit comparison action. Keep journal data outside the DOM scene.
export function DreamComparison({ prompt }: { prompt: string }) {
  const { dreams } = useDreamsData();
  return (
    <View style={styles.list} testID="film.comparison">
      <Text accessibilityRole="header" style={styles.question}>{prompt}</Text>
      {sortDreamsByDate(dreams).slice(0, 2).map(dream => (
        <JournalExcerpt key={getDreamIdentityKey(dream)} dream={dream} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 14, paddingVertical: 16 },
  question: { fontFamily: Fonts.fraunces.regular, ...TypeScale.h2, color: '#FAF1E4' },
  entry: { borderRadius: 16, padding: 16, gap: 6, backgroundColor: '#ffffff0D' },
  date: { fontFamily: Fonts.outfit.medium, ...TypeScale.bodySm, color: '#EFD7B3' },
  title: { fontFamily: Fonts.fraunces.semiBold, ...TypeScale.h3, color: '#FAF1E4' },
  body: { fontFamily: Fonts.outfit.regular, ...TypeScale.body, color: '#FAF1E4' },
  toggle: { alignSelf: 'flex-start', justifyContent: 'center', minHeight: 44 },
  label: { fontFamily: Fonts.outfit.medium, ...TypeScale.body, color: '#EFD7B3' },
});
