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

const MONDAY = Date.UTC(2026, 11, 21, 7);
const WEDNESDAY = Date.UTC(2026, 11, 23, 7);
const words = (recallText: string, notes = '') => ({ recallText, notes });
const draft = (recallText: string, writtenAt = WEDNESDAY) => ({ ...words(recallText), writtenAt });

function mount(options: { enabled?: boolean } = {}) {
  const view = renderHook(() => useLucidMorningDraft({ userScope: 'guest', enabled: options.enabled ?? true }));
  const type = (recallText: string) => act(() => view.result.current.edit({ recallText }));
  return { ...view, type };
}

describe('useLucidMorningDraft', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: WEDNESDAY });
    jest.clearAllMocks();
    mockLoad.mockResolvedValue(null);
    mockSave.mockResolvedValue(undefined);
    mockClear.mockResolvedValue(undefined);
  });
  afterEach(() => jest.useRealTimers());

  it('writes once after a pause in typing, and at once when the app leaves the foreground', async () => {
    const { type } = mount();
    await act(async () => undefined);
    type('st');
    type('stairs');
    expect(mockSave).not.toHaveBeenCalled();
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave.mock.calls).toEqual([['guest', draft('stairs')]]);
    type('stairs and sea');
    mockOnBackground?.();
    expect(mockSave).toHaveBeenLastCalledWith('guest', draft('stairs and sea'));
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave).toHaveBeenCalledTimes(2);
  });

  it('writes the last words when the screen closes before the pause', async () => {
    const { type, unmount } = mount();
    await act(async () => undefined);
    type('stairs');
    unmount();
    expect(mockSave.mock.calls).toEqual([['guest', draft('stairs')]]);
  });

  it('restores a waiting draft without writing it again', async () => {
    mockLoad.mockResolvedValue(draft('forest', MONDAY));
    const { result } = mount();
    await act(async () => undefined);
    expect(result.current).toMatchObject({ ...draft('forest', MONDAY), restored: true });
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('keeps the date of a dream while it is edited, and dates a new one now', async () => {
    mockLoad.mockResolvedValue({ ...words('forest', 'woke at five'), writtenAt: MONDAY });
    const { result, type } = mount();
    await act(async () => undefined);
    type('forest at night');
    expect(result.current).toMatchObject({ writtenAt: MONDAY, restored: false });
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave).toHaveBeenLastCalledWith('guest', { ...words('forest at night', 'woke at five'), writtenAt: MONDAY });

    // The older note stays, but the dream typed next to it is today's.
    type('');
    expect(result.current.writtenAt).toBe(MONDAY);
    type('river');
    expect(result.current).toMatchObject({ ...words('river', 'woke at five'), writtenAt: WEDNESDAY + 500 });
    act(() => result.current.edit({ recallText: '', notes: '' }));
    expect(result.current.writtenAt).toBeNull();
  });

  it('gives today to the same words typed again after erasing them', async () => {
    mockLoad.mockResolvedValue(draft('forest', MONDAY));
    const { result, type } = mount();
    await act(async () => undefined);
    type('');
    type('forest');
    expect(result.current).toMatchObject({ writtenAt: WEDNESDAY, restored: false });
    act(() => { jest.advanceTimersByTime(500); });
    expect(mockSave.mock.calls).toEqual([['guest', draft('forest')]]);
  });

  it('keeps words typed before the stored draft was read', async () => {
    let finish: (value: unknown) => void = () => undefined;
    mockLoad.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    const { result, type } = mount();
    type('new words');
    await act(async () => finish(draft('older words', MONDAY)));
    expect(result.current).toMatchObject({ ...draft('new words'), restored: false });
  });

  it('does not erase a waiting draft when the screen closes before reading it', () => {
    mockLoad.mockReturnValue(new Promise(() => undefined));
    mount().unmount();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('tries again when a write fails', async () => {
    mockSave.mockRejectedValueOnce(new Error('disk'));
    const { type, unmount } = mount();
    await act(async () => undefined);
    type('stairs');
    await act(async () => { jest.advanceTimersByTime(500); });
    unmount();
    expect(mockSave).toHaveBeenCalledTimes(2);
  });

  it('clears the draft once saved and writes nothing afterwards', async () => {
    const { result, type, unmount } = mount();
    await act(async () => undefined);
    type('stairs');
    await act(async () => { await result.current.discard(); });
    unmount();
    expect(mockClear).toHaveBeenCalledWith('guest');
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('leaves a waiting draft untouched when the screen opens on a voice note and saves it', async () => {
    mockLoad.mockResolvedValue(draft('forest', MONDAY));
    const { result, unmount } = mount({ enabled: false });
    await act(async () => undefined);
    expect(result.current.recallText).toBe('');
    await act(async () => { await result.current.discard(); });
    unmount();
    expect(mockLoad).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockClear).not.toHaveBeenCalled();
  });

  it('forgets its own words when a voice note joins them on the same screen', async () => {
    const view = renderHook(
      ({ enabled }: { enabled: boolean }) => useLucidMorningDraft({ userScope: 'guest', enabled }),
      { initialProps: { enabled: true } },
    );
    await act(async () => undefined);
    act(() => view.result.current.edit({ notes: 'woke at five' }));
    view.rerender({ enabled: false });
    expect(mockSave).toHaveBeenCalledWith('guest', { ...words('', 'woke at five'), writtenAt: WEDNESDAY });
    await act(async () => { await view.result.current.discard(); });
    expect(mockClear).toHaveBeenCalledWith('guest');
  });
});
