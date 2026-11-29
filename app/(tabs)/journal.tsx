import { JournalListScreen } from '@/apps/dreamer/features/journal/JournalListScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// The journal tab's route stays here; the journal list screen lives in its feature.
export default withHeaderScroll(JournalListScreen);
