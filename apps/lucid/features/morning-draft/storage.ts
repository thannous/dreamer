import {
  createLucidPracticeStore,
  hasPracticeEnvelopeKeys,
  type LucidPracticeStorageErrorReason,
} from '@/apps/lucid/core/services/practiceStore';
import { getKeyValueStorage, type KeyValueStorage } from '@/shared/storage/keyValueStorage';

const VERSION = 1;
const MAX_TEXT_LENGTH = 4_000;
const ENVELOPE_KEYS = ['version', 'userScope', 'recallText', 'notes', 'writtenAt'] as const;

/** The words typed on waking, until they are saved as an observation. */
export type LucidMorningWords = { recallText: string; notes: string };

/** `writtenAt` is when the first of them was typed: the morning they belong to. */
export type LucidMorningDraft = LucidMorningWords & { writtenAt: number };

type LucidMorningDraftEnvelope = LucidMorningDraft & {
  version: typeof VERSION;
  userScope: string;
};

export class LucidMorningDraftStorageError extends Error {
  constructor(readonly reason: LucidPracticeStorageErrorReason, message?: string) {
    super(message ?? reason);
    this.name = 'LucidMorningDraftStorageError';
  }
}

const isDraftText = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= MAX_TEXT_LENGTH;

export const isEmptyLucidMorningDraft = (draft: LucidMorningWords): boolean =>
  !draft.recallText.trim() && !draft.notes.trim();

function parseEnvelope(value: unknown, userScope: string): LucidMorningDraftEnvelope | null {
  if (!hasPracticeEnvelopeKeys(value, ENVELOPE_KEYS)) return null;
  if (value.version !== VERSION || value.userScope !== userScope) return null;
  const { recallText, notes, writtenAt } = value;
  if (!isDraftText(recallText) || !isDraftText(notes)) return null;
  if (typeof writtenAt !== 'number' || !Number.isFinite(writtenAt)) return null;
  return { version: VERSION, userScope, recallText, notes, writtenAt };
}

const store = createLucidPracticeStore<LucidMorningDraftEnvelope>({
  namespace: 'noctalia_lucid_morning_draft',
  suffix: 'draft_v1',
  practice: 'Morning draft',
  storageLabel: 'morning-draft',
  ErrorType: LucidMorningDraftStorageError,
  version: VERSION,
  keys: ENVELOPE_KEYS,
  parse: parseEnvelope,
  empty: (userScope) => ({ version: VERSION, userScope, recallText: '', notes: '', writtenAt: 0 }),
});

export const getLucidMorningDraftStorageKey = store.storageKey;

export async function loadLucidMorningDraft(
  userScope: string,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<LucidMorningDraft | null> {
  return store.run(userScope, storage, async ({ load }) => {
    const { recallText, notes, writtenAt } = await load();
    const draft = { recallText, notes, writtenAt };
    return isEmptyLucidMorningDraft(draft) ? null : draft;
  });
}

/** An emptied field leaves nothing behind on the phone. */
export async function saveLucidMorningDraft(
  userScope: string,
  draft: LucidMorningDraft,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<void> {
  return store.run(userScope, storage, ({ save, clear }) =>
    isEmptyLucidMorningDraft(draft)
      ? clear()
      : save({
          version: VERSION,
          userScope,
          recallText: draft.recallText,
          notes: draft.notes,
          writtenAt: draft.writtenAt,
        })
  );
}

export async function clearLucidMorningDraft(
  userScope: string,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<void> {
  return store.run(userScope, storage, ({ clear }) => clear());
}

/** The guest's words follow them into their account, unless a draft already waits there. */
export async function moveLucidMorningDraft(
  fromScope: string,
  toScope: string,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<void> {
  const draft = await loadLucidMorningDraft(fromScope, storage);
  if (!draft || (await loadLucidMorningDraft(toScope, storage))) return;
  await saveLucidMorningDraft(toScope, draft, storage);
  await clearLucidMorningDraft(fromScope, storage);
}
