import { TrendsScreen } from '@/apps/dreamer/features/trends/TrendsScreen';
import { journalPaper } from '@/apps/dreamer/features/journal/ui/journalAppearance';
import { withBackgroundJournal } from '@/apps/dreamer/features/journal/withBackgroundJournal';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// The trends tab's route (`statistics`) stays here; the trends screen lives in its feature.
export default withHeaderScroll(withBackgroundJournal(TrendsScreen), { ground: journalPaper });
