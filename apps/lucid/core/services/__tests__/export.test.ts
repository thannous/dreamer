import type { LucidTrainerState } from '@/apps/lucid/core/lib/model';
import { createInitialLucidTrainerState } from '@/apps/lucid/core/lib/domain';

const NOW = Date.UTC(2026, 7, 28, 9, 0, 0);

const mockWrite = jest.fn();
const mockCreate = jest.fn();
const mockIsAvailableAsync = jest.fn();
const mockShareAsync = jest.fn();
const mockExportJson = jest.fn();
const mockExportCsv = jest.fn();

jest.mock('expo-file-system', () => ({
  File: class {
    uri: string;
    constructor(_directory: unknown, name: string) {
      this.uri = `file:///cache/${name}`;
    }
    create = mockCreate;
    write = mockWrite;
  },
  Paths: { cache: 'file:///cache' },
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: (...args: unknown[]) => mockIsAvailableAsync(...args),
  shareAsync: (...args: unknown[]) => mockShareAsync(...args),
}));

jest.mock('@/apps/lucid/core/services/storage', () => {
  const actual = jest.requireActual('@/apps/lucid/core/services/storage');
  return {
    ...actual,
    exportLucidTrainerJson: (...args: unknown[]) => mockExportJson(...args),
    exportLucidTrainerCsv: (...args: unknown[]) => mockExportCsv(...args),
  };
});

const { shareLucidTrainerExport } = require('@/apps/lucid/core/services/export') as typeof import('@/apps/lucid/core/services/export');

function state(): LucidTrainerState {
  return createInitialLucidTrainerState({ now: NOW, timeZone: 'Europe/Paris', locale: 'fr' });
}

describe('shareLucidTrainerExport', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockCreate.mockImplementation(() => undefined);
    mockWrite.mockImplementation(() => undefined);
    mockIsAvailableAsync.mockResolvedValue(true);
    mockShareAsync.mockResolvedValue(undefined);
    mockExportJson.mockReturnValue('{"exportVersion":2}');
    mockExportCsv.mockReturnValue('record_type\r\n');
  });

  it('shares JSON serialized from trainer state only', async () => {
    const current = state();
    await expect(shareLucidTrainerExport(current, 'json')).resolves.toEqual({
      uri: expect.stringMatching(/noctalia-lucid-export-.*\.json$/),
      shared: true,
    });
    expect(mockExportJson).toHaveBeenCalledWith(current);
    expect(mockExportCsv).not.toHaveBeenCalled();
    expect(mockWrite).toHaveBeenCalledWith('{"exportVersion":2}');
    expect(mockShareAsync).toHaveBeenCalledTimes(1);
  });

  it('shares CSV serialized from trainer state only', async () => {
    const current = state();
    await expect(shareLucidTrainerExport(current, 'csv')).resolves.toMatchObject({ shared: true });
    expect(mockExportCsv).toHaveBeenCalledWith(current);
    expect(mockExportJson).not.toHaveBeenCalled();
    expect(mockWrite).toHaveBeenCalledWith('record_type\r\n');
    expect(mockShareAsync).toHaveBeenCalledTimes(1);
  });
  // Normal UI journeys cannot safely force a native file-write delay or disk error.
  it('waits for the asynchronous file write before opening the share sheet', async () => {
    let completeWrite!: () => void;
    mockWrite.mockReturnValueOnce(new Promise<void>((resolve) => { completeWrite = resolve; }));
    const exporting = shareLucidTrainerExport(state(), 'json');
    await Promise.resolve();
    expect(mockIsAvailableAsync).not.toHaveBeenCalled();
    expect(mockShareAsync).not.toHaveBeenCalled();
    completeWrite();
    await expect(exporting).resolves.toMatchObject({ shared: true });
    expect(mockShareAsync).toHaveBeenCalledTimes(1);
  });

  it('reports an asynchronous write failure without sharing an incomplete file', async () => {
    mockWrite.mockRejectedValueOnce(new Error('disk full'));
    await expect(shareLucidTrainerExport(state(), 'csv')).rejects.toThrow('disk full');
    expect(mockShareAsync).not.toHaveBeenCalled();
  });

});
