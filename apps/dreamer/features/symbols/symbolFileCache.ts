import { Directory, File, Paths } from 'expo-file-system';

import { fetchJSON, HttpError } from '@/shared/network/http';

export function symbolCacheFile(name: string): File {
  return new File(new Directory(Paths.document, 'symbol-content'), name);
}

// An opaque, quoted HTTP entity tag. Never copy arbitrary file contents into a header.
const isTag = (tag: unknown): tag is string =>
  typeof tag === 'string' && /^(?:W\/)?"[\x21\x23-\x7e]{1,256}"$/.test(tag);

async function validator(name: string): Promise<string | undefined> {
  try {
    const metadata = symbolCacheFile(name + '.etag');
    if (!metadata.exists) return;
    const record = JSON.parse(await metadata.text());
    if (isTag(record?.tag) && record.digest === await symbolCacheFile(name).digest('SHA-256')) {
      return record.tag;
    }
  } catch {
    // Missing or damaged metadata only costs an unconditional refresh.
  }
}

/** Revalidate a known-good public reading or atlas without changing the offline JSON format. */
export async function refreshSymbolFile<T extends object>(
  name: string, url: string, cached: T | undefined, validate: (value: unknown) => value is T,
  publish: (value: T) => void,
): Promise<T> {
  const previous = cached && await validator(name);
  let tag: string | undefined;
  let data: unknown;
  try {
    data = await fetchJSON(url, {
      timeoutMs: 20_000,
      headers: previous ? { 'If-None-Match': previous } : undefined,
      onETag: value => { tag = value; },
    });
  } catch (error) {
    if (cached && previous && error instanceof HttpError && error.status === 304) return cached;
    throw error;
  }
  if (!validate(data)) throw new Error('Unexpected symbol content');

  // Some servers return 200 even with a matching validator, or omit it.
  const text = JSON.stringify(data);
  const unchanged = cached && JSON.stringify(cached) === text;
  if (!unchanged) publish(data);
  try {
    const file = symbolCacheFile(name);
    if (!unchanged || !file.exists) {
      new Directory(Paths.document, 'symbol-content').create({ idempotent: true, intermediates: true });
      await file.write(text);
    }
    // A prior app version can overwrite the JSON. Bind the validator to the
    // exact local file, and only save it after the content write succeeded.
    if (isTag(tag) && (!unchanged || tag !== previous)) {
      const digest = await file.digest('SHA-256');
      await symbolCacheFile(name + '.etag').write(JSON.stringify({ tag, digest }));
    }
  } catch {
    // A full disk only costs the copy for next launch.
  }
  return unchanged ? cached : data;
}
