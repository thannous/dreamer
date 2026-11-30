import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { BookSectionMark } from './JournalBook';
import { ReadMoreToggle } from '@/apps/dreamer/core/ui/ReadMoreToggle';
import { previewText } from '@/apps/dreamer/core/lib/textPreview';
import { getDreamIdentityKey } from '@/apps/dreamer/core/dream/identity';
import { NoteDraftsContext } from '../NoteDraftsContext';
import { useDreamsActions } from '@/apps/dreamer/features/journal/DreamsContext';
import { useTranslation } from '@/shared/i18n/useTranslation';
import { IconSymbol } from '@/shared/ui/icon-symbol';
import { useTheme } from '@/shared/design/ThemeContext';
import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { formatDreamDate } from '@/apps/dreamer/core/lib/dateUtils';
import { whileHeld } from '@/shared/platform/attempt';
import { generateUUID } from '@/apps/dreamer/core/dream/utils';
import { PERSONAL_NOTE_MAX_LENGTH, PERSONAL_NOTES_MAX_COUNT } from '@/apps/dreamer/core/dream/personalNotes';
import type { DreamAnalysis, DreamPersonalNote } from '@/apps/dreamer/core/types';

const EMPTY_NOTES: DreamPersonalNote[] = [];

/** Personal writing stays separate from the story, analysis and assistant conversations. */
export function DreamPersonalNotes({ dream, disabled = false, onInteractionChange }: {
  dream: DreamAnalysis;
  disabled?: boolean;
  onInteractionChange?: (active: boolean) => void;
}) {
  const { t, currentLang } = useTranslation();
  const { colors } = useTheme();
  const { updateDream } = useDreamsActions();
  const { height } = useContentWindow();
  const inputRef = useRef<TextInputInstance | null>(null);
  const [inputFocused, setInputFocused] = useState(false);
  const drafts = useContext(NoteDraftsContext);
  const draftKey = dream.clientRequestId ?? getDreamIdentityKey(dream);
  const [editing, setEditing] = useState<DreamPersonalNote | 'new' | null>(() => drafts?.get(draftKey)?.editing ?? null);
  const [draft, setDraft] = useState(() => drafts?.get(draftKey)?.text ?? '');
  const changeDraft = (text: string) => {
    setDraft(text);
    if (editing) drafts?.set(draftKey, { editing, text });
  };
  const [deleting, setDeleting] = useState<string | null>(null);
  // A save started before the page was left still owns this draft.
  const [pendingAtMount] = useState(() => drafts?.get(draftKey)?.saving);
  const [saving, setSaving] = useState(Boolean(pendingAtMount));
  const [error, setError] = useState(false);
  const busy = useRef(false);
  const notes = dream.personalNotes ?? EMPTY_NOTES;
  const interacting = editing !== null || deleting !== null;
  // Reading actions must not cover the note's own save/cancel or confirmation.
  useEffect(() => { onInteractionChange?.(interacting); }, [interacting, onInteractionChange]);
  useEffect(() => () => onInteractionChange?.(false), [onInteractionChange]);
  const locked = disabled || saving || dream.syncState === 'conflict';
  // Validate the same untrimmed draft shown by the counter; never truncate a paste.
  const draftTooLong = draft.length > PERSONAL_NOTE_MAX_LENGTH;
  const lengthError = draftTooLong ? t('notes.too_long', { limit: PERSONAL_NOTE_MAX_LENGTH }) : undefined;
  const close = useCallback(() => {
    drafts?.delete(draftKey);
    setEditing(null); setDraft(''); setError(false); setInputFocused(false);
  }, [draftKey, drafts]);
  useEffect(() => {
    if (!pendingAtMount) return;
    let mounted = true;
    void pendingAtMount.then((saved) => {
      if (!mounted) return;
      setSaving(false);
      if (saved) close(); else setError(true);
    });
    return () => { mounted = false; };
  }, [close, pendingAtMount]);
  const write = useCallback(async (next: DreamPersonalNote[]) => {
    if (locked || busy.current || drafts?.get(draftKey)?.saving) return;
    const submittedDraft = drafts?.get(draftKey);
    let settle: (saved: boolean) => void = () => undefined;
    const inFlight = submittedDraft
      ? { ...submittedDraft, saving: new Promise<boolean>((resolve) => { settle = resolve; }) }
      : undefined;
    if (inFlight) drafts?.set(draftKey, inFlight);
    let saved = false;
    setSaving(true); setError(false);
    await whileHeld(busy, async () => {
      await updateDream({ ...dream, personalNotes: next, clientUpdatedAt: Date.now() });
      saved = true;
      if (drafts?.get(draftKey) === inFlight) close();
      setDeleting(null);
    }, {
      catch: () => {
        // The draft stays for a retry, no longer marked as saving.
        if (inFlight && submittedDraft && drafts?.get(draftKey) === inFlight) drafts.set(draftKey, submittedDraft);
        setError(true);
      },
      finally: () => { setSaving(false); settle(saved); },
    });
  }, [close, draftKey, drafts, dream, locked, updateDream]);
  const save = useCallback(() => {
    const text = draft.trim();
    if (!text || draftTooLong || !editing) return;
    const now = Date.now();
    if (editing === 'new') {
      if (notes.length >= PERSONAL_NOTES_MAX_COUNT) return;
      void write([...notes, { id: generateUUID(), text, createdAt: now, updatedAt: now }]);
    } else {
      // A remote refresh during editing cannot silently replace a newer version.
      const current = notes.find(note => note.id === editing.id);
      if (!current || current.updatedAt !== editing.updatedAt || current.text !== editing.text) { setError(true); return; }
      void write(notes.map(note => note.id === editing.id ? { ...note, text, updatedAt: Math.max(now, note.createdAt) } : note));
    }
  }, [draft, draftTooLong, editing, notes, write]);
  return <View testID="dream.personal-notes" className="mx-2 my-6 border-t border-line pt-5">
    <BookSectionMark label={t('notes.title')} className="mb-2" />
    {notes.map(note => <View key={note.id} testID={`dream.note.${note.id}`} className="mb-4 border-l border-line pl-4">
      <Text className="mb-2 font-sans text-[12px] text-ivory-muted">{formatDreamDate(note.createdAt, currentLang)}
        {note.updatedAt > note.createdAt ? ` · ${t('notes.updated', { date: formatDreamDate(note.updatedAt, currentLang) })}` : ''}</Text>
      <NoteText text={note.text} />
      <View className="flex-row flex-wrap gap-3">
        <Pressable accessibilityRole="button" disabled={locked || editing !== null} onPress={() => { setEditing(note); setDraft(note.text); setError(false); setDeleting(null); }} className="min-h-[44px] justify-center">
          <Text className="font-sans text-[14px] text-champagne-on">{t('notes.edit')}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" disabled={locked || editing !== null} onPress={() => setDeleting(note.id)} className="min-h-[44px] justify-center">
          <Text className="font-sans text-[14px] text-ivory-muted">{t('notes.delete')}</Text>
        </Pressable>
      </View>
      {deleting === note.id ? <View>
        <Text className="font-sans text-[14px] text-ivory">{t('notes.delete_confirm')}</Text>
        <View className="flex-row gap-5">
          <Pressable accessibilityRole="button" disabled={locked} onPress={() => void write(notes.filter(entry => entry.id !== note.id))} className="min-h-[44px] justify-center"><Text className="text-danger-on">{t('notes.delete_confirm_action')}</Text></Pressable>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => setDeleting(null)} className="min-h-[44px] justify-center"><Text className="text-ivory">{t('common.cancel')}</Text></Pressable>
        </View>
      </View> : null}
    </View>)}
    {editing ? <View testID="dream.note.editor" className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text testID="dream.note.count" className="font-sans text-[12px] text-ivory-muted">{draft.length} / {PERSONAL_NOTE_MAX_LENGTH}</Text>
        {Platform.OS === 'ios' && inputFocused ? <Pressable
          testID="dream.note.dismissKeyboard" accessibilityRole="button"
          onPress={() => inputRef.current?.blur()} className="min-h-[44px] justify-center px-2">
          <Text className="font-sans-medium text-[15px] text-champagne-on">{t('common.done')}</Text>
        </Pressable> : null}
      </View>
      {lengthError ? <Text testID="dream.note.length-error" accessibilityRole="alert" accessibilityLiveRegion="polite" className="font-sans text-[14px] text-danger-on">{lengthError}</Text> : null}
      <TextInput ref={inputRef} testID="dream.note.input" accessibilityLabel={t('notes.input')} placeholder={t('notes.prompt')} placeholderTextColor={colors.textSecondary}
        value={draft} onChangeText={changeDraft} multiline editable={!locked} accessibilityHint={lengthError}
        onFocus={() => setInputFocused(true)} onBlur={() => setInputFocused(false)}
        scrollEnabled style={{ maxHeight: Math.max(160, height * 0.36) }}
        textAlignVertical="top" className="min-h-[120px] rounded-xl border border-line bg-ink-soft p-4 font-serif text-[18px] leading-7 text-ivory" />
      <View className="flex-row gap-5">
        <Pressable accessibilityRole="button" testID="dream.note.save" disabled={locked || draftTooLong || !draft.trim()} onPress={save} className="min-h-[44px] justify-center"><Text className="text-champagne-on">{t(saving ? 'notes.saving' : 'notes.save')}</Text></Pressable>
        <Pressable accessibilityRole="button" testID="dream.note.cancel" disabled={saving} onPress={close} className="min-h-[44px] justify-center"><Text className="text-ivory">{t('common.cancel')}</Text></Pressable>
      </View>
    </View> : notes.length < PERSONAL_NOTES_MAX_COUNT ? <Pressable accessibilityRole="button" testID="dream.note.add" disabled={locked} onPress={() => { setEditing('new'); setDraft(''); setError(false); setDeleting(null); }} className="min-h-[44px] flex-row items-center justify-between gap-3">
      <Text className="shrink font-sans text-[15px] text-champagne-on">{t('notes.add')}</Text>
      <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <IconSymbol name="chevron.right" size={14} color={colors.accentText} />
      </View>
    </Pressable> : <Text className="text-ivory-muted">{t('notes.limit')}</Text>}
    {error ? <Text accessibilityRole="alert" className="mt-3 text-danger-on">{t('notes.error')}</Text> : null}
  </View>;
}

/** About eight lines of note; a note may hold 4,000 characters, several screens on a phone. */
const NOTE_PREVIEW_CHARS = 400;

function NoteText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const preview = previewText(text, NOTE_PREVIEW_CHARS);
  return <>
    <Text selectable className="font-serif text-[18px] leading-7 text-ivory">{preview && !expanded ? preview : text}</Text>
    {preview ? <ReadMoreToggle expanded={expanded} onToggle={() => setExpanded(value => !value)} /> : null}
  </>;
}
