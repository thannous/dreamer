import type { ApiContext } from '../types.ts';
import { errorResponse, jsonResponse } from '../lib/http.ts';
import type { createAdminClient } from './imageJobs.ts';
import { generateImageFromPrompt, resolveImageModel } from './geminiImages.ts';
import { optimizeImage } from './image.ts';

type Admin = ReturnType<typeof createAdminClient>;
type Bucket = ReturnType<Admin['storage']['from']>;

const scenes = {
  heights: 'an archipelago suspended above clouds', garden: 'a flowering garden', forest: 'a forest of towering pines',
  snow: 'a snow-covered clearing', ridge: 'steep alpine peaks', city: 'an old city of gilded roofs', ocean: 'a rolling sea',
};
const figures = {
  door: 'a single luminous arched door', house: 'a small red-roofed house', train: 'a steam train crossing a viaduct',
  stairs: 'a winding staircase', wings: 'a butterfly with engraved wings', stag: 'a stag with golden antlers',
  none: 'moonlight',
};
const inks = { jade: 'jade green', rose: 'rosewood', frost: 'glacial blue', amber: 'honey gold', indigo: 'indigo', copper: 'burnished copper' };
const angles = ['birds-eye view', 'low horizon', 'at twilight', 'from a high ridge', 'in the early mist', 'under a crescent moon', 'at dawn', 'at midnight'];

function choice(source: Record<string, string>, key: unknown) {
  return typeof key === 'string' && Object.hasOwn(source, key) ? source[key] : undefined;
}

// Only vocabulary owned by the service may reach the illustrator. No client prose or identifiers.
export function printPrompt(input: Record<string, unknown>) {
  const scene = choice(scenes, input.setting);
  const subject = choice(figures, input.figure);
  const ink = choice(inks, input.ink);
  const horizon = choice(inks, input.horizon);
  const view = typeof input.variation === 'number' && Number.isInteger(input.variation) && angles[input.variation];
  if (!scene || !subject || !ink || !horizon || !view) return null;
  return `An original nocturnal woodblock print of ${subject} in ${scene}, ${view}. ` +
    `Fine carved lines and stippled paper, ${ink} ink, a ${horizon} horizon, deep midnight shadows, delicate gold leaf. ` +
    'Square borderless illustration, centre the subject for a circular crop. No lettering, no typography, no frame, no people.';
}

export async function paintMonthlyPrint(prompt: string) {
  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) throw new Error('Image service unavailable');
  const result = await generateImageFromPrompt({ apiKey, prompt, model: resolveImageModel('plus'), aspectRatio: '1:1' });
  if (!result.imageBase64) throw new Error('Missing monthly illustration');
  const image = await optimizeImage({ base64: result.imageBase64, contentType: result.mimeType ?? 'image/png' },
    { maxWidth: 1024, maxHeight: 1024, quality: 87, aspectRatio: 1 });
  if (image.contentType !== 'image/jpeg') throw new Error('Could not encode the monthly illustration');
  return Uint8Array.from(atob(image.base64), c => c.charCodeAt(0));
}

const busy = () => errorResponse('Monthly print pending', 409);
const unavailable = () => errorResponse('Monthly print unavailable', 503);

async function yearGallery(bucket: Bucket, owner: string, year: number) {
  const { data, error } = await bucket.list(owner, { search: `monthly-print-${year}-`, limit: 100 });
  if (error || !data) return unavailable();
  const valid = new RegExp(`^monthly-print-${year}-(0[1-9]|1[012])[.]jpg$`);
  const files = data.filter(f => valid.test(f.name));
  const images: Record<number, string> = {};
  if (files.length) {
    const { data: signed, error: signError } = await bucket.createSignedUrls(files.map(f => owner + '/' + f.name), 3600);
    if (signError || !signed) return unavailable();
    for (const item of signed) {
      if (!item.path || !item.signedUrl || item.error) return unavailable();
      const file = item.path.slice(owner.length + 1);
      if (!valid.test(file) || !item.path.startsWith(owner + '/')) return unavailable();
      images[Number(file.slice(-6, -4))] = item.signedUrl;
    }
  }
  return jsonResponse({ images }, 200, { 'Cache-Control': 'private, no-store' });
}

type PrintOptions = {
  ctx: ApiContext;
  admin: Admin;
  input: Record<string, unknown>;
  admit: () => Promise<Response | null>;
  paint?: typeof paintMonthlyPrint;
  now?: number;
};

/** One private, immutable image per account and calendar month. Account deletion already clears this prefix. */
export async function monthlyPrint({ ctx, admin, input, admit, paint = paintMonthlyPrint, now = Date.now() }: PrintOptions) {
  const owner = ctx.user?.id;
  if (!owner || input.owner !== owner) return errorResponse('Wrong owner', 403);
  const { year, month, offset } = input;
  if (typeof year !== 'number' || !Number.isInteger(year) || year < 1000 || year > 9999) return errorResponse('Invalid year', 400);
  const bucket = admin.storage.from(ctx.storageBucket);
  if (input.action === 'gallery') return yearGallery(bucket, owner, year);
  const prompt = printPrompt(input);
  if (input.action !== 'create' || !prompt || typeof month !== 'number' || !Number.isInteger(month) || month < 1 || month > 12
    || typeof offset !== 'number' || !Number.isInteger(offset) || offset < -840 || offset > 720
    || Date.UTC(year, month, 1) + offset * 60000 > now) return errorResponse('Invalid or unfinished month', 400);

  const name = `monthly-print-${year}-${String(month).padStart(2, '0')}`;
  const target = owner + '/' + name + '.jpg';
  // Use different keys for expired reservations. Two devices reclaiming a stale
  // slot must never move or delete the other device's fresh reservation.
  const ttl = 15 * 60_000;
  const prefix = name + '-pending-';
  const reservation = prefix + Math.floor(now / ttl) + '.png';
  const lock = owner + '/' + reservation;
  const list = () => bucket.list(owner, { search: name, limit: 100 });
  const found = await list();
  if (found.error) return unavailable();
  if (found.data.some(item => item.name === name + '.jpg')) return yearGallery(bucket, owner, year);
  const pending = found.data.filter(item => item.name.startsWith(prefix));
  if (pending.some(item => !item.created_at || !(Date.parse(item.created_at) < now - ttl))) return busy();
  if (pending.length) await bucket.remove(pending.map(item => owner + '/' + item.name));
  const pixel = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), c => c.charCodeAt(0));
  const claim = await bucket.upload(lock, pixel, { contentType: 'image/png', upsert: false });
  if (claim.error) return busy();
  try {
    // Another device may have finished between the first lookup and our reservation.
    const recheck = await list();
    if (recheck.error) return unavailable();
    if (!recheck.data.some(item => item.name === name + '.jpg')) {
      // Requests on opposite sides of a time slot may have inserted distinct keys.
      const active = recheck.data.filter(item => item.name.startsWith(prefix));
      if (active.length !== 1 || active[0].name !== reservation) return busy();
      const refusal = await admit();
      if (refusal) return refusal;
      const image = await paint(prompt);
      const saved = await bucket.upload(target, image, { contentType: 'image/jpeg', upsert: false });
      if (saved.error) return unavailable();
    }
    return await yearGallery(bucket, owner, year);
  } finally {
    await bucket.remove([lock]);
  }
}
