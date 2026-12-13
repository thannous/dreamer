import { buildCaptureNarrative, decodeCaptureDraft, encodeCaptureDraft, encodeCaptureReview } from '../reviewDraft';

it.each(['journal', 'onboarding', 'profile', 'lucid_trainer'] as const)('restores a memory from %s with all three choices and exact text', createdFrom => {
  const memory = { createdFrom, rememberedKind: 'nightmare', approximatePeriod: 'childhood', strongestFragment: 'color' } as const;
  const transcript = '  Sur le lac…\n\nUne porte bleue. ';
  expect(decodeCaptureDraft(encodeCaptureDraft(transcript, memory))).toEqual({ transcript, review: null, memory });
  const review = { source: transcript, text: 'Mon récit.', pendingAnswer: 'Une clé.' };
  expect(decodeCaptureDraft(encodeCaptureDraft(encodeCaptureReview(review), memory))).toEqual({ transcript, review, memory });
});

it('keeps a plain dream plain, without creating an empty draft just from visiting capture', () => {
  expect(encodeCaptureDraft('A dream')).toBe('A dream');
  expect(encodeCaptureDraft('', { createdFrom: 'journal' })).toBe('');
  expect(decodeCaptureDraft(encodeCaptureDraft('My dream', { createdFrom: 'journal' })).memory).toEqual({ createdFrom: 'journal' });
  expect(decodeCaptureDraft(encodeCaptureDraft('', { createdFrom: 'journal', rememberedKind: 'lucid' })).memory?.rememberedKind).toBe('lucid');
});

it('drops unsupported details without discarding the story', () => {
  const saved = 'NOCTALIA_CAPTURE_MEMORY_V1\n{"value":"The lake","memory":{"rememberedKind":"bad","createdFrom":"invalid","strongestFragment":"place"}}';
  expect(decodeCaptureDraft(saved)).toEqual({ transcript: 'The lake', review: null, memory: { strongestFragment: 'place' } });
});

it('round-trips an edited proposal and exact original including uncertainty and line breaks', () => {
  const review = { source: 'Une plage.\nQuestion : Sa couleur ?\nRéponse : noire, je crois.', text: 'Une plage noire, je crois.' };
  expect(decodeCaptureDraft(encodeCaptureReview(review))).toEqual({ transcript: review.source, review });
});
it('remembers through a reload that the proposal was woven by the formatter', () => {
  const review = { source: 'Une plage.\n\nQuestion : Sa couleur ?\nRéponse : noire.', text: 'Une plage noire.', woven: true };
  expect(decodeCaptureDraft(encodeCaptureReview(review)).review).toEqual(review);
});
it('keeps legacy and malformed drafts intact', () => {
  for (const value of ['An old draft', 'NOCTALIA_CAPTURE_REVIEW_V1\n{broken', 'NOCTALIA_CAPTURE_MEMORY_V1\n{broken']) {
    expect(decodeCaptureDraft(value)).toEqual({ transcript: value, review: null });
  }
});

it('keeps only narrator words in the review, with questions preserved in the source', () => {
  const source = 'Un nuage.\n\nQuestion : Où allais-tu ?\nRéponse : Dans un château.\n\nQuestion : Comment était-il ?\nRéponse : Grand, je crois.';
  const text = 'Un nuage.\n\nDans un château.\n\nGrand, je crois.';
  expect(buildCaptureNarrative(source)).toBe(text);
  expect(decodeCaptureDraft(encodeCaptureReview({ source, text: source }))).toEqual({ transcript: source, review: { source, text } });
  const edited = 'Mon récit modifié.\nQuestion : une phrase que je souhaite garder ?';
  expect(decodeCaptureDraft(encodeCaptureReview({ source, text: edited })).review?.text).toBe(edited);
});
