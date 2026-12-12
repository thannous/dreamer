import { fetchJSON } from '@/shared/network/http';
import { loadExtendedSymbolContent, peekExtendedSymbolContent } from '../extendedContent.web';

jest.mock('@/shared/network/http', () => ({ fetchJSON: jest.fn() }));
const fetchReading = jest.mocked(fetchJSON);
const originalVersion = process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION;

beforeEach(() => {
  process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION = '0123456789abcdef';
  fetchReading.mockReset();
});
afterEach(() => {
  if (originalVersion === undefined) delete process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION;
  else process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION = originalVersion;
});

it('requests one reading, shares in-flight work, and isolates symbols and languages', async () => {
  const reading = { fullInterpretation: 'Eau', variations: [] };
  fetchReading.mockResolvedValue(reading);
  const request = loadExtendedSymbolContent('fr', 'water');
  expect(loadExtendedSymbolContent('fr', 'water')).toBe(request);
  expect(await request).toEqual({ water: reading });
  expect(fetchReading).toHaveBeenCalledWith('/symbol-readings/0123456789abcdef/fr/water.json', expect.anything());
  expect(peekExtendedSymbolContent('fr', 'water')).toEqual({ water: reading });
  expect(peekExtendedSymbolContent('en', 'water')).toBeUndefined();
  expect(peekExtendedSymbolContent('fr', 'fire')).toBeUndefined();
  await loadExtendedSymbolContent('fr', 'water');
  expect(fetchReading).toHaveBeenCalledTimes(1);
});

it('rejects malformed or unavailable content and allows a retry', async () => {
  fetchReading.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ fullInterpretation: 'x' });
  await expect(loadExtendedSymbolContent('en', 'water')).rejects.toThrow('offline');
  await expect(loadExtendedSymbolContent('en', 'water')).rejects.toThrow();
  expect(peekExtendedSymbolContent('en', 'water')).toBeUndefined();
});

it('never builds a URL from an unknown route', async () => {
  await expect(loadExtendedSymbolContent('fr', '../water')).resolves.toEqual({});
  expect(fetchReading).not.toHaveBeenCalled();
});

it('keeps the bundled reading when running Expo without the web export step', async () => {
  delete process.env.EXPO_PUBLIC_SYMBOL_READINGS_VERSION;
  const result = await loadExtendedSymbolContent('pt', 'water');
  expect(result.water.fullInterpretation).toBeTruthy();
  expect(fetchReading).not.toHaveBeenCalled();
});
