import type { PracticalDreamGuide, PracticalDreamGuideId } from '@/apps/dreamer/features/guides/types';

import { de } from './practicalDreamGuides/de';
import { en } from './practicalDreamGuides/en';
import { es } from './practicalDreamGuides/es';
import { fr } from './practicalDreamGuides/fr';
import { it } from './practicalDreamGuides/it';
import { pt } from './practicalDreamGuides/pt';

function guide(id: PracticalDreamGuideId): PracticalDreamGuide {
  return { id, kind: 'practical', de: de[id], en: en[id], es: es[id], fr: fr[id], it: it[id], pt: pt[id] };
}

export const PRACTICAL_DREAM_GUIDES: readonly PracticalDreamGuide[] = [
  guide('understand-dreams'),
  guide('remember-dreams'),
  guide('dream-journal'),
  guide('lucid-dreaming'),
];
