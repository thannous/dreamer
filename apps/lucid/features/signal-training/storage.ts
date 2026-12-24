import {
  createLucidPracticeStore,
  hasPracticeEnvelopeKeys,
  type LucidPracticeStorageErrorReason,
} from '@/apps/lucid/core/services/practiceStore';
import { getKeyValueStorage, type KeyValueStorage } from '@/shared/storage/keyValueStorage';

const VERSION = 1;
const ENVELOPE_KEYS = ['version', 'userScope', 'lastCompletedAt'] as const;

type LucidSignalTrainingEnvelope = {
  version: typeof VERSION;
  userScope: string;
  lastCompletedAt: number | null;
};

export class LucidSignalTrainingStorageError extends Error {
  constructor(readonly reason: LucidPracticeStorageErrorReason, message?: string) {
    super(message ?? reason);
    this.name = 'LucidSignalTrainingStorageError';
  }
}

function parseEnvelope(value: unknown, userScope: string): LucidSignalTrainingEnvelope | null {
  if (!hasPracticeEnvelopeKeys(value, ENVELOPE_KEYS)) return null;
  if (value.version !== VERSION || value.userScope !== userScope) return null;
  const { lastCompletedAt } = value;
  if (
    lastCompletedAt !== null &&
    !(typeof lastCompletedAt === 'number' && Number.isSafeInteger(lastCompletedAt) && lastCompletedAt >= 0)
  ) {
    return null;
  }
  return { version: VERSION, userScope, lastCompletedAt };
}

const store = createLucidPracticeStore<LucidSignalTrainingEnvelope>({
  namespace: 'noctalia_lucid_signal_training',
  suffix: 'state_v1',
  practice: 'Signal training',
  storageLabel: 'signal-training',
  ErrorType: LucidSignalTrainingStorageError,
  version: VERSION,
  keys: ENVELOPE_KEYS,
  parse: parseEnvelope,
  empty: (userScope) => ({ version: VERSION, userScope, lastCompletedAt: null }),
});

export const getLucidSignalTrainingStorageKey = store.storageKey;

export async function loadLucidSignalTrainingCompletedAt(
  userScope: string,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<number | null> {
  return store.run(userScope, storage, async ({ load }) => (await load()).lastCompletedAt);
}

export async function saveLucidSignalTrainingCompletedAt(
  userScope: string,
  completedAt: number,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<void> {
  return store.run(userScope, storage, ({ save }) =>
    save({ version: VERSION, userScope, lastCompletedAt: completedAt })
  );
}

export async function clearLucidSignalTrainingState(
  userScope: string,
  storage: KeyValueStorage = getKeyValueStorage()
): Promise<void> {
  return store.run(userScope, storage, ({ clear }) => clear());
}
