import { toByteArray } from 'base64-js';
import inflate from 'tiny-inflate';

import en from './locales/en';

// This module is loaded only when a compressed language is first requested.
const keys = Object.keys(en).sort();

export function unpackLocale(encoded: string, byteLength: number): Record<string, string> {
  const utf8 = inflate(toByteArray(encoded), new Uint8Array(byteLength));
  const values: string[] = JSON.parse(new TextDecoder().decode(utf8));
  if (values.length !== keys.length) throw new Error('Incomplete translation catalogue');
  const translations: Record<string, string> = {};
  for (let i = 0; i < keys.length; i++) translations[keys[i]] = values[i];
  return translations;
}
