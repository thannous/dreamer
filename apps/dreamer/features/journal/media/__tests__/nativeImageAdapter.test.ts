import { prepareImage } from '../nativeImageAdapter';

const mockBytes = jest.fn();
const mockDelete = jest.fn();
const mockSave = jest.fn();
const mockReleaseImage = jest.fn();
const mockReleaseContext = jest.fn();
const mockResize = jest.fn();
const mockManipulate = jest.fn(() => ({
  resize: mockResize, release: mockReleaseContext,
  renderAsync: async () => ({ saveAsync: mockSave, release: mockReleaseImage }),
}));

jest.mock('expo-image-manipulator', () => ({
  SaveFormat: { WEBP: 'webp' }, ImageManipulator: { manipulate: (...args: []) => mockManipulate(...args) },
}));
jest.mock('expo-file-system', () => ({
  File: class {
    readonly uri: string;
    constructor(path: string) { this.uri = path; }
    type = 'image/png';
    bytes() { return mockBytes(this.uri); }
    delete() { mockDelete(this.uri); }
  },
}));

describe('native journal picture preparation', () => {
  const original = 'file:///journal/original.png';
  const converted = 'file:///cache/converted.webp';
  const bytes = Uint8Array.of(0, 255, 128);

  beforeEach(() => {
    jest.clearAllMocks();
    mockSave.mockResolvedValue({ uri: converted });
    mockBytes.mockResolvedValue(bytes);
  });

  it('decodes to thumbnail size, uploads the encoded bytes and releases only the converted file', async () => {
    const image = await prepareImage(original, { squareSize: 320, compress: 0.7 });
    expect(image).toEqual({ bytes, contentType: 'image/webp' });
    expect(mockManipulate).toHaveBeenCalledWith(original, { maxWidth: 320, maxHeight: 320 });
    expect(mockResize).toHaveBeenCalledWith({ width: 320, height: 320 });
    expect(mockSave).toHaveBeenCalledWith({ compress: 0.7, format: 'webp' });
    expect(mockBytes.mock.calls).toEqual([[converted]]);
    expect(mockDelete.mock.calls).toEqual([[converted]]);
    expect(mockReleaseContext).toHaveBeenCalledTimes(1);
    expect(mockReleaseImage).toHaveBeenCalledTimes(1);
  });

  it('rejects empty converted and original files without removing the source', async () => {
    mockBytes.mockResolvedValue(new Uint8Array());
    await expect(prepareImage(original, { maxDimension: 1600 })).rejects.toThrow('Empty journal image');
    expect(mockDelete.mock.calls).toEqual([[converted]]);
  });

  it('recovers original bytes and MIME when reading the converted file fails', async () => {
    mockBytes.mockRejectedValueOnce(new Error('cache evicted'));
    expect(await prepareImage(original, { maxDimension: 1600 })).toEqual({ bytes, contentType: 'image/png' });
    expect(mockBytes.mock.calls).toEqual([[converted], [original]]);
    expect(mockDelete.mock.calls).toEqual([[converted]]);
  });
});
