import { JournalDetailScreen } from '@/apps/dreamer/features/journal/JournalDetailScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/journal/[id]` is the dream page's path: the route stays here and the page lives in its feature.
// The dream's page draws its own bar over the status bar.
export default withHeaderScroll(JournalDetailScreen, { veil: false });
