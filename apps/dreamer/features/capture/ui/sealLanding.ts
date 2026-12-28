import { BOOK_MEASURE } from '@/apps/dreamer/features/journal/ui/JournalBook';
import { SEAL_HEADING_GAP, SEAL_MEASURES, SEAL_NAME_TOP, sealTitleBlockHeight } from '@/apps/dreamer/features/journal/story/sealMarks';
import { isTabletWindow, SPREAD_GUTTER, type JournalSpread } from '@/shared/design/layout';

/** The dream page's side margin, and the name's own inside it. */
const PAGE_MARGIN = 16;
const NAME_MARGIN = 8;

/**
 * Where the dream page sets the name and the seal on arrival: at the top of its page, under
 * its running head, the seal after the lines kept for the name. On two facing pages the name
 * heads the left-hand page and the seal the right-hand one, clear of the binding.
 */
export function getSealLanding({ width, top, fontScale, spread }: {
  width: number;
  /** The top safe area. */
  top: number;
  fontScale: number;
  spread: JournalSpread | null;
}): {
  /** The page that carries the seal: where it starts, and its width. */
  page: { left: number; width: number };
  ring: { x: number; y: number };
  name: { left: number; top: number; width: number };
} {
  const page = spread ? { left: spread.spine, width: width - spread.spine } : { left: 0, width };
  const nameRoom = spread ? spread.spine - PAGE_MARGIN - SPREAD_GUTTER : width - PAGE_MARGIN * 2;
  const column = Math.min(nameRoom, BOOK_MEASURE - PAGE_MARGIN * 2);
  const nameTop = top + SEAL_NAME_TOP;
  return {
    page,
    ring: {
      x: page.left + page.width / 2 + (spread ? (SPREAD_GUTTER - PAGE_MARGIN) / 2 : 0),
      y: nameTop + (spread ? 0 : sealTitleBlockHeight(fontScale) + SEAL_HEADING_GAP) + SEAL_MEASURES.orbit / 2,
    },
    name: { left: PAGE_MARGIN + (nameRoom - column) / 2 + NAME_MARGIN, top: nameTop, width: column - NAME_MARGIN * 2 },
  };
}

/** The journal drawn across a phone. */
const PHONE_JOURNAL = 460;

/**
 * How wide the journal opens before the dive. On a tablet it takes the window's room, at most
 * so wide that its page still doubles as it becomes the dream's (`pageShare`: how much of the
 * journal's width that page is).
 */
export function getSealJournalWidth({ width, height, pageWidth, pageShare }: {
  width: number;
  height: number;
  pageWidth: number;
  pageShare: number;
}): number {
  if (!isTabletWindow(width, height)) return Math.min(width - 12, PHONE_JOURNAL);
  return Math.min(width * 0.86, height * 0.97, pageWidth / (2 * pageShare));
}
