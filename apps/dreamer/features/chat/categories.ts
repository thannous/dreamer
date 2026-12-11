import type { ChatMessage, DreamChatCategory } from '@/apps/dreamer/core/types';

const LEGACY_CATEGORY_PROMPTS: Record<
  Exclude<DreamChatCategory, 'general'>,
  readonly [en: string, fr: string, es: string, de: string, it: string]
> = {
  symbols: [
    'Tell me about the symbolic meanings in my dream. What do the key symbols represent?',
    'Parle-moi des significations symboliques de mon rêve. Que représentent les symboles clés ?',
    'Cuéntame sobre los significados simbólicos de mi sueño. ¿Qué representan los símbolos clave?',
    'Erzähle mir von den symbolischen Bedeutungen in meinem Traum. Was repräsentieren die wichtigsten Symbole?',
    'Parlami dei significati simbolici del mio sogno. Cosa rappresentano i simboli chiave?',
  ],
  emotions: [
    'Help me understand the emotional landscape of this dream. What emotions am I processing?',
    'Aide-moi à comprendre le paysage émotionnel de ce rêve. Quelles émotions suis-je en train de travailler ?',
    'Ayúdame a entender el paisaje emocional de este sueño. ¿Qué emociones estoy procesando?',
    'Hilf mir, die emotionale Landschaft dieses Traums zu verstehen. Welche Emotionen verarbeite ich?',
    'Aiutami a capire il panorama emotivo di questo sogno. Quali emozioni sto elaborando?',
  ],
  growth: [
    'What insights for personal growth can you share based on this dream?',
    'Quelles pistes de croissance personnelle vois-tu dans ce rêve ?',
    '¿Qué ideas de crecimiento personal puedes compartir a partir de este sueño?',
    'Welche Erkenntnisse für persönliches Wachstum kannst du aus diesem Traum ableiten?',
    'Quali spunti di crescita personale puoi condividere basandoti su questo sogno?',
  ],
};

const LEGACY_ERROR_VARIANTS: readonly [en: string, fr: string, es: string] = [
  'Sorry, I encountered an error. Please try again.',
  'Désolé, une erreur est survenue. Réessaie.',
  'Lo siento, ocurrió un error. Inténtalo de nuevo.',
];

// The fixed phrases above already have single spaces. Only incoming messages need
// normalization, even when checking every dream in the journal.
const ALL_LEGACY_PROMPTS = Object.values(LEGACY_CATEGORY_PROMPTS).flat();
const CATEGORY_IDS = new Set(Object.keys(LEGACY_CATEGORY_PROMPTS));
const ERROR_VARIANTS = new Set<string>(LEGACY_ERROR_VARIANTS);

const normalizeText = (value: string): string => value.trim().replace(/\s+/g, ' ');

const isNonErrorModelReplyAfter = (history: ChatMessage[], startIndex: number): boolean => {
  for (let i = startIndex + 1; i < history.length; i++) {
    const msg = history[i];
    if (msg.role === 'user' || msg.meta?.isError) return false;
    if (msg.role !== 'model') continue;
    const candidate = normalizeText(msg.text ?? '');
    if (!candidate) continue;
    return !ERROR_VARIANTS.has(candidate);
  }
  return false;
};

/**
 * A category is considered explored only if the AI has replied at least once
 * to a category prompt (not just that the user tapped a theme).
 */
export const isCategoryExplored = (
  chatHistory: ChatMessage[] | undefined | null,
  category: Exclude<DreamChatCategory, 'general'> | 'any'
): boolean => {
  if (!chatHistory?.length) return false;

  const promptVariants: readonly string[] = category === 'any'
    ? ALL_LEGACY_PROMPTS
    : LEGACY_CATEGORY_PROMPTS[category];

  for (let i = 0; i < chatHistory.length; i++) {
    const msg = chatHistory[i];
    if (msg.role !== 'user') continue;

    const tagged = msg.meta?.category;
    const matchesMeta = category === 'any'
      ? tagged != null && CATEGORY_IDS.has(tagged)
      : tagged === category;
    if (!matchesMeta && !promptVariants.includes(normalizeText(msg.text ?? ''))) continue;

    if (isNonErrorModelReplyAfter(chatHistory, i)) {
      return true;
    }
  }

  return false;
};
