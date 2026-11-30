import { createContext } from 'react';
import type { DreamPersonalNote } from '@/apps/dreamer/core/types';

/** `saving` settles with the outcome of a save in flight, so a remounted editor waits for it. */
export type NoteDraft = { editing: DreamPersonalNote | 'new'; text: string; saving?: Promise<boolean> };
export const NoteDraftsContext = createContext<Map<string, NoteDraft> | null>(null);
