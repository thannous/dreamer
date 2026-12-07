import { describe, expect, it } from '@jest/globals';

import {
  getDreamImageVersion,
  getDreamOriginalImageSource,
  getDreamThumbnailUri,
  getImageConfig,
  getThumbnailUrl,
  withCacheBuster,
} from '../images';

describe('imageUtils', () => {

  describe('getDreamOriginalImageSource', () => {
    it('keeps the signed token and scoped key for private media, and waits for resolution', () => {
      const dream = { imageUrl: 'dream-images/account/portrait.jpg', imageUpdatedAt: 12 };
      const uri = 'https://storage.example/portrait.jpg?token=short-lived';
      expect(getDreamOriginalImageSource(dream, { imageUrl: '' })).toBeNull();
      expect(getDreamOriginalImageSource(dream, { imageUrl: uri, imageCacheKey: 'scoped-original' }))
        .toEqual({ uri: `${uri}&v=12`, cacheKey: 'scoped-original' });
      expect(getDreamOriginalImageSource({ imageUrl: dream.imageUrl, id: 33 }, { imageUrl: uri }))
        .toEqual({ uri: `${uri}&v=33`, cacheKey: undefined });
    });

    it('shares a direct original while giving later versions a distinct cache entry', () => {
      const imageUrl = 'https://example.com/image.jpg';
      expect(getDreamOriginalImageSource({ imageUrl, imageUpdatedAt: 123 }, { imageUrl }))
        .toEqual({ uri: `${imageUrl}?v=123`, cacheKey: `${imageUrl}|123` });
      expect(getDreamOriginalImageSource({ imageUrl, imageUpdatedAt: 124 }, { imageUrl }))
        .toEqual({ uri: `${imageUrl}?v=124`, cacheKey: `${imageUrl}|124` });
    });
  });

  describe('getThumbnailUrl', () => {
    it('given empty url when getting thumbnail then returns empty url', () => {
      expect(getThumbnailUrl('')).toBe('');
    });

    it('given Imgur url when getting thumbnail then adds s suffix', () => {
      const url = 'https://i.imgur.com/abc123.jpg';
      const result = getThumbnailUrl(url);
      expect(result).toBe('https://i.imgur.com/abc123s.jpg');
    });

    it('given Imgur PNG when getting thumbnail then preserves extension', () => {
      const url = 'https://i.imgur.com/abc123.png';
      const result = getThumbnailUrl(url);
      expect(result).toBe('https://i.imgur.com/abc123s.png');
    });

    it('given Cloudinary url when getting thumbnail then adds transformation', () => {
      const url = 'https://res.cloudinary.com/demo/upload/sample.jpg';
      const result = getThumbnailUrl(url);
      expect(result).toContain('/upload/w_160,h_160,c_fill/');
    });

    it('given Cloudinary with custom size when getting thumbnail then uses custom size', () => {
      const url = 'https://res.cloudinary.com/demo/upload/sample.jpg';
      const result = getThumbnailUrl(url, 200);
      expect(result).toContain('/upload/w_200,h_200,c_fill/');
    });

    it('given Google Cloud Storage url when getting thumbnail then adds size param', () => {
      const url = 'https://storage.googleapis.com/bucket/image.jpg';
      const result = getThumbnailUrl(url);
      expect(result).toContain('size=160x160');
    });

    it('given Firebase Storage url when getting thumbnail then adds size param', () => {
      const url = 'https://firebasestorage.app/bucket/image.jpg';
      const result = getThumbnailUrl(url);
      expect(result).toContain('size=160x160');
    });

    it('given unsupported url when getting thumbnail then returns original', () => {
      const url = 'https://example.com/image.jpg';
      const result = getThumbnailUrl(url);
      expect(result).toBe(url);
    });

    it('given data url when getting thumbnail then returns original', () => {
      const dataUrl = 'data:image/png;base64,ABC123';
      const result = getThumbnailUrl(dataUrl);
      expect(result).toBe(dataUrl);
    });

    it('given malformed url when getting thumbnail then returns original', () => {
      const malformed = 'not-a-valid-url';
      const result = getThumbnailUrl(malformed);
      expect(result).toBe(malformed);
    });
  });

  describe('getImageConfig', () => {
    it.each(['thumbnail', 'full'] as const)('keeps the %s view cached on disk and shows a cached image without a fade', (view: 'thumbnail' | 'full') => {
      const config = getImageConfig(view);

      expect(config.cachePolicy).toMatch(/disk/);
      expect(config.transition.skipOnCacheHit).toBe('all');
    });

    it('loads the full view before thumbnails', () => {
      const rank = { low: 0, normal: 1, high: 2 } as const;

      expect(rank[getImageConfig('full').priority]).toBeGreaterThan(rank[getImageConfig('thumbnail').priority]);
    });
  });

  describe('getDreamThumbnailUri', () => {
    it('returns thumbnailUrl when present', () => {
      expect(getDreamThumbnailUri({ thumbnailUrl: 'https://example.com/thumb.jpg', imageUrl: 'https://example.com/full.jpg' }))
        .toBe('https://example.com/thumb.jpg');
    });

    it('falls back to derived thumbnail when only imageUrl exists', () => {
      const url = 'https://i.imgur.com/abc123.jpg';
      expect(getDreamThumbnailUri({ imageUrl: url })).toBe('https://i.imgur.com/abc123s.jpg');
    });

    it('returns null when no urls are available', () => {
      expect(getDreamThumbnailUri({})).toBe(null);
    });

    it('adds cache buster when version is available', () => {
      const result = getDreamThumbnailUri({
        thumbnailUrl: 'https://example.com/thumb.jpg',
        imageUpdatedAt: 123,
      });
      expect(result).toBe('https://example.com/thumb.jpg?v=123');
    });
  });

  describe('getDreamImageVersion', () => {
    it('prefers imageUpdatedAt', () => {
      expect(getDreamImageVersion({ imageUpdatedAt: 10, analysisRequestId: 'abc', analyzedAt: 20, id: 30 }))
        .toBe(10);
    });
  });

  describe('withCacheBuster', () => {
    it('keeps data urls unchanged', () => {
      const dataUrl = 'data:image/png;base64,ABC123';
      expect(withCacheBuster(dataUrl, 42)).toBe(dataUrl);
    });

    it('adds v param to http urls', () => {
      expect(withCacheBuster('https://example.com/image.jpg', 42)).toBe('https://example.com/image.jpg?v=42');
    });
  });
});
