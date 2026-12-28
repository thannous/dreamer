import { withNavigationRail } from '@/apps/dreamer/core/navigation/NavigationRail';
import { CaptureScreen } from '@/apps/dreamer/features/capture/CaptureScreen';
import { journalPaper } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// Saving a first dream can happen offline. Keep its immediate destinations in the capture
// dependency graph so the web export can render the journal without a first-use chunk fetch.
if (process.env.EXPO_OS === 'web') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('./journal/[id]');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  require('./(tabs)/journal');
}

// `/recording` is an external path (deep links, widgets, notifications, auth redirect): the route
// stays here and the capture screen lives in its feature.
export default withNavigationRail(withHeaderScroll(CaptureScreen, { ground: journalPaper }), 'recording');
