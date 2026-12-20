import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native-legacy';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { NoteDraftsContext, type NoteDraft } from '../../NoteDraftsContext';

const mockUpdateDream = jest.fn((_dream: DreamAnalysis): Promise<void> => Promise.resolve());

jest.mock('react-native', () => {
  const React = require('react');
  const createNativeElement = (name: string) => {
    const NativeElement = React.forwardRef(({ children, ...props }: { children?: React.ReactNode }, ref: unknown) =>
      React.createElement(name, { ...props, ref }, children));
    NativeElement.displayName = name;
    return NativeElement;
  };
  return {
    Platform: { OS: 'web', select: (values: Record<string, unknown>) => values.web ?? values.default },
    Pressable: createNativeElement('Pressable'),
    StyleSheet: { flatten: (style: unknown) => (style && typeof style === 'object' ? style : {}) },
    Text: createNativeElement('Text'),
    TextInput: createNativeElement('TextInput'),
    View: createNativeElement('View'),
  };
});
jest.mock('@/shared/ui/icon-symbol', () => ({ IconSymbol: () => null }));
jest.mock('../JournalBook', () => ({ BookSectionMark: () => null }));
jest.mock('@/apps/dreamer/core/ui/ReadMoreToggle', () => ({ ReadMoreToggle: () => null }));
jest.mock('@/apps/dreamer/features/journal/DreamsContext', () => ({
  useDreamsActions: () => ({ updateDream: mockUpdateDream }),
}));
jest.mock('@/shared/i18n/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, currentLang: 'en' }),
}));
jest.mock('@/shared/design/ThemeContext', () => ({ useTheme: () => ({ colors: { textSecondary: '#999' } }) }));
jest.mock('@/shared/design/ContentWindowContext', () => ({ useContentWindow: () => ({ height: 800 }) }));

const { DreamPersonalNotes } = require('../DreamPersonalNotes');

const dream = {
  id: 1,
  clientRequestId: 'dream-1',
  title: 'Dream',
  transcript: 'text',
  personalNotes: [],
} as unknown as DreamAnalysis;

function renderNotes(drafts: Map<string, NoteDraft>, value: DreamAnalysis = dream) {
  return render(
    <NoteDraftsContext.Provider value={drafts}>
      <DreamPersonalNotes dream={value} />
    </NoteDraftsContext.Provider>
  );
}

describe('DreamPersonalNotes', () => {
  beforeEach(() => {
    mockUpdateDream.mockReset();
  });

  it('offers only cancel and save when writing a note on iOS', () => {
    const { Platform } = require('react-native');
    const previous = Platform.OS;
    Platform.OS = 'ios';
    try {
      const view = renderNotes(new Map());
      fireEvent.press(view.getByTestId('dream.note.add'));
      const input = view.getByTestId('dream.note.input');
      fireEvent(input, 'focus');
      expect(view.queryByTestId('dream.note.dismissKeyboard')).toBeNull();
      expect(view.getByTestId('dream.note.save').props.disabled).toBe(true);
      fireEvent.changeText(input, 'A draft');
      expect(view.getByTestId('dream.note.save').props.disabled).toBe(false);
      fireEvent.press(view.getByTestId('dream.note.cancel'));
      expect(view.queryByTestId('dream.note.editor')).toBeNull();
      expect(mockUpdateDream).not.toHaveBeenCalled();
    } finally {
      Platform.OS = previous;
    }
  });

  it('keeps a remounted editor from saving a note whose first save is still in flight', async () => {
    let finishSave!: () => void;
    mockUpdateDream.mockImplementationOnce(() => new Promise<void>((resolve) => { finishSave = resolve; }));
    const drafts = new Map<string, NoteDraft>();
    const first = renderNotes(drafts);
    fireEvent.press(first.getByTestId('dream.note.add'));
    fireEvent.changeText(first.getByTestId('dream.note.input'), 'A note');
    fireEvent.press(first.getByTestId('dream.note.save'));
    expect(mockUpdateDream).toHaveBeenCalledTimes(1);

    // The person leaves the dream page and comes back before the save finishes.
    first.unmount();
    const second = renderNotes(drafts);
    expect(second.getByTestId('dream.note.input').props.value).toBe('A note');
    expect(second.getByTestId('dream.note.save').props.disabled).toBe(true);
    fireEvent.press(second.getByTestId('dream.note.save'));
    expect(mockUpdateDream).toHaveBeenCalledTimes(1);

    await act(async () => { finishSave(); });
    expect(second.queryByTestId('dream.note.editor')).toBeNull();
    expect(drafts.has('dream-1')).toBe(false);
    expect(mockUpdateDream).toHaveBeenCalledTimes(1);
  });

  it('lets a remounted editor retry the draft after the first save fails', async () => {
    let failSave!: () => void;
    mockUpdateDream.mockImplementationOnce(() => new Promise<void>((_, reject) => { failSave = () => reject(new Error('offline')); }));
    const drafts = new Map<string, NoteDraft>();
    const first = renderNotes(drafts);
    fireEvent.press(first.getByTestId('dream.note.add'));
    fireEvent.changeText(first.getByTestId('dream.note.input'), 'A note');
    fireEvent.press(first.getByTestId('dream.note.save'));
    first.unmount();
    const second = renderNotes(drafts);

    await act(async () => { failSave(); });
    expect(second.getByTestId('dream.note.input').props.value).toBe('A note');
    expect(second.getByTestId('dream.note.save').props.disabled).toBe(false);
    expect(drafts.get('dream-1')?.saving).toBeUndefined();

    mockUpdateDream.mockResolvedValueOnce(undefined);
    await act(async () => { fireEvent.press(second.getByTestId('dream.note.save')); });
    expect(mockUpdateDream).toHaveBeenCalledTimes(2);
    expect(second.queryByTestId('dream.note.editor')).toBeNull();
  });
});
