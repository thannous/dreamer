/**
 * Worst-case journals for mock mode (dev-only break-ui harness).
 *
 * Same shape and boundary as `PREDEFINED_DREAMS`: `getPredefinedDreamsWithTimestamps`
 * picks one of these when a dataset is selected with the dev toggle
 * (`apps/dreamer/core/qa/MockDataToggle.tsx`, shown with `?data=` on web or
 * EXPO_PUBLIC_MOCK_DATA_TOGGLE=true on native) or `?data=worst|empty|one|huge` on web.
 * Every value is either something a real dreamer writes or the limit the backend
 * accepts (transcript 20,000 chars, AI title 500, notes 4,000 × 50, Plus chat 100).
 */
import type { ChatMessage, DreamAnalysis, DreamPersonalNote } from '@/apps/dreamer/core/types';
import { DREAM_TRANSCRIPT_MAX_CHARS } from '@/apps/dreamer/features/quota/limits';
import { PERSONAL_NOTE_MAX_LENGTH, PERSONAL_NOTES_MAX_COUNT } from '@/apps/dreamer/core/dream/personalNotes';

import { getMockDreamImage, getMockDreamThumbnail } from './assets';
import type { MockDataset } from '@/apps/dreamer/core/mock-data/mockDataset';

export { getMockDataset } from '@/apps/dreamer/core/mock-data/mockDataset';

/** A worst-case dream may pin its age, to hit today, midnight and multi-year spreads. */
export type MockFixtureDream = Omit<DreamAnalysis, 'id'> & { mockDaysAgo?: number };

// ---------------------------------------------------------------------------
// Building blocks
// ---------------------------------------------------------------------------

/** Dictated speech, as the transcriber returns it: no punctuation, run-on, filler words. */
const DICTATED = 'alors euh j étais dans la maison de ma grand mère à Lyon sauf que c était pas vraiment sa maison c était plus grand avec des couloirs qui n en finissaient pas et ma sœur était là mais elle avait douze ans et moi j avais mon âge actuel et on cherchait le chat qui s appelait Pistache mais en fait le chat c était mon ancien chef Jean-Baptiste qui me demandait le rapport trimestriel et je savais pas où je l avais mis ';

/** Realistic paragraphs repeated up to the sync limit: a 25-minute morning voice memo. */
const LONG_PARAGRAPHS = [
  'It started at my parents’ old flat on Rua das Flores, except the stairwell kept going down past the ground floor, eleven, twelve, thirteen floors underground, and every landing had the same green door with a different number painted on it.',
  'My brother was there — not as he is now, but at nine, with the cast on his left arm from when he fell off the bike in 2003 — and he kept telling me we were late for the ferry to Tangier.',
  'Then the dream skipped. I was in a classroom that was also an airport gate; the teacher was reading boarding passes aloud and every name she read was mine, spelled slightly differently: Aleksandra, Aleksandrá, Alexandra, Ola.',
  'I remember the smell very clearly, wet concrete and oranges, and the sound of a tram bell that never got closer. I tried to call my mother and the phone kept autocorrecting her number into a recipe for pierogi.',
  'Near the end I was standing on a frozen lake at night with my colleague Bartholomew, who said, very calmly, “the ice is only a rumour,” and I woke up at 04:37 with my heart pounding.',
];

function buildLongTranscript(target: number): string {
  let text = '';
  let index = 0;
  while (true) {
    const next = `${text}${text ? '\n\n' : ''}${LONG_PARAGRAPHS[index % LONG_PARAGRAPHS.length]}`;
    if (next.length > target) return text;
    text = next;
    index += 1;
  }
}

function buildNotes(count: number, longFirst: boolean, base: number): DreamPersonalNote[] {
  return Array.from({ length: count }, (_, index) => {
    const createdAt = base + index * 60 * 60 * 1000;
    const text = index === 0 && longFirst
      ? buildLongTranscript(PERSONAL_NOTE_MAX_LENGTH)
      : index % 3 === 0
        ? 'ok'
        : `Day ${index + 1}: spoke to Dr. Nguyễn Thị Phương about the recurring staircase. She suggested writing down the door numbers next time → 11, 12, 13… maybe it’s the floors of my old office at 1 Canada Square?`;
    return { id: `worst-note-${index}`, text, createdAt, updatedAt: createdAt };
  });
}

