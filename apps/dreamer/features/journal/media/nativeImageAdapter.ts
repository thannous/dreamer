import type { WebpOptions } from './mediaUpload';
import * as FileSystem from 'expo-file-system';
import type { ImageManipulatorContext, ImageRef } from 'expo-image-manipulator';
import { Platform } from 'react-native';

type ImageManipulatorModule = typeof import('expo-image-manipulator');

let imageManipulatorModule: ImageManipulatorModule | null = null;

const shouldUseJestRequire = (): boolean =>
  typeof process !== 'undefined' && typeof process.env?.JEST_WORKER_ID === 'string';

const getImageManipulator = async (): Promise<ImageManipulatorModule | null> => {
  if (imageManipulatorModule !== null) {
    return imageManipulatorModule;
  }
  try {
    const mod = shouldUseJestRequire()
      // Jest must resolve its synchronous mock; native runtime keeps the lazy import.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      ? (require('expo-image-manipulator') as ImageManipulatorModule)
      : await import('expo-image-manipulator');
    imageManipulatorModule = mod;
    return mod;
  } catch (err) {
    if (__DEV__) {
      console.warn('expo-image-manipulator unavailable; skipping client-side image optimization', err);
    }
    imageManipulatorModule = null;
    return null;
  }
};

const decodeBase64ToUint8Array = (base64: string): Uint8Array => {
  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const sanitized = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = sanitized.endsWith('==') ? 2 : sanitized.endsWith('=') ? 1 : 0;
  const length = Math.floor((sanitized.length * 3) / 4) - padding;
  const bytes = new Uint8Array(length);

  let byteIndex = 0;
  for (let i = 0; i < sanitized.length; i += 4) {
    const enc1 = Math.max(0, chars.indexOf(sanitized[i]));
    const enc2 = Math.max(0, chars.indexOf(sanitized[i + 1]));
    const enc3 = sanitized[i + 2] === '=' ? 0 : Math.max(0, chars.indexOf(sanitized[i + 2]));
    const enc4 = sanitized[i + 3] === '=' ? 0 : Math.max(0, chars.indexOf(sanitized[i + 3]));

    const chunk = (enc1 << 18) | (enc2 << 12) | ((enc3 & 63) << 6) | (enc4 & 63);

    if (byteIndex < length) bytes[byteIndex++] = (chunk >> 16) & 0xff;
    if (byteIndex < length) bytes[byteIndex++] = (chunk >> 8) & 0xff;
    if (byteIndex < length) bytes[byteIndex++] = chunk & 0xff;
  }

  return bytes;
};

function nonempty(bytes: Uint8Array) {
  if (bytes.byteLength === 0) throw new Error('Empty journal image');
  return bytes;
}

async function originalImage(uri: string) {
  if (uri.startsWith('data:')) {
    const match = /^data:(image\/[^;]+);base64,(.+)$/i.exec(uri);
    if (!match) throw new Error('Invalid inline image');
    return { bytes: nonempty(decodeBase64ToUint8Array(match[2])), contentType: match[1] };
  }
  const file = new FileSystem.File(uri);
  const extension = uri.split('.').at(-1)?.toLowerCase();
  const contentType = file.type || (extension === 'png' ? 'image/png' : extension === 'webp' ? 'image/webp' : extension === 'gif' ? 'image/gif' : 'image/jpeg');
  return { bytes: nonempty(await file.bytes()), contentType };
}

export async function prepareImage(uri: string, { compress = 0.65, maxDimension, squareSize }: WebpOptions) {
  const manipulator = await getImageManipulator();
  if (!manipulator) return originalImage(uri);
  let context: ImageManipulatorContext | undefined;
  let image: ImageRef | undefined;
  let outputUri: string | undefined;
  try {
    const bound = squareSize ?? maxDimension;
    // Decode camera images at the upload resolution, before allocating a full-size bitmap.
    context = manipulator.ImageManipulator.manipulate(uri, { maxWidth: bound, maxHeight: bound });
    if (squareSize) context.resize({ width: squareSize, height: squareSize });
    image = await context.renderAsync();
    const result = await image.saveAsync({ compress, format: manipulator.SaveFormat.WEBP });
    outputUri = result.uri;
    const bytes = Platform.OS === 'web'
      ? new Uint8Array(await (await fetch(outputUri)).arrayBuffer())
      : await new FileSystem.File(outputUri).bytes();
    return { bytes: nonempty(bytes), contentType: 'image/webp' };
  } catch {
    return originalImage(uri);
  } finally {
    image?.release();
    context?.release();
    if (outputUri && outputUri !== uri) {
      if (Platform.OS === 'web') URL.revokeObjectURL(outputUri);
      else {
        try { new FileSystem.File(outputUri).delete(); } catch { /* The cache may already be evicted. */ }
      }
    }
  }
}
