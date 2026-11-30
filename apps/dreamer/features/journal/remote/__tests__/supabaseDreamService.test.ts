import { beforeEach, describe, expect, it, jest } from '@jest/globals';

const mocks = ((factory: any) => factory())(() => {
  const storageUpload = jest.fn();
  const storageRemove = jest.fn().mockResolvedValue({});
  const storageGetPublicUrl = jest.fn((path: string) => ({
    data: { publicUrl: `https://cdn.example.com/${path}` },
  }));
  const storageCreateSignedUrl = jest.fn(async (path: string) => ({
    data: { signedUrl: `https://signed.example.com/${path}?token=owner` },
    error: null,
  }));

  return {
    from: jest.fn(),
    rpc: undefined as undefined | jest.Mock,
    storageUpload,
    storageRemove,
    storageGetPublicUrl,
    storageCreateSignedUrl,
    storageFrom: jest.fn(() => ({
      upload: storageUpload,
      remove: storageRemove,
      getPublicUrl: storageGetPublicUrl,
      createSignedUrl: storageCreateSignedUrl,
    })),
    authGetSession: jest.fn(async () => ({ data: { session: { user: { id: 'user-1' } } } })),
    authGetUser: jest.fn(async () => ({ data: { user: { id: 'user-1' } } })),
  };
});

jest.mock('@supabase/supabase-js', () => ({
  createClient: jest.fn(() => ({
    from: mocks.from,
    rpc: mocks.rpc,
    storage: { from: mocks.storageFrom },
    auth: { getUser: mocks.authGetUser, getSession: mocks.authGetSession },
  })),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { WEBP: 'webp' },
  ImageManipulator: { manipulate: () => ({
    resize() {}, release() {}, renderAsync: async () => ({
      saveAsync: async () => ({ uri: 'file:///cache/test.webp' }), release() {},
    }),
  }) },
}));

jest.mock('expo-file-system', () => ({
  File: class { async bytes() { return Uint8Array.of(116, 101, 115, 116); } delete() {} },
}));

