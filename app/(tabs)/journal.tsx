import { JournalListScreen } from '@/apps/dreamer/features/journal/JournalListScreen';
import { journalPaper } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// The journal tab's route stays here; the journal list screen lives in its feature.
export default withHeaderScroll(JournalListScreen, { ground: journalPaper });
