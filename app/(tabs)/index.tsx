import { HomeScreen } from '@/apps/dreamer/features/home/HomeScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// The home tab's route stays here; the home screen lives in its feature.
export default withHeaderScroll(HomeScreen);
