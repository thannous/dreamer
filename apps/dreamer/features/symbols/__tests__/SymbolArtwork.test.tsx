/* @jest-environment jsdom */
// How large Android decodes a picture and whether it keeps it in memory show in no journey:
// they are decided by the source and the policy handed to expo-image.
import React from 'react';
import { Platform } from 'react-native';
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';

import published from '../../../../../data/app/symbol-atlas.json';
import { SymbolArtwork } from '../ui/SymbolArtwork';

type Props = { source: any; cachePolicy?: string; onError?: () => void };
let mockImage: Props;
jest.mock('expo-image', () => ({ Image: (props: Props) => { mockImage = props; return null; } }));
jest.mock('@/apps/dreamer/features/symbols/useSymbolAtlas', () => ({
  useSymbolAtlasEntry: (id: string) => {
    const atlas = jest.requireActual('../../../../../data/app/symbol-atlas.json') as typeof published;
    const entry = atlas.symbols[id as 'water'];
    return entry && { atlas, entry };
  },
}));

const platform = Platform.OS;
beforeEach(() => { Platform.OS = 'android'; });
afterEach(() => { cleanup(); Platform.OS = platform; });

const { files } = published.symbols.water.portrait;
const address = (file: string) => `https://noctalia.app${published.base}/water/${file}`;

it('gives a dictionary row its smallest painting alone, without a size, and keeps it in memory', () => {
  render(<SymbolArtwork symbolId="water" size="thumb" />);
  expect(mockImage.source).toEqual({ uri: address(files['480']) });
  expect(mockImage.cachePolicy).toBe('memory-disk');
  // The illustration a row falls back to is kept the same way.
  act(() => mockImage.onError!());
  expect(mockImage.source.uri).toContain('/img/seo/');
  expect(mockImage.source.width).toBeUndefined();
  expect(mockImage.cachePolicy).toBe('memory-disk');
});

it('lets a poster choose among every published width', () => {
  render(<SymbolArtwork symbolId="water" size="poster" />);
  expect(mockImage.source.map((source: { uri: string }) => source.uri)).toEqual(Object.values(files).map(address));
  expect(mockImage.source.every((source: { width: number; height: number }) => source.width > 0 && source.height > 0)).toBe(true);
  expect(mockImage.cachePolicy).toBe('disk');
});

it('leaves the rows of an iPhone on disk only', () => {
  Platform.OS = 'ios';
  render(<SymbolArtwork symbolId="water" size="thumb" />);
  expect(mockImage.cachePolicy).toBe('disk');
});