function buildChat(count: number): ChatMessage[] {
  const userLines = [
    'Why does this keep happening??',
    'I found this thread that describes the exact same thing: https://www.reddit.com/r/Dreams/comments/1h8x2qz/recurring_dream_about_an_endless_underground_staircase_every_single_night_since_march/',
    'ok',
    'Can you compare it with my dream from last Tuesday (the one with the ferry)? My therapist, bartholomew.fitzgerald@northwind-industries-holdings.example.com, thinks it’s work stress but I’m not sure 🤔🤔🤔',
    '?',
  ];
  const modelLines = [
    'The staircase that keeps descending often reflects something you feel you can’t reach the bottom of yet. Recurring settings tend to return while the feeling underneath stays unresolved.',
    'Here are a few angles worth exploring:\n\n1. **The green doors** — repeated thresholds you see but don’t open.\n2. *The numbering* — counting down can feel like measuring how far you’ve gone.\n3. The ferry — a departure that keeps being delayed.\n\nWhich of these feels closest?',
  ];
  return Array.from({ length: count }, (_, index) => {
    const role: ChatMessage['role'] = index % 2 === 0 ? 'user' : 'model';
    const pool = role === 'user' ? userLines : modelLines;
    return {
      id: `worst-chat-${index}`,
      role,
      text: pool[Math.floor(index / 2) % pool.length],
      meta: { category: 'general' },
    } as ChatMessage;
  });
}

const doneBase = {
  isAnalyzed: true,
  analysisStatus: 'done',
  imageGenerationFailed: false,
  imageSource: 'ai',
  hasPerson: true,
  hasAnimal: false,
  chatHistory: [],
} satisfies Partial<DreamAnalysis>;

// ---------------------------------------------------------------------------
// Worst case: each row breaks something different, as real journals do.
// ---------------------------------------------------------------------------

