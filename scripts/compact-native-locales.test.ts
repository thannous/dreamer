import { describe, expect, it } from '@jest/globals';
import { unpackLocale } from '../shared/i18n/unpackLocale';

const path = require('node:path');
const { transformFileSync } = require('@babel/core');

const directory = path.resolve(__dirname, '../shared/i18n/locales');
function compile(language: string, platform: string, isDev = false): string {
  return transformFileSync(path.join(directory, language + '.ts'), {
    envName: 'production',
    caller: { name: 'metro', platform, isDev },
  }).code;
}

describe('embedded translations', () => {
  it.each(['de', 'es', 'fr', 'it', 'pt'])('round trips every %s key and value', (language: string) => {
    const source = compile(language, 'ios');
    const args = source.match(/unpackLocale\)?\("([A-Za-z0-9+/=]+)",\s*(\d+)\)/);
    expect(args).not.toBeNull();
    expect(unpackLocale(args?.[1] ?? '', Number(args?.[2])))
      .toEqual(require('../shared/i18n/locales/' + language).default);
  });

  it('leaves the synchronous fallback, development and browser modules alone', () => {
    expect(compile('en', 'ios')).not.toContain('unpackLocale');
    expect(compile('fr', 'ios', true)).not.toContain('unpackLocale');
    expect(compile('fr', 'web')).not.toContain('unpackLocale');
    expect(compile('fr', 'android')).toContain('unpackLocale');
  });
});
