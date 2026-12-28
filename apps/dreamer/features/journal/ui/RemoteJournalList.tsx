import React, { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { useTheme } from '@/shared/design/ThemeContext';
import { whileHeld } from '@/shared/platform/attempt';
import type { DreamListItem } from '@/apps/dreamer/features/journal/remote/readContracts';
import { useRemoteJournalList } from '@/apps/dreamer/features/journal/remote/useRemoteJournalList';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';

export function RemoteJournalList({ userId, searchQuery, onOpenDream, header, bottomInset = 0, onScroll, columns = 1 }: {
  userId: string; searchQuery: string; onOpenDream: (item: DreamListItem, edit?: boolean) => Promise<void>;
  header?: React.ReactElement; bottomInset?: number;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  /** The columns of the cards that take these previews' place. */
  columns?: number;
}) {
  const { items, loading, error, complete, loadMore } = useRemoteJournalList(userId);
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { formatShortDate } = useLocaleFormatting();
  const [opening, setOpening] = useState<number | null>(null);
  const [failed, setFailed] = useState<number | null>(null);
  const active = useRef(true);
  const openingRef = useRef(false);
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const open = async (item: DreamListItem, edit = false) => {
    if (openingRef.current) return;
    setOpening(item.id); setFailed(null);
    await whileHeld(openingRef, () => onOpenDream(item, edit), {
      catch: () => { if (active.current) setFailed(item.id); },
      finally: () => { if (active.current) setOpening(null); },
    });
  };
  const query = searchQuery.trim().toLocaleLowerCase();
  const matches = items.filter(item => !query || `${item.title ?? ''} ${item.transcript}`.toLocaleLowerCase().includes(query));
  const grid = columns > 1;
  return <FlatList
    // A FlatList cannot change its number of columns.
    key={columns}
    numColumns={columns}
    testID="journal-remote-preview"
    style={{ flex: 1 }}
    // The tab bar is glass: previews scroll behind it, and the padding clears the last one.
    contentContainerStyle={{ paddingBottom: bottomInset, paddingHorizontal: grid ? 16 : 0 }}
    data={matches}
    keyExtractor={item => String(item.remoteId)}
    ListHeaderComponent={header}
    keyboardShouldPersistTaps="handled"
    onScroll={onScroll}
    scrollEventThrottle={16}
    // The last row's previews keep their column's width.
    renderItem={({ item }) => <View className={grid ? 'flex-1 px-1.5' : 'px-4'} style={{ maxWidth: `${100 / columns}%` }}>
    <View className="mb-3 flex-row items-start rounded-xl bg-ink-soft">
      <Pressable accessibilityRole="button" disabled={opening !== null} onPress={() => { void open(item); }} className="min-w-0 flex-1 p-4">
        <Text className="font-sans-bold text-body text-ivory">{item.title}</Text>
        <Text className="font-sans text-body-sm text-ivory-muted">{formatShortDate(item.id)}</Text>
        <Text numberOfLines={3} className="font-sans text-body text-ivory">{item.transcript}</Text>
        {opening === item.id && <Text className="text-ivory-muted">{t('journal.preview.loading')}</Text>}
        {failed === item.id && <Text accessibilityRole="alert" className="text-ivory">{t('journal.preview.open_failed')}</Text>}
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('journal.detail.edit_page_accessibility')}
        disabled={opening !== null} onPress={() => { void open(item, true); }} className="mr-2 mt-2 h-11 w-11 items-center justify-center">
        <IconSymbol name="pencil" size={20} color={colors.textSecondary} />
      </Pressable>
    </View>
    </View>}
    ListFooterComponent={<View className="p-4">
      <Text className="text-center font-sans text-body-sm text-ivory-muted">{t('journal.preview.scope')}</Text>
      {loading ? <Text className="text-center text-ivory-muted">{t('journal.preview.loading')}</Text> : !complete && <Pressable accessibilityRole="button" onPress={() => { void loadMore(); }} className="min-h-[48px] items-center justify-center"><Text className="text-champagne-on">{t(error ? 'journal.persistence.retry' : 'journal.pagination.more')}</Text></Pressable>}
    </View>}
  />;
}
