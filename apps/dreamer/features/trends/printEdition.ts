import { useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { AiConsentWithdrawnError } from '@/shared/network/errors';
import { getApiBaseUrl } from '@/shared/network/config';
import { NETWORK_REQUEST_POLICIES } from '@/shared/network/networkPolicy';
import { isMockModeEnabled } from '@/shared/platform/env';
import { hasAiConsent, requestAiConsent } from '@/apps/dreamer/core/lib/aiConsent';
import { fetchJSONWithSession } from '@/apps/dreamer/core/lib/apiSession';
import { printRequest, type PrintDesign } from './monthlyPrint';
import type { SkyText } from './skyWorlds';

export type Editions = Readonly<Record<number, string>>;

async function editions(owner: string, year: number, signal: AbortSignal, create?: ReturnType<typeof printRequest>) {
  const beforeRequest = async () => {
    if (create && !await hasAiConsent()) throw new AiConsentWithdrawnError();
  };
  if (isMockModeEnabled()) {
    await beforeRequest();
    const { getMockItem, setMockItem } = await import('@/shared/storage/mockDeviceStore');
    const key = 'monthly-prints/' + owner + '/' + year;
    const saved: Editions = JSON.parse((await getMockItem(key)) ?? '{}');
    if (!create) return saved;
    const next = { ...saved, [create.month]: 'mock' };
    await setMockItem(key, JSON.stringify(next));
    return next;
  }
  const result = await fetchJSONWithSession<{ images: Editions }>(getApiBaseUrl() + '/generateImage', {
    method: 'POST', body: { monthlyPrint: { owner, year, ...(create ?? { action: 'gallery' }) } },
    ...NETWORK_REQUEST_POLICIES.generateImage, beforeRequest, signal,
  }, false);
  if (!result.images || (create && !result.images[create.month])) throw new Error('Missing print');
  return result.images;
}

// yearGallery signs every image for one hour. Leave room for network latency and timer drift.
const gallery = (images: Editions) => ({ images, renewAt: Date.now() + 55 * 60_000 });

/** The host is keyed by account and year. A late reply cannot replace another account's art. */
export function usePrintEditions(owner: string | undefined, year: number, t: SkyText['t']) {
  const [book, setBook] = useState(() => gallery({}));
  const [status, setStatus] = useState<'loading' | 'ready' | 'busy' | 'error'>('loading');
  const controller = useRef<AbortController | null>(null);
  const pending = useRef(false);
  useEffect(() => {
    if (!owner) return;
    const run = new AbortController();
    controller.current = run;
    void editions(owner, year, run.signal).then(result => {
      if (!run.signal.aborted) { setBook(gallery(result)); setStatus('ready'); }
    }, () => { if (!run.signal.aborted) setStatus('error'); });
    return () => { run.abort(); };
  }, [owner, year]);

  // A read-only renewal must never overwrite a newly created edition. Starting a
  // creation cancels this effect, and a cancelled consent prompt keeps the old deadline.
  useEffect(() => {
    if (!owner || status === 'busy' || !Object.values(book.images).some(url => url !== 'mock')) return;
    const run = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let refreshing = false;
    const schedule = () => {
      clearTimeout(timer);
      if (run.signal.aborted || refreshing || AppState.currentState === 'background') return;
      const delay = book.renewAt - Date.now();
      if (delay > 0) {
        timer = setTimeout(schedule, delay);
        return;
      }
      refreshing = true;
      void editions(owner, year, run.signal).then(result => {
        if (!run.signal.aborted && !pending.current) setBook(gallery(result));
      }, () => {
        refreshing = false;
        if (!run.signal.aborted) timer = setTimeout(schedule, 60_000);
      });
    };
    schedule();
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') schedule();
      else clearTimeout(timer);
    });
    return () => {
      run.abort();
      clearTimeout(timer);
      subscription.remove();
    };
  }, [book, owner, status, year]);

  async function create(month: number, design: PrintDesign) {
    const signal = controller.current?.signal;
    if (!owner || !signal || signal.aborted || pending.current || status === 'loading') return;
    pending.current = true;
    setStatus('busy');
    try {
      if (await requestAiConsent(t) && !signal.aborted) {
        const result = await editions(owner, year, signal, printRequest(month, design));
        if (!signal.aborted) setBook(gallery(result));
      }
      if (!signal.aborted) setStatus('ready');
    } catch {
      if (!signal.aborted) setStatus('error');
    }
    pending.current = false;
  }
  return { images: book.images, status, create };
}
