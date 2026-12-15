import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { generateUUID } from '@/apps/dreamer/core/dream/utils';
import { useLocaleFormatting } from '@/apps/dreamer/core/hooks/useLocaleFormatting';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { useDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { BookSubheading } from '@/apps/dreamer/features/journal/ui/JournalBook';
import {
  changeSymbolLink, resolveLinkKey, verifiedSymbolExcerpt,
  type LinkedSymbol, type SymbolIndex,
} from '@/apps/dreamer/features/symbols/links';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { TID } from '@/shared/platform/testIDs';
import { PressableScale } from '@/shared/ui/motion';

import { sameDream } from './usePersonalSymbolConfirmation';

/** Compare the latest pair on this device. Old readings may have only a title. */
export function SymbolChanges({ symbol, dream, onOpen }: {
  symbol: LinkedSymbol;
  dream: DreamAnalysis | null;
  onOpen: (target: DreamAnalysis) => void;
}) {
  const { t } = useTranslation();
  const { formatDate } = useLocaleFormatting();
  if (symbol.appearances.length < 2) return null;
  return (
    <View className="gap-3">
      <BookSubheading>{t('journal.symbols.changes')}</BookSubheading>
      <View className="gap-3 border-l border-champagne-soft pl-4">
        {symbol.appearances.slice(-2).map(appearance => {
          const target = appearance.dream;
          const quote = verifiedSymbolExcerpt(appearance);
          const date = formatDate(target.id, { day: 'numeric', month: 'short', year: 'numeric' });
          const line = quote ? `“${quote}”` : target.title.trim() || appearance.insight.name;
          const current = sameDream(target, dream);
          return (
            <PressableScale key={getDreamIdentityKey(target)} testID={TID.List.DreamSymbolCompare(target.id)}
              accessibilityRole="button" accessibilityLabel={`${date}, ${line}`}
              accessibilityHint={t('journal.symbols.timeline.open_hint')} onPress={() => onOpen(target)}
              className="min-h-11 justify-center gap-1">
              <Text className="font-sans-medium text-[12px] uppercase tracking-[1.4px] text-champagne-on">
                {current ? `${date} · ${t('journal.symbols.timeline.current')}` : date}
              </Text>
              <Text className="font-serif-italic text-[17px] leading-6 text-ivory">{line}</Text>
            </PressableScale>
          );
        })}
      </View>
      <Text className="font-serif text-[16px] leading-6 text-ivory">{t('journal.symbols.compare')}</Text>
    </View>
  );
}

/** Keep the sheet on the corrected occurrence even when the previous thread disappears. */
export function useSymbolCorrection(index: SymbolIndex, linkKey: string | null, onSelect: (key: string) => void) {
  const { updateDream } = useDreamsActions();
  const active = useRef(linkKey);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  if (failedKey && failedKey !== linkKey) setFailedKey(null);
  useEffect(() => {
    active.current = linkKey;
    return () => { active.current = null; };
  }, [linkKey]);

  const change = async (target: DreamAnalysis, restore: boolean) => {
    if (!linkKey || saving.current) return;
    const id = restore ? null : generateUUID();
    const symbols = changeSymbolLink(index, target, linkKey, id);
    const position = target.symbols?.findIndex(item => resolveLinkKey(index, item) === linkKey) ?? -1;
    const next = symbols && position >= 0 ? resolveLinkKey(index, symbols[position]) : null;
    if (!symbols || !next) return;
    saving.current = true;
    setBusy(true);
    setFailedKey(null);
    try {
      await updateDream({ ...target, symbols, clientUpdatedAt: Date.now() });
      if (active.current === linkKey) onSelect(next);
    } catch {
      if (active.current === linkKey) setFailedKey(linkKey);
    }
    saving.current = false;
    setBusy(false);
  };
  return { busy, failed: Boolean(failedKey), change };
}

export function SymbolLinkEditor({ symbol, correction }: {
  symbol: LinkedSymbol;
  correction: ReturnType<typeof useSymbolCorrection>;
}) {
  const { t } = useTranslation();
  const { formatDate } = useLocaleFormatting();
  const [editing, setEditing] = useState(false);
  const detached = symbol.linkKey.startsWith('s:');
  if (!detached && symbol.appearances.length < 2) return null;
  const { busy, failed, change } = correction;
  return (
    <View className="gap-2">
      {detached ? (
        <PressableScale testID={TID.Button.DreamSymbolRestore} disabled={busy} accessibilityRole="button"
          className="min-h-11 items-center justify-center" onPress={() => void change(symbol.appearances[0].dream, true)}>
          <Text className="font-sans-bold text-[15px] text-champagne-on">{t('journal.symbols.restore')}</Text>
        </PressableScale>
      ) : (
        <>
          <PressableScale testID={TID.Button.DreamSymbolEdit} disabled={busy} accessibilityRole="button"
            accessibilityState={{ expanded: editing }} className="min-h-11 justify-center self-center"
            onPress={() => setEditing(!editing)}>
            <Text className="font-sans-medium text-[14px] text-champagne-on underline">
              {editing ? t('common.cancel') : t('journal.symbols.edit')}
            </Text>
          </PressableScale>
          {editing ? (
            <View className="gap-2">
              <Text className="font-sans text-[14px] leading-5 text-ivory-muted">{t('journal.symbols.choose')}</Text>
              {symbol.appearances.slice().reverse().map(({ dream }) => {
                const date = formatDate(dream.id, { day: 'numeric', month: 'short', year: 'numeric' });
                return (
                  <PressableScale key={getDreamIdentityKey(dream)} testID={TID.List.DreamSymbolSeparate(dream.id)}
                    accessibilityRole="button" disabled={busy} onPress={() => void change(dream, false)}
                    accessibilityLabel={`${t('journal.symbols.separate')}, ${date}, ${dream.title}`}
                    className="min-h-11 flex-row items-center gap-3 border-b border-champagne-soft py-2">
                    <View className="flex-1 gap-1">
                      <Text className="font-sans text-[12px] text-ivory-muted">{date}</Text>
                      <Text className="font-serif text-[16px] text-ivory">{dream.title}</Text>
                    </View>
                    <Text className="font-sans-bold text-[14px] text-champagne-on">{t('journal.symbols.separate')}</Text>
                  </PressableScale>
                );
              })}
            </View>
          ) : null}
        </>
      )}
      {failed ? <Text accessibilityRole="alert" className="text-center text-ivory">{t('journal.symbols.failed')}</Text> : null}
    </View>
  );
}
