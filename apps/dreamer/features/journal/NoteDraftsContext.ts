import { createContext } from 'react';
import type { DreamPersonalNote } from '@/apps/dreamer/core/types';

export type NoteDraft = { editing: DreamPersonalNote | 'new'; text: string };
export const NoteDraftsContext = createContext<Map<string, NoteDraft> | null>(null);
