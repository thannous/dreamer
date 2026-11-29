import { DreamGuidesScreen } from '@/apps/dreamer/features/guides/DreamGuidesScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/dream-guides` is the guides' path: the route stays here and the screen lives in its feature.
export default withHeaderScroll(DreamGuidesScreen);
