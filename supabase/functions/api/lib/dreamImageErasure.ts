/**
 * Pictures of deleted dreams. Deleting a dream queues its Storage objects
 * (20261224101000_erase_deleted_dream_copies.sql); the hourly run removes them here.
 */

type AdminClient = {
  // deno-lint-ignore no-explicit-any
  rpc: (name: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: { code?: string } | null }>;
  storage: { from: (bucket: string) => { remove: (paths: string[]) => PromiseLike<{ error: unknown }> } };
};

const BATCH = 100;
/** Batches of one run: what remains waits an hour. */
const MAX_BATCHES = 10;

/** The small square the app stores beside a picture, whatever the picture's name. */
export const thumbnailTwin = (path: string): string | null => {
  const slash = path.lastIndexOf('/');
  const dot = path.lastIndexOf('.');
  const [base, extension] = dot > slash ? [path.slice(0, dot), path.slice(dot)] : [path, ''];
  return base.endsWith('-thumb') ? null : `${base}-thumb${extension}`;
};

/**
 * Removes the queued pictures that are due and returns how many left the queue.
 * A picture Storage could not remove stays queued and is tried again later, less
 * and less often. Removing an object already gone is no error for Storage.
 */
export async function eraseQueuedDreamImages(admin: AdminClient, bucket: string): Promise<{ erased: number; failed: number }> {
  let erased = 0;
  let failed = 0;
  for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
    const claimed = await admin.rpc('claim_dream_image_erasures', { p_limit: BATCH });
    if (claimed.error) throw new Error('Dream image queue unavailable');
    const paths = ((claimed.data ?? []) as unknown[]).filter((path): path is string => typeof path === 'string' && path.length > 0);
    if (!paths.length) break;
    const objects = paths.flatMap((path) => [path, thumbnailTwin(path)]).filter((path): path is string => path !== null);
    const removed = await admin.storage.from(bucket).remove([...new Set(objects)]);
    if (removed.error) {
      failed += paths.length;
      break;
    }
    const finished = await admin.rpc('finish_dream_image_erasures', { p_object_paths: paths });
    if (finished.error) throw new Error('Dream image queue unavailable');
    erased += paths.length;
    if (paths.length < BATCH) break;
  }
  return { erased, failed };
}
