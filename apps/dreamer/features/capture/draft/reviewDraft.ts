import { normalizeDreamMemoryMetadata } from '@/apps/dreamer/core/dream/utils';
import type { DreamMemoryMetadata } from '@/apps/dreamer/core/types';
import { parseCaptureEditableDraft } from './editableDraft';

/** `woven`: the text was proposed by the faithful formatter rather than gathered locally. */
export type CaptureReview = { source: string; text: string; pendingAnswer?: string; woven?: boolean };
export function buildCaptureNarrative(source: string): string {
  return parseCaptureEditableDraft(source).sections
    .map(section => section.text.trim()).filter(Boolean).join('\n\n');
}

const PREFIX = 'NOCTALIA_CAPTURE_REVIEW_V1\n';
const MEMORY_PREFIX = 'NOCTALIA_CAPTURE_MEMORY_V1\n';

export type CaptureMemory = Pick<DreamMemoryMetadata,
  'createdFrom' | 'rememberedKind' | 'approximatePeriod' | 'strongestFragment'>;

/** The scoped record owns the entire memory, including a possible dictated review. */
export function encodeCaptureDraft(value: string, memory?: CaptureMemory): string {
  if (!memory || (!value && !memory.rememberedKind && !memory.approximatePeriod && !memory.strongestFragment)) {
    return value;
  }
  return MEMORY_PREFIX + JSON.stringify({ value, memory });
}

/** One durable draft record keeps the source and edited proposal together. Legacy plain drafts still work. */
export function encodeCaptureReview(review: CaptureReview): string {
  return PREFIX + JSON.stringify(review);
}

export function decodeCaptureDraft(value: string): { transcript: string; review: CaptureReview | null; memory?: CaptureMemory } {
  if (value.startsWith(MEMORY_PREFIX)) {
    try {
      const parsed = JSON.parse(value.slice(MEMORY_PREFIX.length));
      if (typeof parsed?.value === 'string' && parsed.memory && typeof parsed.memory === 'object') {
        const { createdFrom, rememberedKind, approximatePeriod, strongestFragment } =
          normalizeDreamMemoryMetadata({ ...parsed.memory, origin: 'remembered' }) ?? {};
        return { ...decodeReview(parsed.value), memory: { createdFrom, rememberedKind, approximatePeriod, strongestFragment } };
      }
    } catch { /* Leave unrecognized draft text editable. */ }
  }
  return decodeReview(value);
}

function decodeReview(value: string): { transcript: string; review: CaptureReview | null } {
  if (value.startsWith(PREFIX)) {
    try {
      const parsed = JSON.parse(value.slice(PREFIX.length));
      if (typeof parsed?.source === 'string' && typeof parsed?.text === 'string') {
        return { transcript: parsed.source, review: { source: parsed.source, text: parsed.text === parsed.source ? buildCaptureNarrative(parsed.source) : parsed.text, ...(typeof parsed.pendingAnswer === 'string' && parsed.pendingAnswer ? { pendingAnswer: parsed.pendingAnswer } : {}), ...(parsed.woven === true ? { woven: true } : {}) } };
      }
    } catch { /* Preserve unrecognized text; never erase a draft. */ }
  }
  return { transcript: value, review: null };
}