export const WORST_CASE_DREAMS: MockFixtureDream[] = [
  {
    // Row 1: the longest realistic title (AI titles may reach 500), today at 00:04.
    ...doneBase,
    mockDaysAgo: 0,
    title: 'Le rêve où ma grand-mère Marie-Thérèse m’attendait sur le quai de la gare Saint-Lazare avec une valise rouge, alors que le train pour Saint-Jean-de-Luz était déjà parti depuis des heures',
    transcript: buildLongTranscript(DREAM_TRANSCRIPT_MAX_CHARS),
    interpretation: buildLongTranscript(3_800),
    shareableQuote: 'Certains trains ne partent jamais vraiment : ils attendent sur le quai que nous soyons prêts à reconnaître ce que nous avons laissé derrière nous, dans la valise rouge de notre enfance.',
    symbols: [
      { name: 'Grand-mère', meaning: 'A figure of continuity and unconditional care.' },
      { name: 'Valise rouge', meaning: 'Something you carry that is visible to everyone but you.' },
      { name: 'Escalier en colimaçon sans rampe ni palier', meaning: 'Progress that feels unsupported, with no place to rest on the way.' },
      { name: 'Train', meaning: 'A schedule set by someone else.' },
      { name: 'Quai', meaning: 'Waiting at a threshold.' },
      { name: 'Horloge arrêtée', meaning: 'Time you feel you have lost.' },
      { name: 'Chat', meaning: 'Independence.' },
      { name: 'Gare Saint-Lazare', meaning: 'A real place from your past, reused as a stage.' },
      { name: 'Billet', meaning: 'Permission.' },
      { name: 'Pluie', meaning: 'Release.' },
      { name: 'Foule', meaning: 'Being unseen.' },
      { name: 'Œ', meaning: 'A letter you could not read.' },
    ],
    emotions: [
      { name: 'Nostalgie mêlée d’une inquiétude diffuse', insight: 'The two feelings arrive together: warmth about the past and worry about what you missed.' },
      { name: 'Peur', insight: 'Short and sharp, at the moment the train leaves.' },
      { name: 'Soulagement', insight: 'Your grandmother is still waiting, which softens the loss.' },
      { name: 'Culpabilité', insight: 'A sense of having been late for something that mattered.' },
      { name: 'Tendresse', insight: 'Most of the dream is held in a gentle tone.' },
    ],
    reflectionQuestions: [
      'Who in your waking life is still “waiting on the platform” for you, and what would it take to finally go and meet them before the next train leaves without either of you?',
      'Pourquoi ?',
      'What is in the red suitcase?',
    ],
    personalNotes: buildNotes(PERSONAL_NOTES_MAX_COUNT, true, Date.now() - 6 * 60 * 60 * 1000),
    chatHistory: buildChat(100),
    explorationStartedAt: Date.now() - 2 * 60 * 60 * 1000,
    theme: 'nostalgic',
    dreamType: 'Recurring Dream',
    imageUrl: getMockDreamImage('staircase'),
    thumbnailUrl: getMockDreamThumbnail('staircase'),
    isFavorite: true,
  },
  {
    // Row 2: a single short unbreakable German compound; image URL that 404s.
    ...doneBase,
    mockDaysAgo: 1,
    title: 'Unterwasserstraßenbahnhaltestellenverkehrsschild',
    transcript: 'Kurz.',
    interpretation: 'A short dream can still carry one clear image.',
    shareableQuote: '',
    symbols: [{ name: 'Straßenbahn', meaning: 'A fixed route.' }],
    emotions: [{ name: 'Verwirrung', insight: 'One feeling, briefly.' }],
    reflectionQuestions: [],
    theme: 'surreal',
    dreamType: 'Fantastical Dream',
    imageUrl: 'https://picsum.photos/id/99999/800/1422',
    thumbnailUrl: 'https://picsum.photos/id/99999/400/711',
    isFavorite: false,
  },
  {
    // Row 3: one-character title, no image, no analysis, dictated run-on transcript.
    isAnalyzed: false,
    analysisStatus: 'none',
    imageGenerationFailed: false,
    chatHistory: [],
    mockDaysAgo: 1.02,
    title: 'Ö',
    transcript: DICTATED.repeat(4).trim(),
    interpretation: '',
    shareableQuote: '',
    theme: undefined,
    dreamType: 'Unknown',
    imageUrl: '',
    thumbnailUrl: undefined,
    isFavorite: false,
    hasPerson: null,
    hasAnimal: null,
  },
  {
    // Row 4: empty title (user cleared it), emoji-only transcript.
    isAnalyzed: false,
    analysisStatus: 'none',
    imageGenerationFailed: false,
    chatHistory: [],
    mockDaysAgo: 2,
    title: '',
    transcript: '🌊🌊🦈😱',
    interpretation: '',
    shareableQuote: '',
    dreamType: 'Nightmare',
    imageUrl: '',
    isFavorite: true,
  },
  {
    // Row 5: emoji-first title, Vietnamese stacked diacritics, failed analysis.
    isAnalyzed: false,
    analysisStatus: 'failed',
    imageGenerationFailed: false,
    chatHistory: [],
    mockDaysAgo: 3,
    title: '🌙 Giấc mơ về người bà ở Hội An, những chiếc đèn lồng trên sông Hoài',
    transcript: 'Tôi đứng trên cây cầu Nhật Bản, bà tôi gọi tên tôi từ phía bên kia sông. Những chiếc đèn lồng đỏ trôi ngược dòng nước, và tôi không thể bước qua được.',
    interpretation: '',
    shareableQuote: '',
    dreamType: 'Symbolic Dream',
    theme: 'calm',
    imageUrl: '',
    isFavorite: false,
  },
  {
    // Row 6: right-to-left title mixed with Latin, pending analysis, sync conflict.
    ...doneBase,
    mockDaysAgo: 4,
    title: 'حلم البحر في الإسكندرية — Alexandria',
    transcript: 'كنت أسير على الكورنيش في الإسكندرية والبحر كان هادئاً جداً، ثم ظهرت سفينة قديمة بلا أشرعة. Then my phone rang in English.',
    interpretation: 'The calm sea and the old ship without sails suggest waiting for a direction that has not arrived yet.',
    shareableQuote: 'البحر يعرف أسماءنا.',
    syncState: 'conflict',
    pendingSync: true,
    lastSyncError: 'TypeError: NetworkError when attempting to fetch resource. (POST https://api.noctalia.app/functions/v1/api/dreams/sync, 0 ms, retry 7 of 7)',
    theme: 'mystical',
    dreamType: 'Symbolic Dream',
    imageUrl: getMockDreamImage('harbour'),
    thumbnailUrl: getMockDreamThumbnail('harbour'),
    isFavorite: false,
  },
  {
    // Row 7: long email and URL in the title, analysis in progress, image failed.
    isAnalyzed: false,
    analysisStatus: 'pending',
    imageGenerationFailed: true,
    chatHistory: [],
    mockDaysAgo: 5,
    title: 'Email from bartholomew.fitzgerald@northwind-industries-holdings.example.com',
    transcript: 'In the dream I kept refreshing my inbox and the same email arrived: subject “Re: Re: Re: Fwd: Q3 offsite (final_v12_REALLY-final).pdf”, from bartholomew.fitzgerald@northwind-industries-holdings.example.com, linking to https://drive.google.com/drive/folders/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT1uV?usp=sharing',
    interpretation: '',
    shareableQuote: '',
    dreamType: 'Everyday Dream',
    theme: 'noir',
    imageUrl: '',
    isFavorite: false,
    hasPerson: true,
  },
  {
    // Row 8: everything optional missing on an analysed dream.
    isAnalyzed: true,
    analysisStatus: 'done',
    imageGenerationFailed: false,
    chatHistory: [],
    mockDaysAgo: 6,
    title: 'Lucid, finally',
    transcript: 'I knew I was dreaming and flew over the city.',
    interpretation: 'Lucidity here reads as control you have been practising for.',
    shareableQuote: '',
    symbols: [],
    emotions: [],
    reflectionQuestions: [],
    dreamType: 'Lucid Dream',
    imageUrl: getMockDreamImage('floating'),
    thumbnailUrl: getMockDreamThumbnail('floating'),
    isFavorite: false,
  },
  {
    // Row 9: three years old, so date headers cross years.
    ...doneBase,
    mockDaysAgo: 3 * 365 + 17,
    title: 'Teeth falling out (again)',
    transcript: 'The classic. In front of the whole team during the all-hands, 1,284 people on the call.',
    interpretation: 'A common dream about exposure and how others see you.',
    shareableQuote: 'Everyone is watching less closely than it feels.',
    dreamType: 'Nightmare',
    theme: 'noir',
    imageUrl: getMockDreamImage('frozen-lake'),
    thumbnailUrl: getMockDreamThumbnail('frozen-lake'),
    isFavorite: false,
  },
];