describe('supabaseDreamService', () => {
  const pageQuery = (response: jest.Mock) => {
    let subsequent = false;
    const query: any = {
      eq: jest.fn(() => query), lte: jest.fn(() => query),
      lt: jest.fn(() => { subsequent = true; return query; }),
      order: jest.fn(() => query),
      limit: jest.fn(async () => subsequent ? { data: [], error: null } : response()),
    };
    return query;
  };

  const buildDream = (overrides: Record<string, unknown> = {}) => ({
    id: 1,
    clientRequestId: 'dream-req-1',
    transcript: 't',
    title: 'x',
    interpretation: '',
    shareableQuote: '',
    imageUrl: '',
    dreamType: 'Symbolic Dream',
    chatHistory: [],
    isFavorite: false,
    ...overrides,
  });

  const buildRow = (overrides: Record<string, unknown> = {}) => ({
    id: 42,
    created_at: '2020-01-01T00:00:00.000Z',
    user_id: 'user-1',
    transcript: 't',
    title: 'x',
    interpretation: '',
    shareable_quote: '',
    image_url: null,
    chat_history: [],
    theme: null,
    dream_type: 'Symbolic Dream',
    is_favorite: false,
    image_generation_failed: false,
    is_analyzed: false,
    analyzed_at: null,
    analysis_status: 'none',
    analysis_request_id: null,
    exploration_started_at: null,
    client_request_id: 'dream-req-1',
    has_person: null,
    has_animal: null,
    memory: {},
    ...overrides,
  });

  beforeEach(() => {
    mocks.authGetSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
    jest.resetModules();
    jest.clearAllMocks();
    mocks.rpc = undefined;
    mocks.storageCreateSignedUrl.mockImplementation(async (path: string) => ({
      data: { signedUrl: `https://signed.example.com/${path}?token=owner` },
      error: null,
    }));
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.com';
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
  });

  it('resumes guest notes with a stable recovery receipt through old schemas and lost responses', async () => {
    let upgraded = false;
    let loseResponse = false;
    let writes = 0;
    const receipts = new Map<string, unknown>();
    mocks.rpc = jest.fn(async (_name: string, { mutations }: { mutations: Record<string, any>[] }) => {
      const request = mutations[0];
      expect(request.payload).not.toHaveProperty('migrationRecovery');
      let result = receipts.get(request.client_request_id);
      if (!result) {
        writes += 1;
        result = { mutation_id: request.mutation_id, client_request_id: request.client_request_id,
          operation: request.operation, status: 'ack', remote_id: 42,
          dream: buildRow({ revision_id: `r${writes}`, title: request.payload.title, ...(upgraded ? { personal_notes: request.payload.personal_notes } : {}) }) };
        receipts.set(request.client_request_id, result);
      }
      if (loseResponse) { loseResponse = false; throw new Error('Response lost'); }
      return { error: null, data: [result] };
    });
    const { createDreamInSupabase } = require('../supabaseDreamService');
    const personalNotes = [{ id: '11111111-1111-4111-8111-111111111111', text: 'Guest writing', createdAt: 1, updatedAt: 1 }];
    const original = buildDream({ personalNotes });
    const first = await createDreamInSupabase(original, 'user-1').catch((error: Error) => error);
    expect(first).toMatchObject({ name: 'IncompleteJournalAckError', migrationRecovery: { userId: 'user-1', revisionId: 'r1', remoteId: 42 } });
    // The original server receipt has a different mutation_id after restart.
    await expect(createDreamInSupabase(original, 'user-1')).rejects.toMatchObject({ name: 'IncompleteJournalAckError' });
    let pending = { ...original, migrationRecovery: first.migrationRecovery };
    const second = await createDreamInSupabase(pending, 'user-1').catch((error: Error) => error);
    expect(second.migrationRecovery.revisionId).toBe('r2');
    expect(second.migrationRecovery.receiptId).not.toBe(first.migrationRecovery.receiptId);
    pending = { ...pending, migrationRecovery: second.migrationRecovery };
    expect(pending).not.toHaveProperty('remoteId');
    await expect(createDreamInSupabase(pending, 'other-account')).rejects.toThrow('another account');
    upgraded = true;
    loseResponse = true;
    await expect(createDreamInSupabase(pending, 'user-1')).rejects.toThrow('Response lost');
    const saved = await createDreamInSupabase(pending, 'user-1');
    expect(saved).toMatchObject({ remoteId: 42, personalNotes });
    expect(saved).not.toHaveProperty('migrationRecovery');
    expect(writes).toBe(3);
    expect(receipts.size).toBe(3);
    const newerNotes = [{ ...personalNotes[0], text: 'Newer guest writing', updatedAt: 2 }];
    const changed = await createDreamInSupabase({ ...pending, personalNotes: newerNotes }, 'user-1').catch((error: Error) => error);
    expect(changed).toMatchObject({ name: 'IncompleteJournalAckError', migrationRecovery: { revisionId: 'r3' } });
    const newest = await createDreamInSupabase({ ...pending, personalNotes: newerNotes, migrationRecovery: changed.migrationRecovery }, 'user-1');
    expect(newest.personalNotes).toEqual(newerNotes);
    expect(writes).toBe(4);
    const renamed = { ...pending, personalNotes: newerNotes, title: 'Edited after lost response',
      migrationRecovery: { ...changed.migrationRecovery, localChanges: true } };
    const titleRecovery = await createDreamInSupabase(renamed, 'user-1').catch((error: Error) => error);
    expect(titleRecovery).toMatchObject({ name: 'IncompleteJournalAckError', migrationRecovery: { revisionId: 'r4' } });
    const renamedSaved = await createDreamInSupabase({ ...renamed, migrationRecovery: titleRecovery.migrationRecovery }, 'user-1');
    expect(renamedSaved.title).toBe(renamed.title);
    expect(writes).toBe(5);
  });

  it('passes an incomplete online acknowledgement identity to the durable fallback', async () => {
    mocks.rpc = jest.fn(async (_name: string, { mutations }: { mutations: { mutation_id: string; client_request_id: string }[] }) => ({
      error: null, data: [{ mutation_id: mutations[0].mutation_id, client_request_id: mutations[0].client_request_id,
        operation: 'update', status: 'ack', remote_id: 42, dream: buildRow({ revision_id: 'acknowledged-revision' }) }],
    }));
    const { updateDreamInSupabase } = require('../supabaseDreamService');
    await expect(updateDreamInSupabase(buildDream({ remoteId: 42, revisionId: 'old-revision', personalNotes: [
      { id: '11111111-1111-4111-8111-111111111111', text: 'Keep me', createdAt: 1, updatedAt: 1 },
    ] }))).rejects.toMatchObject({
      name: 'IncompleteJournalAckError', identity: { remoteId: 42, revisionId: 'acknowledged-revision' },
    });
  });

  it('updateDreamInSupabase throws when remoteId is missing', async () => {
    const { updateDreamInSupabase } = require('../supabaseDreamService');

    await expect(
      updateDreamInSupabase({
        id: 1,
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
      } as any),
    ).rejects.toThrow('Missing remote id');
  });

  it('createDreamInSupabase retries without image_generation_failed on PGRST204', async () => {
    const singleMock = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'PGRST204', message: 'column dreams.image_generation_failed does not exist' },
      })
      .mockResolvedValueOnce({
        data: {
          id: 42,
          created_at: '2020-01-01T00:00:00.000Z',
          user_id: 'user-1',
          transcript: 't',
          title: 'x',
          interpretation: '',
          shareable_quote: '',
          image_url: null,
          chat_history: [],
          theme: null,
          dream_type: 'Symbolic Dream',
          is_favorite: false,
          image_generation_failed: true,
          is_analyzed: true,
          analyzed_at: null,
          analysis_status: 'done',
          analysis_request_id: null,
          exploration_started_at: null,
          client_request_id: 'req-1',
        },
        error: null,
      });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      {
        id: 1,
        clientRequestId: 'req-1',
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      } as any,
      'user-1',
    );

    expect(upsertMock).toHaveBeenCalledTimes(2);

    const firstRow = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    const secondRow = (((upsertMock as any).mock.calls[1]?.[0] ?? {}) as unknown) as Record<string, unknown>;

    expect(firstRow).toHaveProperty('image_generation_failed');
    expect(secondRow).not.toHaveProperty('image_generation_failed');

    // Mapping sanity checks from the returned row.
    expect(dream.remoteId).toBe(42);
    expect(dream.thumbnailUrl).toBeUndefined();
    expect(dream.imageGenerationFailed).toBe(true);
  });

  it('createDreamInSupabase retries without client_updated_at on schema cache errors', async () => {
    const singleMock = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST204',
          message: "Could not find the 'client_updated_at' column of 'dreams' in the schema cache",
        },
      })
      .mockResolvedValueOnce({
        data: buildRow({
          client_updated_at: null,
          is_analyzed: true,
          analysis_status: 'done',
        }),
        error: null,
      });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      {
        ...buildDream({
          clientUpdatedAt: 1_700_000_000_000,
          isAnalyzed: true,
          analysisStatus: 'done',
        }),
      } as any,
      'user-1',
    );

    expect(upsertMock).toHaveBeenCalledTimes(2);

    const firstRow = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    const secondRow = (((upsertMock as any).mock.calls[1]?.[0] ?? {}) as unknown) as Record<string, unknown>;

    expect(firstRow).toHaveProperty('client_updated_at');
    expect(firstRow).toHaveProperty('image_generation_failed');
    expect(secondRow).not.toHaveProperty('client_updated_at');
    expect(secondRow).toHaveProperty('image_generation_failed');
    expect(dream.remoteId).toBe(42);
    expect(dream.analysisStatus).toBe('done');
  });

  it('createDreamInSupabase persists remembered dream memory metadata', async () => {
    const memory = {
      version: 1,
      origin: 'remembered',
      anchorDream: true,
      dejaVu: true,
      rememberedKind: 'old',
      approximatePeriod: 'childhood',
      strongestFragment: 'place',
      createdFrom: 'profile',
    };
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({ memory }),
      error: null,
    });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      buildDream({ memory }) as any,
      'user-1',
    );

    const row = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(row.memory).toEqual(memory);
    expect(dream.memory).toEqual(memory);
  });

  it('createDreamInSupabase stores the analysis prompt version inside analysis_details', async () => {
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({
        analysis_details: {
          symbols: [{ name: 'Water', meaning: 'Flow' }],
          promptVersion: 'analysis-2026-08-19.1',
        },
      }),
      error: null,
    });
    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({ single: singleMock })),
    }));
    mocks.from.mockReturnValue({ upsert: upsertMock });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      buildDream({
        symbols: [{ name: 'Water', meaning: 'Flow' }],
        promptVersion: 'analysis-2026-08-19.1',
      }) as any,
      'user-1',
    );

    const row = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(row.analysis_details).toEqual({
      symbols: [{ name: 'Water', meaning: 'Flow' }],
      promptVersion: 'analysis-2026-08-19.1',
    });
    expect(dream.promptVersion).toBe('analysis-2026-08-19.1');
  });

  it('createDreamInSupabase preserves unknown analysis_details and the transcript hash', async () => {
    const analysisDetails = {
      symbols: [{ name: 'Water', meaning: 'Flow' }],
      promptVersion: 'analysis-2026-08-19.1',
      analysisTranscriptHash: 'v1:abcd1234',
    };
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({ analysis_details: analysisDetails }),
      error: null,
    });
    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({ single: singleMock })),
    }));
    mocks.from.mockReturnValue({ upsert: upsertMock });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      buildDream({
        symbols: [{ name: 'Water', meaning: 'Flow' }],
        promptVersion: 'analysis-2026-08-19.1',
        analysisTranscriptHash: 'v1:abcd1234',
        analysisDetails: {
          customSignal: 'drop-me',
          analysisTranscriptHash: 'v1:oldhash',
        },
      }) as any,
      'user-1',
    );

    const row = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(row.analysis_details).toEqual(analysisDetails);
    expect(dream.promptVersion).toBe('analysis-2026-08-19.1');
    expect(dream.analysisTranscriptHash).toBe('v1:abcd1234');
    expect(dream.analysisDetails).toEqual(analysisDetails);
    expect(dream.analysisDetails).not.toHaveProperty('customSignal');
  });

  it('createDreamInSupabase drops invalid known analysis_details and unknown keys', async () => {
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({
        analysis_details: {
          analysisTranscriptHash: 'v1:abcd1234',
          reflectionQuestions: ['What remains?'],
        },
      }),
      error: null,
    });
    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({ single: singleMock })),
    }));
    mocks.from.mockReturnValue({ upsert: upsertMock });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    await createDreamInSupabase(
      buildDream({
        analysisDetails: {
          symbols: [{ bad: true }],
          emotions: [{ name: 'Fear' }],
          reflectionQuestions: [42, 'What remains?'],
          promptVersion: '',
          analysisTranscriptHash: 'not-a-hash',
          customSignal: 'keep-me',
        },
        analysisTranscriptHash: 'v1:abcd1234',
      }) as any,
      'user-1',
    );

    const row = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(row.analysis_details).toEqual({
      reflectionQuestions: ['What remains?'],
      analysisTranscriptHash: 'v1:abcd1234',
    });
    expect(row.analysis_details).not.toHaveProperty('customSignal');
  });

  it('createDreamInSupabase rejects unknown analysis_details keys and keeps expected fields', async () => {
    const expectedDetails = {
      symbols: [{ name: 'Door', meaning: 'Passage' }],
      emotions: [{ name: 'Calm', insight: 'Still water' }],
      reflectionQuestions: ['What stayed?'],
      promptVersion: 'analysis-2026-08-19.1',
      analysisTranscriptHash: 'v1:abcd1234',
    };
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({ analysis_details: expectedDetails }),
      error: null,
    });
    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({ single: singleMock })),
    }));
    mocks.from.mockReturnValue({ upsert: upsertMock });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      buildDream({
        ...expectedDetails,
        analysisDetails: {
          ...expectedDetails,
          customSignal: 'drop-me',
          serverOwnerField: { injected: true },
        },
      }) as any,
      'user-1',
    );

    const row = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(row.analysis_details).toEqual(expectedDetails);
    expect(row.analysis_details).not.toHaveProperty('customSignal');
    expect(row.analysis_details).not.toHaveProperty('serverOwnerField');
    expect(dream.analysisDetails).toEqual(expectedDetails);
    expect(dream.symbols).toEqual(expectedDetails.symbols);
    expect(dream.emotions).toEqual(expectedDetails.emotions);
    expect(dream.reflectionQuestions).toEqual(expectedDetails.reflectionQuestions);
    expect(dream.promptVersion).toBe(expectedDetails.promptVersion);
    expect(dream.analysisTranscriptHash).toBe(expectedDetails.analysisTranscriptHash);
  });

  it('updateDreamInSupabase keeps allowlisted analysis_details and drops unknown keys', async () => {
    const expectedDetails = {
      symbols: [{ name: 'Moon', meaning: 'Night' }],
      promptVersion: 'analysis-2026-08-19.1',
      analysisTranscriptHash: 'v1:abcd1234',
    };
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({
        id: 123,
        analysis_details: expectedDetails,
      }),
      error: null,
    });
    const updateMock = jest.fn((_row: any) => ({
      eq: jest.fn(() => ({
        select: jest.fn(() => ({
          single: singleMock,
        })),
      })),
    }));
    mocks.from.mockReturnValue({ update: updateMock });

    const { updateDreamInSupabase } = require('../supabaseDreamService');

    const dream = await updateDreamInSupabase({
      ...buildDream({
        remoteId: 123,
        symbols: expectedDetails.symbols,
        promptVersion: expectedDetails.promptVersion,
        analysisTranscriptHash: expectedDetails.analysisTranscriptHash,
        analysisDetails: {
          customSignal: 'drop-me',
          promptVersion: expectedDetails.promptVersion,
        },
      }),
    } as any);

    const row = (((updateMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(row.analysis_details).toEqual(expectedDetails);
    expect(row.analysis_details).not.toHaveProperty('customSignal');
    expect(dream.analysisDetails).toEqual(expectedDetails);
    expect(dream.symbols).toEqual(expectedDetails.symbols);
    expect(dream.promptVersion).toBe(expectedDetails.promptVersion);
    expect(dream.analysisTranscriptHash).toBe(expectedDetails.analysisTranscriptHash);
  });

  it('createDreamInSupabase preserves remembered memory when retrying without the memory column', async () => {
    const memory = {
      version: 1,
      origin: 'remembered',
      anchorDream: true,
      dejaVu: true,
      rememberedKind: 'recurring',
      approximatePeriod: 'childhood',
      strongestFragment: 'place',
      createdFrom: 'onboarding',
      createdFromOnboarding: true,
    };
    const expectedMemory = {
      ...memory,
      recurring: true,
    };
    const singleMock = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST204',
          message: "Could not find the 'memory' column of 'dreams' in the schema cache",
        },
      })
      .mockResolvedValueOnce({
        data: buildRow({ memory: undefined }),
        error: null,
      });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      buildDream({ memory }) as any,
      'user-1',
    );

    const firstRow = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    const secondRow = (((upsertMock as any).mock.calls[1]?.[0] ?? {}) as unknown) as Record<string, unknown>;

    expect(firstRow.memory).toEqual(expectedMemory);
    expect(secondRow).not.toHaveProperty('memory');
    expect(dream.memory).toEqual(expectedMemory);
  });

  it('mapRowToDream forces imageGenerationFailed=false when image_url is present', async () => {
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: {
        id: 7,
        created_at: '2020-01-01T00:00:00.000Z',
        user_id: 'user-1',
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareable_quote: '',
        image_url: 'https://example.com/dream.webp',
        chat_history: [],
        theme: null,
        dream_type: 'Symbolic Dream',
        is_favorite: false,
        image_generation_failed: true,
        is_analyzed: false,
        analyzed_at: null,
        analysis_status: 'none',
        analysis_request_id: null,
        exploration_started_at: null,
        client_request_id: 'req-1',
      },
      error: null,
    });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      {
        id: 1,
        clientRequestId: 'req-1',
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: 'https://example.com/dream.webp',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      } as any,
      'user-1',
    );

    expect(dream.thumbnailUrl).toBe('https://example.com/dream.webp');
    expect(dream.imageGenerationFailed).toBe(false);
  });

  it('syncDreamMutationsInSupabase sends a 10000-character transcript in the create RPC payload', async () => {
    const longTranscript = 'a'.repeat(10_000);
    mocks.rpc = jest.fn().mockResolvedValue({
      data: [
        {
          mutation_id: 'mut-create',
          client_request_id: 'mutation-create',
          operation: 'create',
          status: 'ack',
          remote_id: 42,
          dream: buildRow({ transcript: longTranscript }),
        },
      ],
      error: null,
    });

    const { syncDreamMutationsInSupabase } = require('../supabaseDreamService');

    const [result] = await syncDreamMutationsInSupabase(
      [
        {
          version: 1,
          id: 'mut-create',
          userScope: 'user:user-1',
          entityType: 'dream',
          entityKey: 'client:dream-req-1',
          operation: 'create',
          clientRequestId: 'mutation-create',
          clientUpdatedAt: 1,
          payload: {
            dream: buildDream({ transcript: longTranscript }),
          },
          status: 'pending',
          retryCount: 0,
          createdAt: 1,
        },
      ],
      'user-1',
    );

    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    const rpcPayload = mocks.rpc?.mock.calls[0]?.[1]?.mutations?.[0]?.payload as Record<string, unknown>;
    expect(rpcPayload?.transcript).toBe(longTranscript);
    expect(String(rpcPayload?.transcript)).toHaveLength(10_000);
    expect(result).toEqual(expect.objectContaining({ mutationId: 'mut-create', status: 'ack', remoteId: 42 }));
  });

  it('fetchDreamsFromSupabase returns a 10000-character transcript unchanged', async () => {
    const longTranscript = 'a'.repeat(10_000);
    const orderMock = jest.fn().mockResolvedValue({
      data: [
        buildRow({
          id: 777,
          transcript: longTranscript,
          client_request_id: 'offline-10k-create',
        }),
      ],
      error: null,
    });

    mocks.from.mockReturnValue({
      select: jest.fn(() => pageQuery(orderMock)),
    });

    const { fetchDreamsFromSupabase } = require('../supabaseDreamService');
    const dreams = await fetchDreamsFromSupabase();

    expect(dreams).toHaveLength(1);
    expect(dreams[0]?.transcript).toBe(longTranscript);
    expect(dreams[0]?.transcript).toHaveLength(10_000);
    expect(dreams[0]?.clientRequestId).toBe('offline-10k-create');
  });

  it('does not share receipt identity between distinct same-date remote dreams', async () => {
    mocks.rpc = jest.fn().mockImplementation(async (_name: string, args: any) => ({
      data: args.mutations.map((mutation: any) => ({
        mutation_id: mutation.mutation_id, operation: 'update', status: 'ack',
        remote_id: mutation.payload.remote_id,
        dream: buildRow({ id: mutation.payload.remote_id, client_request_id: `dream-${mutation.payload.remote_id}`, revision_id: 'new-revision' }),
      })), error: null,
    }));
    const { syncDreamMutationsInSupabase } = require('../supabaseDreamService');
    const mutations = [42, 43].map((remoteId) => ({
      version: 1, id: `mutation-${remoteId}`, userScope: 'user:user-1', entityType: 'dream',
      entityKey: 'local:100', operation: 'update', clientRequestId: `operation-${remoteId}`,
      baseRevision: `revision-${remoteId}`, status: 'pending', retryCount: 0, clientUpdatedAt: remoteId, createdAt: remoteId,
      payload: { dream: buildDream({ id: 100, remoteId, clientRequestId: `dream-${remoteId}`, revisionId: `revision-${remoteId}` }) },
    }));
    await syncDreamMutationsInSupabase(mutations, 'user-1');
    const sent = mocks.rpc!.mock.calls.flatMap((call: any[]) => call[1].mutations);
    expect(sent.map((mutation: any) => mutation.payload.remote_id)).toEqual([42, 43]);
    expect(sent.map((mutation: any) => mutation.base_revision)).toEqual(['revision-42', 'revision-43']);
  });

  it('syncDreamMutationsInSupabase splits dependent create and update mutations', async () => {
    mocks.rpc = jest
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            mutation_id: 'mut-create',
            client_request_id: 'mutation-create',
            operation: 'create',
            status: 'ack',
            remote_id: 42,
            dream: buildRow(),
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            mutation_id: 'mut-update',
            client_request_id: 'mutation-update',
            operation: 'update',
            status: 'ack',
            remote_id: 42,
            dream: buildRow({ title: 'updated title' }),
          },
        ],
        error: null,
      });

    const { syncDreamMutationsInSupabase } = require('../supabaseDreamService');

    const createMutation = {
      version: 1,
      id: 'mut-create',
      userScope: 'user:user-1',
      entityType: 'dream',
      entityKey: 'client:dream-req-1',
      operation: 'create',
      clientRequestId: 'mutation-create',
      clientUpdatedAt: 1,
      payload: {
        dream: buildDream(),
      },
      status: 'pending',
      retryCount: 0,
      createdAt: 1,
    };

    const updateMutation = {
      version: 1,
      id: 'mut-update',
      userScope: 'user:user-1',
      entityType: 'dream',
      entityKey: 'client:dream-req-1',
      operation: 'update',
      clientRequestId: 'mutation-update',
      clientUpdatedAt: 2,
      payload: {
        dream: buildDream({ title: 'updated title' }),
      },
      status: 'pending',
      retryCount: 0,
      createdAt: 2,
    };

    const results = await syncDreamMutationsInSupabase(
      [createMutation, updateMutation],
      'user-1',
    );

    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.rpc?.mock.calls[0]?.[1]?.mutations).toHaveLength(1);
    expect(mocks.rpc?.mock.calls[1]?.[1]?.mutations).toHaveLength(1);
    expect(mocks.rpc?.mock.calls[1]?.[1]?.mutations[0]?.payload?.remote_id).toBe(42);
    expect(results).toEqual([
      expect.objectContaining({ mutationId: 'mut-create', status: 'ack', remoteId: 42 }),
      expect.objectContaining({ mutationId: 'mut-update', status: 'ack', remoteId: 42 }),
    ]);
  });

  it('rebases sequential offline updates for the same dream onto each acknowledged revision', async () => {
    mocks.rpc = jest
      .fn()
      .mockResolvedValueOnce({
        data: [
          {
            mutation_id: 'mut-title',
            client_request_id: 'mutation-title',
            operation: 'update',
            status: 'ack',
            remote_id: 42,
            dream: buildRow({ title: 'updated title', revision_id: 'revision-2' }),
          },
        ],
        error: null,
      })
      .mockResolvedValueOnce({
        data: [
          {
            mutation_id: 'mut-favorite',
            client_request_id: 'mutation-favorite',
            operation: 'update',
            status: 'ack',
            remote_id: 42,
            dream: buildRow({
              title: 'updated title',
              is_favorite: true,
              revision_id: 'revision-3',
            }),
          },
        ],
        error: null,
      });

    const { syncDreamMutationsInSupabase } = require('../supabaseDreamService');
    const baseMutation = {
      version: 1,
      userScope: 'user:user-1',
      entityType: 'dream',
      entityKey: 'remote:42',
      operation: 'update',
      baseRevision: 'revision-1',
      status: 'pending',
      retryCount: 0,
    };
    const titleMutation = {
      ...baseMutation,
      id: 'mut-title',
      clientRequestId: 'mutation-title',
      clientUpdatedAt: 1,
      createdAt: 1,
      payload: {
        dream: buildDream({
          remoteId: 42,
          revisionId: 'revision-1',
          title: 'updated title',
        }),
      },
    };
    const favoriteMutation = {
      ...baseMutation,
      id: 'mut-favorite',
      clientRequestId: 'mutation-favorite',
      clientUpdatedAt: 2,
      createdAt: 2,
      payload: {
        dream: buildDream({
          remoteId: 42,
          revisionId: 'revision-1',
          title: 'updated title',
          isFavorite: true,
        }),
      },
    };

    await syncDreamMutationsInSupabase([titleMutation, favoriteMutation], 'user-1');

    expect(mocks.rpc).toHaveBeenCalledTimes(2);
    expect(mocks.rpc?.mock.calls[0]?.[1]?.mutations[0]?.base_revision).toBe('revision-1');
    expect(mocks.rpc?.mock.calls[1]?.[1]?.mutations[0]).toEqual(
      expect.objectContaining({
        base_revision: 'revision-2',
        payload: expect.objectContaining({
          remote_id: 42,
          revision_id: 'revision-2',
          title: 'updated title',
          is_favorite: true,
        }),
      })
    );
  });

  it('syncDreamMutationsInSupabase falls back to direct writes when the RPC is missing', async () => {
    mocks.rpc = jest.fn().mockResolvedValue({
      data: null,
      error: {
        code: 'PGRST202',
        message: 'Could not find the function public.sync_dream_mutations(mutations) in the schema cache',
      },
    });

    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow(),
      error: null,
    });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { syncDreamMutationsInSupabase } = require('../supabaseDreamService');

    const [result] = await syncDreamMutationsInSupabase(
      [
        {
          version: 1,
          id: 'mut-create',
          userScope: 'user:user-1',
          entityType: 'dream',
          entityKey: 'client:dream-req-1',
          operation: 'create',
          clientRequestId: 'mutation-create',
          clientUpdatedAt: 1,
          payload: {
            dream: buildDream(),
          },
          status: 'pending',
          retryCount: 0,
          createdAt: 1,
        },
      ],
      'user-1',
    );

    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledTimes(1);
    expect(result).toEqual(expect.objectContaining({ status: 'ack', remoteId: 42 }));
  });

  it('syncDreamMutationsInSupabase falls back to direct writes when the RPC schema is missing client_updated_at', async () => {
    mocks.rpc = jest.fn().mockResolvedValue({
      data: null,
      error: {
        code: '42703',
        message: 'column "client_updated_at" of relation "dreams" does not exist',
      },
    });

    const singleMock = jest.fn().mockResolvedValueOnce({
      data: buildRow({ client_updated_at: null }),
      error: null,
    });

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { syncDreamMutationsInSupabase } = require('../supabaseDreamService');

    const [result] = await syncDreamMutationsInSupabase(
      [
        {
          version: 1,
          id: 'mut-create',
          userScope: 'user:user-1',
          entityType: 'dream',
          entityKey: 'client:dream-req-1',
          operation: 'create',
          clientRequestId: 'mutation-create',
          clientUpdatedAt: 1,
          payload: {
            dream: buildDream({ clientUpdatedAt: 1 }),
          },
          status: 'pending',
          retryCount: 0,
          createdAt: 1,
        },
      ],
      'user-1',
    );

    expect(mocks.rpc).toHaveBeenCalledTimes(1);
    expect(upsertMock).toHaveBeenCalledTimes(1);
    const directRow = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(directRow).not.toHaveProperty('client_updated_at');
    expect(result).toEqual(expect.objectContaining({ status: 'ack', remoteId: 42 }));
  });

  it('constrains a scoped journal fetch to its captured user', async () => {
    const order = jest.fn().mockResolvedValue({ data: [], error: null });
    const query = pageQuery(order);
    const eq = query.eq;
    mocks.from.mockReturnValue({ select: jest.fn().mockReturnValue({ eq }) });
    const { fetchDreamsFromSupabase } = require('../supabaseDreamService');
    mocks.authGetSession.mockResolvedValue({ data: { session: { user: { id: 'account-a' } } } });
    await expect(fetchDreamsFromSupabase('account-a')).resolves.toEqual([]);
    expect(eq).toHaveBeenCalledWith('user_id', 'account-a');
  });

  it('fetchDreamsFromSupabase maps rows correctly', async () => {
    const orderMock = jest.fn().mockResolvedValue({
      data: [
        {
          id: 9,
          created_at: '2020-01-01T00:00:00.000Z',
          transcript: 't',
          title: 'x',
          interpretation: '',
          shareable_quote: '',
          image_url: null,
          chat_history: null,
          theme: null,
          dream_type: 'Symbolic Dream',
          is_favorite: null,
          image_generation_failed: true,
          is_analyzed: true,
          analyzed_at: null,
          analysis_status: 'done',
          analysis_request_id: null,
          exploration_started_at: null,
          client_request_id: 'req-1',
          has_person: null,
          has_animal: true,
          memory: {
            origin: 'remembered',
            anchorDream: true,
            rememberedKind: 'recurring',
          },
        },
      ],
      error: null,
    });

    mocks.from.mockReturnValue({
      select: jest.fn(() => pageQuery(orderMock)),
    });

    const { fetchDreamsFromSupabase } = require('../supabaseDreamService');
    const dreams = await fetchDreamsFromSupabase();

    expect(dreams).toHaveLength(1);
    expect(dreams[0]?.imageGenerationFailed).toBe(true);
    expect(dreams[0]?.hasPerson).toBeUndefined();
    expect(dreams[0]?.hasAnimal).toBe(true);
    expect(dreams[0]?.memory).toEqual({
      version: 1,
      origin: 'remembered',
      anchorDream: true,
      recurring: true,
      rememberedKind: 'recurring',
    });
  });

  it('fetchDreamsFromSupabase returns text and stable media references without signing', async () => {
    const orderMock = jest.fn().mockResolvedValue({
      data: [
        buildRow({
          id: 12,
          image_url: 'supabase-storage://dream-images/user-1/private.webp',
        }),
        buildRow({
          id: 11,
          image_url: 'https://example.com/storage/v1/object/public/dream-images/user-1/legacy.webp',
        }),
      ],
      error: null,
    });

    mocks.from.mockReturnValue({
      select: jest.fn(() => pageQuery(orderMock)),
    });

    const { fetchDreamsFromSupabase } = require('../supabaseDreamService');
    const dreams = await fetchDreamsFromSupabase();

    expect(dreams[0]?.imageUrl).toBe('supabase-storage://dream-images/user-1/private.webp');
    expect(dreams[1]?.imageUrl).toBe('https://example.com/storage/v1/object/public/dream-images/user-1/legacy.webp');
    expect(mocks.storageCreateSignedUrl).not.toHaveBeenCalled();
  });

  it('fetchDreamsFromSupabase throws when supabase returns error', async () => {
    const orderMock = jest.fn().mockResolvedValue({
      data: null,
      error: { code: 'PGRST001', message: 'query failed' },
    });

    mocks.from.mockReturnValue({
      select: jest.fn(() => pageQuery(orderMock)),
    });

    const { fetchDreamsFromSupabase } = require('../supabaseDreamService');

    await expect(fetchDreamsFromSupabase()).rejects.toThrow('query failed');
  });

  it('fetchDreamFromSupabase reads the requested row without awaiting media', async () => {
    const singleMock = jest.fn().mockResolvedValue({
      data: buildRow({
        id: 42,
        image_url: 'supabase-storage://dream-images/user-1/target.webp',
      }),
      error: null,
    });
    const detailQuery: any = { single: singleMock };
    const eqMock = jest.fn(() => detailQuery);
    detailQuery.eq = eqMock;
    const selectMock = jest.fn(() => ({ eq: eqMock }));
    mocks.from.mockReturnValue({ select: selectMock });

    const { fetchDreamFromSupabase } = require('../supabaseDreamService');
    const dream = await fetchDreamFromSupabase(42);

    expect(eqMock).toHaveBeenCalledWith('id', 42);
    expect(dream.remoteId).toBe(42);
    expect(dream.imageUrl).toBe('supabase-storage://dream-images/user-1/target.webp');
  });

  it('fetchDreamFromSupabase rejects invalid ids before querying', async () => {
    const { fetchDreamFromSupabase } = require('../supabaseDreamService');

    await expect(fetchDreamFromSupabase(0)).rejects.toThrow('Invalid remote dream id');
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it('createDreamInSupabase uploads inline images and thumbnails', async () => {
    mocks.storageUpload.mockImplementation(async (path: string) => ({
      data: { path },
      error: null,
    }));

    const singleMock = jest.fn(async () => ({
      data: {
        id: 11,
        created_at: '2020-01-01T00:00:00.000Z',
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareable_quote: '',
        image_url: 'supabase-storage://dream-images/user-1/dream.webp',
        chat_history: [],
        theme: null,
        dream_type: 'Symbolic Dream',
        is_favorite: false,
        image_generation_failed: false,
        is_analyzed: true,
        analyzed_at: null,
        analysis_status: 'done',
        analysis_request_id: null,
        exploration_started_at: null,
        client_request_id: 'req-inline',
        has_person: null,
        has_animal: null,
      },
      error: null,
    }));

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      {
        id: 1,
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: 'data:image/png;base64,dGVzdA==',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      } as any,
      'user-1',
    );

    expect(mocks.storageUpload).toHaveBeenCalled();
    expect(
      mocks.storageUpload.mock.calls.some((call: unknown[]) => String(call[0]).includes('-thumb'))
    ).toBe(true);

    const firstRow = (((upsertMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    expect(String(firstRow.image_url)).toContain('supabase-storage://dream-images/user-1/dream-');
    expect(String(firstRow.image_url)).not.toContain('/storage/v1/object/public/');

    expect(mocks.storageGetPublicUrl).not.toHaveBeenCalled();
    expect(mocks.storageCreateSignedUrl).not.toHaveBeenCalled();
    expect(dream.imageUrl).toBe('supabase-storage://dream-images/user-1/dream.webp');
    expect(dream.thumbnailUrl).toBe('supabase-storage://dream-images/user-1/dream.webp');
  });

  it('updateDreamInSupabase throws NOT_FOUND when no rows are returned', async () => {
    const singleMock = jest.fn().mockResolvedValueOnce({
      data: null,
      error: { code: 'PGRST116', message: 'no rows' },
    });

    const updateMock = jest.fn(() => ({
      eq: jest.fn(() => ({
        select: jest.fn(() => ({
          single: singleMock,
        })),
      })),
    }));

    mocks.from.mockReturnValue({
      update: updateMock,
    });

    const { updateDreamInSupabase } = require('../supabaseDreamService');

    await expect(
      updateDreamInSupabase({
        id: 1,
        remoteId: 123,
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: '',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
      } as any),
    ).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('updateDreamInSupabase retries without client_updated_at on schema cache errors', async () => {
    const singleMock = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST204',
          message: "Could not find the 'client_updated_at' column of 'dreams' in the schema cache",
        },
      })
      .mockResolvedValueOnce({
        data: buildRow({
          id: 123,
          title: 'Analyzed dream',
          client_updated_at: null,
          is_analyzed: true,
          analysis_status: 'done',
        }),
        error: null,
      });

    const updateMock = jest.fn((_row: any) => ({
      eq: jest.fn(() => ({
        select: jest.fn(() => ({
          single: singleMock,
        })),
      })),
    }));

    mocks.from.mockReturnValue({
      update: updateMock,
    });

    const { updateDreamInSupabase } = require('../supabaseDreamService');

    const dream = await updateDreamInSupabase({
      ...buildDream({
        remoteId: 123,
        title: 'Analyzed dream',
        clientUpdatedAt: 1_700_000_000_000,
        isAnalyzed: true,
        analysisStatus: 'done',
      }),
    } as any);

    expect(updateMock).toHaveBeenCalledTimes(2);

    const firstRow = (((updateMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    const secondRow = (((updateMock as any).mock.calls[1]?.[0] ?? {}) as unknown) as Record<string, unknown>;

    expect(firstRow).toHaveProperty('client_updated_at');
    expect(secondRow).not.toHaveProperty('client_updated_at');
    expect(dream.remoteId).toBe(123);
    expect(dream.isAnalyzed).toBe(true);
  });

  it('updateDreamInSupabase preserves remembered memory when retrying without the memory column', async () => {
    const memory = {
      version: 1,
      origin: 'remembered',
      anchorDream: true,
      dejaVu: true,
      rememberedKind: 'nightmare',
      approximatePeriod: 'years_ago',
      strongestFragment: 'fear',
      createdFrom: 'profile',
    };
    const singleMock = jest.fn()
      .mockResolvedValueOnce({
        data: null,
        error: {
          code: 'PGRST204',
          message: "Could not find the 'memory' column of 'dreams' in the schema cache",
        },
      })
      .mockResolvedValueOnce({
        data: buildRow({
          id: 123,
          title: 'Updated remembered dream',
          memory: undefined,
        }),
        error: null,
      });

    const updateMock = jest.fn((_row: any) => ({
      eq: jest.fn(() => ({
        select: jest.fn(() => ({
          single: singleMock,
        })),
      })),
    }));

    mocks.from.mockReturnValue({
      update: updateMock,
    });

    const { updateDreamInSupabase } = require('../supabaseDreamService');

    const dream = await updateDreamInSupabase({
      ...buildDream({
        remoteId: 123,
        title: 'Updated remembered dream',
        memory,
      }),
    } as any);

    const firstRow = (((updateMock as any).mock.calls[0]?.[0] ?? {}) as unknown) as Record<string, unknown>;
    const secondRow = (((updateMock as any).mock.calls[1]?.[0] ?? {}) as unknown) as Record<string, unknown>;

    expect(firstRow.memory).toEqual(memory);
    expect(secondRow).not.toHaveProperty('memory');
    expect(dream.memory).toEqual(memory);
  });

  it('deleteDreamFromSupabase throws on error', async () => {
    const deleteMock = jest.fn(() => ({
      eq: jest.fn(() => ({
        error: { message: 'delete failed' },
      })),
    }));

    mocks.from.mockReturnValue({
      delete: deleteMock,
    });

    const { deleteDreamFromSupabase } = require('../supabaseDreamService');

    await expect(deleteDreamFromSupabase(99)).rejects.toThrow('delete failed');
  });

  it('does not remove old thumbnail outside the current user namespace', async () => {
    mocks.storageUpload.mockImplementation(async (path: string) => ({
      data: { path },
      error: null,
    }));

    const singleMock = jest.fn(async () => ({
      data: {
        id: 12,
        created_at: '2020-01-01T00:00:00.000Z',
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareable_quote: '',
        image_url: 'https://cdn.example.com/user-1/new.webp',
        chat_history: [],
        theme: null,
        dream_type: 'Symbolic Dream',
        is_favorite: false,
        image_generation_failed: false,
        is_analyzed: true,
        analyzed_at: null,
        analysis_status: 'done',
        analysis_request_id: null,
        exploration_started_at: null,
        client_request_id: 'req-2',
        has_person: null,
        has_animal: null,
      },
      error: null,
    }));

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    await createDreamInSupabase(
      {
        id: 2,
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: 'data:image/png;base64,dGVzdA==',
        thumbnailUrl:
          'https://example.com/storage/v1/object/public/dream-images/other/old.webp',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      } as any,
      'user-1',
    );

    expect(mocks.storageRemove).not.toHaveBeenCalled();
  });

  it('marks generation failure when upload fails', async () => {
    mocks.storageUpload.mockResolvedValueOnce({
      data: null,
      error: { message: 'upload failed' },
    });

    const singleMock = jest.fn(async () => ({
      data: {
        id: 13,
        created_at: '2020-01-01T00:00:00.000Z',
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareable_quote: '',
        image_url: null,
        chat_history: [],
        theme: null,
        dream_type: 'Symbolic Dream',
        is_favorite: false,
        image_generation_failed: true,
        is_analyzed: true,
        analyzed_at: null,
        analysis_status: 'done',
        analysis_request_id: null,
        exploration_started_at: null,
        client_request_id: 'req-3',
        has_person: null,
        has_animal: null,
      },
      error: null,
    }));

    const upsertMock = jest.fn((_row: any) => ({
      select: jest.fn(() => ({
        single: singleMock,
      })),
    }));

    mocks.from.mockReturnValue({
      upsert: upsertMock,
    });

    const { createDreamInSupabase } = require('../supabaseDreamService');

    const dream = await createDreamInSupabase(
      {
        id: 3,
        transcript: 't',
        title: 'x',
        interpretation: '',
        shareableQuote: '',
        imageUrl: 'data:image/png;base64,dGVzdA==',
        dreamType: 'Symbolic Dream',
        chatHistory: [],
        isFavorite: false,
      } as any,
      'user-1',
    );

    expect(dream.imageGenerationFailed).toBe(true);
  });
});
