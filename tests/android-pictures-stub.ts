import { jest } from '@jest/globals';

const images = jest.requireActual('@/apps/dreamer/core/dream/images') as typeof import('@/apps/dreamer/core/dream/images');

/** How Android draws pictures: Jest compiles `process.env.EXPO_OS` as iOS, whatever a test sets. */
module.exports = {
  ...images,
  getPictureCachePolicy: (uri?: string | null) => images.getPictureCachePolicy(uri, 'android'),
  getImageConfig: (viewType: 'thumbnail' | 'full', uri?: string | null) => images.getImageConfig(viewType, uri, 'android'),
};
