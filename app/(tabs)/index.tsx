import { HomeScreen } from '@/apps/dreamer/features/home/HomeScreen';
import { withBackgroundJournal } from '@/apps/dreamer/features/journal/withBackgroundJournal';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// The home tab's route stays here; the home screen lives in its feature.
export default withHeaderScroll(withBackgroundJournal(HomeScreen));
