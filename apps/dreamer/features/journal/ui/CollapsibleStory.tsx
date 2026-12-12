import React, { useMemo, useState } from 'react';

import { useLiveTestID } from './DecorativeCopy';
import { BookProse } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { ReadMoreToggle } from '@/apps/dreamer/core/ui/ReadMoreToggle';
import { previewText } from '@/apps/dreamer/core/lib/textPreview';

/** Keep a short excerpt on the page even when the dream is a long dictation.
 * Preserve paragraph boundaries and never change the text in the editor. */
const STORY_PREVIEW_CHARS = 140;

export function CollapsibleStory({ text, testID }: { text: string; testID?: string }) {
  const tid = useLiveTestID();
  const [expanded, setExpanded] = useState(false);
  const preview = useMemo(() => previewText(text, STORY_PREVIEW_CHARS), [text]);
  return (
    <>
      <BookProse text={preview && !expanded ? preview : text} testID={testID} />
      {preview ? (
        <ReadMoreToggle expanded={expanded} onToggle={() => setExpanded((value) => !value)} testID={tid('btn.dreamDetail.story.readMore')} />
      ) : null}
    </>
  );
}
