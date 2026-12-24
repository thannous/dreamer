import { assertEquals, assertRejects } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { eraseQueuedDreamImages, thumbnailTwin } from './dreamImageErasure.ts';

function admin(batches: string[][], options: { removeError?: boolean; claimError?: boolean } = {}) {
  const removed: string[][] = [];
  const finished: string[][] = [];
  const client = {
    rpc: async (name: string, args: Record<string, unknown> = {}) => {
      if (name === 'claim_dream_image_erasures') {
        return options.claimError ? { data: null, error: { code: '42883' } } : { data: batches.shift() ?? [], error: null };
      }
      assertEquals(name, 'finish_dream_image_erasures');
      finished.push(args.p_object_paths as string[]);
      return { data: 1, error: null };
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          assertEquals(bucket, 'dream-images');
          removed.push(paths);
          return { error: options.removeError ? new Error('down') : null };
        },
      }),
    },
  };
  return { client, removed, finished };
}

Deno.test('names the thumbnail stored beside a picture', () => {
  assertEquals(thumbnailTwin('u/dream-1.webp'), 'u/dream-1-thumb.webp');
  assertEquals(thumbnailTwin('u/dream-1-thumb.webp'), null);
  assertEquals(thumbnailTwin('u.x/dream'), 'u.x/dream-thumb');
});

Deno.test('removes each picture with its thumbnail, then takes it off the queue', async () => {
  const { client, removed, finished } = admin([['u/a.png', 'u/b-thumb.webp']]);
  assertEquals(await eraseQueuedDreamImages(client, 'dream-images'), { erased: 2, failed: 0 });
  assertEquals(removed, [['u/a.png', 'u/a-thumb.png', 'u/b-thumb.webp']]);
  assertEquals(finished, [['u/a.png', 'u/b-thumb.webp']]);
});

Deno.test('goes on while full batches come, within the bound of one run', async () => {
  const full = () => Array.from({ length: 100 }, (_, index) => `u/${index}.png`);
  const { client, removed } = admin(Array.from({ length: 12 }, full));
  assertEquals(await eraseQueuedDreamImages(client, 'dream-images'), { erased: 1000, failed: 0 });
  assertEquals(removed.length, 10);
});

Deno.test('keeps the pictures queued when Storage refuses, and asks nothing when none is due', async () => {
  const refused = admin([['u/a.png']], { removeError: true });
  assertEquals(await eraseQueuedDreamImages(refused.client, 'dream-images'), { erased: 0, failed: 1 });
  assertEquals(refused.finished, []);
  const idle = admin([]);
  assertEquals(await eraseQueuedDreamImages(idle.client, 'dream-images'), { erased: 0, failed: 0 });
  assertEquals(idle.removed, []);
  await assertRejects(() => eraseQueuedDreamImages(admin([], { claimError: true }).client, 'dream-images'));
});
