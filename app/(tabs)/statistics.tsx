import { TrendsScreen } from '@/apps/dreamer/features/trends/TrendsScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// The trends tab's route (`statistics`) stays here; the trends screen lives in its feature.
export default withHeaderScroll(TrendsScreen);
