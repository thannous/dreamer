import { DreamGuideDetailScreen } from '@/apps/dreamer/features/guides/DreamGuideDetailScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/dream-guide/[id]` is a guide's path: the route stays here and the screen lives in its feature.
export default withHeaderScroll(DreamGuideDetailScreen);
