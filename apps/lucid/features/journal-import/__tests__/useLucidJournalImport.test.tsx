import { Suspense, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useLucidJournalImport } from '../useLucidJournalImport';
import type { LucidJournalImportRuntimeState } from '@/apps/lucid/features/journal-import/runtime';

let mockUser: { id: string } | null = null;
let mockScope = 'guest';
const mockFactory = jest.fn();
let mockAuthListener: ((user: { id: string } | null) => void) | undefined;
jest.mock('@/shared/auth/auth', () => ({ onAuthChange: (listener: typeof mockAuthListener) => {
  mockAuthListener = listener;
  return () => { if (mockAuthListener === listener) mockAuthListener = undefined; };
} }));
jest.mock('@/shared/auth/AuthContext', () => ({ useAuth: () => ({ user: mockUser }) }));
jest.mock('@/apps/lucid/core/context/LucidTrainerContext', () => ({ useLucidTrainer: () => ({ userScope: mockScope }) }));
jest.mock('@/shared/network/supabase', () => ({ getSupabasePublicConfiguration: () => null }));
jest.mock('@/apps/lucid/features/journal-import/runtime', () => ({ createNativeLucidJournalImportRuntime: (...args: unknown[]) => mockFactory(...args) }));
function runtime() {
  const state: LucidJournalImportRuntimeState = { status: 'idle', preparation: null, snapshot: null, progress: null, errorCode: null };
  return { canPrepare: () => false, getState: () => state, subscribe: jest.fn(() => jest.fn()), inspectLocal: jest.fn(async () => undefined),
    prepare: jest.fn(async () => undefined), confirmStart: jest.fn(async () => undefined), updateCopy: jest.fn(async () => undefined),
    deleteAll: jest.fn(async () => undefined), cancel: jest.fn(async () => undefined), ownerChanged: jest.fn(async () => undefined), dispose: jest.fn(async (): Promise<void> => undefined) };
}
beforeEach(() => { jest.clearAllMocks(); mockScope = 'guest'; mockUser = null; });
it('inspects local storage on mount and requires a user action before remote preparation', async () => {
  const engine = runtime(); mockFactory.mockResolvedValue(engine);
  const { result, unmount } = await renderHook(useLucidJournalImport);
  await waitFor(() => expect(engine.inspectLocal).toHaveBeenCalledTimes(1));
  expect(engine.prepare).not.toHaveBeenCalled();
  expect(mockFactory.mock.calls[0][0].getOwner()).toBeNull();
  expect(engine.confirmStart).not.toHaveBeenCalled();
  await act(() => result.current.prepare('recent30'));
  expect(engine.prepare).toHaveBeenCalledWith('recent30');
  await unmount();
  await waitFor(() => expect(engine.dispose).toHaveBeenCalledTimes(1));
});
it('invalidates the previous owner synchronously and cleans up on transition', async () => {
  mockUser = { id: '11111111-1111-4111-8111-111111111111' };
  mockScope = `user:${mockUser.id}`;
  const first = runtime(); const second = runtime();
  mockFactory.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  const { result, rerender } = await renderHook(useLucidJournalImport);
  await waitFor(() => expect(result.current.available).toBe(true));
  const oldPrepare = result.current.prepare;
  const deps = mockFactory.mock.calls[0][0];
  const oldGeneration = deps.getOwnerGeneration();
  expect(deps.getOwner()).toBe('11111111-1111-4111-8111-111111111111');
  mockUser = { id: '22222222-2222-4222-8222-222222222222' };
  mockScope = `user:${mockUser.id}`;
  await rerender({});
  expect(deps.getOwnerGeneration()).not.toBe(oldGeneration);
  expect(deps.getOwner()).toBe('22222222-2222-4222-8222-222222222222');
  await act(() => oldPrepare('all'));
  expect(first.prepare).not.toHaveBeenCalled();
  await waitFor(() => expect(second.inspectLocal).toHaveBeenCalledTimes(1));
  expect(first.ownerChanged).not.toHaveBeenCalled();
  expect(first.dispose).toHaveBeenCalledTimes(1);
});
it('disposes a factory completing after unmount without inspecting storage', async () => {
  let resolve!: (value: ReturnType<typeof runtime>) => void;
  mockFactory.mockReturnValue(new Promise(done => { resolve = done; }));
  const { unmount } = await renderHook(useLucidJournalImport);
  await act(async () => {});
  await unmount();
  const engine = runtime();
  await act(async () => resolve(engine));
  await waitFor(() => expect(engine.dispose).toHaveBeenCalledTimes(1));
  expect(engine.inspectLocal).not.toHaveBeenCalled();
});

it('waits for previous credential teardown before creating the next owner runtime', async () => {
 const first=runtime(), second=runtime();let finish!:()=>void;
 first.dispose.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
 mockFactory.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
 const {rerender}=await renderHook(useLucidJournalImport);
 await waitFor(()=>expect(first.inspectLocal).toHaveBeenCalled());
 mockUser={id:'11111111-1111-4111-8111-111111111111'};mockScope=`user:${mockUser.id}`;
 await rerender({});await act(async()=>{});
 expect(mockFactory).toHaveBeenCalledTimes(1);
 await act(async()=>finish());
 await waitFor(()=>expect(second.inspectLocal).toHaveBeenCalled());
});

it('also waits for credential teardown across route remounts', async () => {
 const first=runtime(), second=runtime();let finish!:()=>void;
 first.dispose.mockImplementation(()=>new Promise<void>(resolve=>{finish=resolve;}));
 mockFactory.mockResolvedValueOnce(first).mockResolvedValueOnce(second);
 const initial=await renderHook(useLucidJournalImport);
 await waitFor(()=>expect(first.inspectLocal).toHaveBeenCalled());await initial.unmount();
 await renderHook(useLucidJournalImport);await act(async()=>{});
 expect(mockFactory).toHaveBeenCalledTimes(1);
 await act(async()=>finish());
 await waitFor(()=>expect(second.inspectLocal).toHaveBeenCalled());
});

// A browser journey cannot pause an owner render before its effects commit.
it('revokes the previous runtime on auth change before a new owner render suspends', async () => {
  mockUser = { id: '11111111-1111-4111-8111-111111111111' };
  mockScope = `user:${mockUser.id}`;
  const engine = runtime(); mockFactory.mockResolvedValue(engine);
  const pending = new Promise<void>(() => undefined);
  let suspend = false;
  const wrapper = ({ children }: { children: ReactNode }) => <Suspense fallback={null}>{children}</Suspense>;
  const view = await renderHook(() => {
    const imported = useLucidJournalImport();
    if (suspend) throw pending;
    return imported;
  }, { wrapper });
  await waitFor(() => expect(view.result.current.available).toBe(true));
  const oldPrepare = view.result.current.prepare;
  const deps = mockFactory.mock.calls[0][0];
  const generation = deps.getOwnerGeneration();

  mockUser = { id: '22222222-2222-4222-8222-222222222222' };
  mockScope = `user:${mockUser.id}`;
  suspend = true;
  // Authentication is external: revocation must not wait for a render at all.
  mockAuthListener?.(mockUser);
  expect(deps.getOwner()).toBe(mockUser.id);
  expect(deps.getOwnerGeneration()).not.toBe(generation);
  await view.rerender({});
  expect(mockFactory).toHaveBeenCalledTimes(1);
  await act(() => oldPrepare('all'));
  expect(engine.prepare).not.toHaveBeenCalled();
  await view.unmount();
  await waitFor(() => expect(engine.dispose).toHaveBeenCalledTimes(1));
});
