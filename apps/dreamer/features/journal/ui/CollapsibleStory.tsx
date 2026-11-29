import React, { useMemo, useState } from 'react';

import { BookProse } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { ReadMoreToggle } from '@/apps/dreamer/core/ui/ReadMoreToggle';
import { previewText } from '@/apps/dreamer/core/lib/textPreview';

/**
 * About twelve phone lines of story. A dictated dream can reach the 20,000-character
 * sync limit, which is twenty screens of text before the reader's notes: past this
 * length the page opens on the story's beginning and unfolds the rest on request.
 */
const STORY_PREVIEW_CHARS = 900;

export function CollapsibleStory({ text, testID }: { text: string; testID?: string }) {
  const [expanded, setExpanded] = useState(false);
  const preview = useMemo(() => previewText(text, STORY_PREVIEW_CHARS), [text]);
  return (
    <>
      <BookProse text={preview && !expanded ? preview : text} testID={testID} />
      {preview ? (
        <ReadMoreToggle expanded={expanded} onToggle={() => setExpanded((value) => !value)} testID="btn.dreamDetail.story.readMore" />
      ) : null}
    </>
  );
}