/** A single analysed dream: every count at exactly one. */
export const ONE_DREAM: MockFixtureDream[] = [
  {
    ...doneBase,
    mockDaysAgo: 0,
    title: 'The first one',
    transcript: 'I was in a small boat on a still lake.',
    interpretation: 'A calm first entry.',
    shareableQuote: 'Still water.',
    symbols: [{ name: 'Boat', meaning: 'Carrying yourself.' }],
    emotions: [{ name: 'Calm', insight: 'One steady feeling.' }],
    reflectionQuestions: ['Where were you going?'],
    personalNotes: buildNotes(1, false, Date.now() - 60 * 60 * 1000).map((note) => ({ ...note, text: 'One note.' })),
    chatHistory: buildChat(2),
    explorationStartedAt: Date.now() - 30 * 60 * 1000,
    theme: 'calm',
    dreamType: 'Everyday Dream',
    imageUrl: getMockDreamImage('tide'),
    thumbnailUrl: getMockDreamThumbnail('tide'),
    isFavorite: true,
  },
];

/** 1,000 dreams over ~3 years: an unpaginated journal at its realistic upper bound. */
export function buildHugeJournal(count = 1_000): MockFixtureDream[] {
  return Array.from({ length: count }, (_, index) => {
    const source = WORST_CASE_DREAMS[index % WORST_CASE_DREAMS.length];
    return {
      ...source,
      // Keep the heavy payloads on the first copy only; the list length is the test here.
      ...(index >= WORST_CASE_DREAMS.length ? { personalNotes: undefined, chatHistory: [], transcript: source.transcript.slice(0, 600) } : null),
      mockDaysAgo: index * 1.1,
    };
  });
}

/** The fixture for the selected dataset, or null for the regular demo journal. */
export function getWorstCaseFixture(dataset: MockDataset): MockFixtureDream[] | null {
  switch (dataset) {
    case 'worst': return WORST_CASE_DREAMS;
    case 'empty': return [];
    case 'one': return ONE_DREAM;
    case 'huge': return buildHugeJournal();
    default: return null;
  }
}
