/* @jest-environment jsdom */
import { act, renderHook } from '@testing-library/react';

import { useLucidMorningDraft } from '@/apps/lucid/features/morning-draft/useLucidMorningDraft';

const mockLoad = jest.fn();
const mockSave = jest.fn();
const mockClear = jest.fn();
let mockOnBackground: (() => void) | undefined;

jest.mock('@/apps/lucid/features/morning-draft/storage', () => ({
  isEmptyLucidMorningDraft: (draft: { recallText: string; notes: string }) =>
    !draft.recallText.trim() && !draft.notes.trim(),
  loadLucidMorningDraft: (...args: unknown[]) => mockLoad(...args),
  saveLucidMorningDraft: (...args: unknown[]) => mockSave(...args),
  clearLucidMorningDraft: (...args: unknown[]) => mockClear(...args),
}));
jest.mock('@/shared/platform/useAppState', () => ({
  useAppState: (_foreground: unknown, background: () => void) => { mockOnBackground = background; },
}));

const words = (recallText: string, notes = '') => ({ recallText, notes });

function mount(options: { enabled?: boolean; recallText?: string } = {}) {
  const onRestore = jest.fn();
  const view = renderHook(
    (props: { recallText: string }) => useLucidMorningDraft({
      userScope: 'guest',
      enabled: options.enabled ?? true,
      draft: words(props.recallText),
      onRestore,
    }),
    { initialProps: { recallText: options.recallText ?? '' } }
  );
  return { ...view, onRestore };
}

describe('useLucidMorningDraft', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
    mockLoad.mockResolvedValue(null);
    mockSave.mockResolvedValue(undefined);
    mockClear.mockResolvedValue(undefined);
  });
  afterEach(() => jest.useRealTimers());

  it('writes once after a pause in typing, and at once when the app leaves the foreground', async () => {
    const { rerender } = mount();
    await act(async () => undefined);
    rerender({ recallText: 'st' });
    rerender({ recallText: 'stairs' });
    expect(mockSave).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave.mock.calls).toEqual([['guest', words('stairs')]]);
    rerender({ recallText: 'stairs and sea' });
    mockOnBackground?.();
    expect(mockSave).toHaveBeenLastCalledWith('guest', words('stairs and sea'));
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave).toHaveBeenCalledTimes(2);
  });

  it('writes the last words when the screen closes before the pause', async () => {
    const { rerender, unmount } = mount();
    await act(async () => undefined);
    rerender({ recallText: 'stairs' });
    unmount();
    expect(mockSave.mock.calls).toEqual([['guest', words('stairs')]]);
  });

  it('restores a waiting draft without writing it again', async () => {
    mockLoad.mockResolvedValue(words('forest'));
    const { onRestore, rerender } = mount();
    await act(async () => undefined);
    expect(onRestore).toHaveBeenCalledWith(words('forest'));
    rerender({ recallText: 'forest' });
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('keeps words typed before the stored draft was read', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mockLoad.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { onRestore, rerender } = mount();
    rerender({ recallText: 'new words' });
    await act(async () => finish(words('older words')));
    expect(onRestore).not.toHaveBeenCalled();
  });

  it('does not erase a waiting draft when the screen closes before reading it', () => {
    mockLoad.mockReturnValue(new Promise(() => undefined));
    mount().unmount();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('tries again when a write fails', async () => {
    mockSave.mockRejectedValueOnce(new Error('disk'));
    const { rerender, unmount } = mount();
    await act(async () => undefined);
    rerender({ recallText: 'stairs' });
    await act(async () => { jest.advanceTimersByTime(500); });
    unmount();
    expect(mockSave).toHaveBeenCalledTimes(2);
  });

  it('clears the draft once saved and writes nothing afterwards', async () => {
    const { result, unmount } = mount({ recallText: 'stairs' });
    await act(async () => undefined);
    await act(async () => { await result.current.discard(); });
    unmount();
    expect(mockClear).toHaveBeenCalledWith('guest');
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('leaves a waiting draft untouched when the screen opens on a voice note', async () => {
    mockLoad.mockResolvedValue(words('forest'));
    const { onRestore, unmount } = mount({ enabled: false });
    await act(async () => undefined);
    unmount();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(onRestore).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });
});
