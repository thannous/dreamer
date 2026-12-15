import { letterDreams, letterSections } from '../letterReading';
import { moonCycleAt } from '../moonLetter';
import type { DreamAnalysis } from '@/apps/dreamer/core/types';

const moon = '2026-10-26T04:11:49.432Z';
const bounds = moonCycleAt(Date.parse(moon));
const entry = (id: number, transcript: string) => ({ id, transcript } as DreamAnalysis);

it('keeps only written dreams in this lunar cycle, in reading order', () => {
  const oldest = entry(bounds.dreamsFrom, 'At dusk');
  const latest = entry(bounds.dreamsUntil - 1, 'At dawn');
  expect(letterDreams([latest, entry(bounds.dreamsUntil, 'Later'), oldest, entry(oldest.id - 1, 'Earlier'),
    entry(oldest.id + 1, '   ')], moon)).toEqual([oldest, latest]);
});

it('links only unique excerpts and never sends an ambiguous link to another dream', () => {
  const a = entry(1, 'On the bridge I met   a silver fox.');
  const b = entry(2, 'On the bridge I walked alone.');
  const sections = letterSections('« On the bridge » and « I met a silver fox »\n\n« I met a silver fox »\n\n« An invented detail »\n\nWho was there?', [a, b]);
  expect(sections.map(s => s.sources)).toEqual([[a], [], [], []]);
  expect(sections[3].question).toBe(true);
});
