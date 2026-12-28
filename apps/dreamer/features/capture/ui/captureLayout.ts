import { isTabletWindow, TAB_BAR_MAX_WIDTH } from '@/shared/design/layout';
import { useContentWindow } from '@/shared/design/ContentWindowContext';

/** The capture column: the writing area, the conversation and Save share it, a tablet's as wide as its tab bar. */
export function getCaptureMeasure(width: number, height: number): number {
  return isTabletWindow(width, height) ? TAB_BAR_MAX_WIDTH : 512;
}

export function useCaptureMeasure(): number {
  const { width, height } = useContentWindow();
  return getCaptureMeasure(width, height);
}

/** From its foot up to clear air above the microphone, the painting measures this share of its width. */
const PAINTED_SUBJECT = 0.42;

/**
 * The opening onto the painting above the writing area, and how tall the painting is drawn
 * from its foot. Across a tablet's width the opening is a band of the painting: drawn further
 * down than the opening, it shows the microphone and the stream of light, and the page's
 * ground covers the rest.
 */
export function getCaptureStage({ width, height, hasReplies, barAtBottom }: {
  width: number;
  height: number;
  hasReplies: boolean;
  /** The navigation takes its room at the bottom, not beside the page. */
  barAtBottom: boolean;
}): { opening: number; painting: number } {
  if (!isTabletWindow(width, height)) {
    // Reserve room for the editor, voice controls and navigation on shorter displays.
    const opening = Math.round(Math.min(hasReplies ? 212 : 350, height * 0.34, height - 536));
    return { opening, painting: opening };
  }
  const opening = Math.round(Math.min(hasReplies ? Math.max(212, height * 0.24) : 480, height * 0.36, height - (barAtBottom ? 536 : 440)));
  return { opening, painting: Math.max(opening, Math.round(width * PAINTED_SUBJECT)) };
}
