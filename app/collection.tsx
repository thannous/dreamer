import { CollectionScreen } from '@/apps/dreamer/features/badges/CollectionScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/collection` is the collection's path: the route stays here and the screen lives in its feature.
export default withHeaderScroll(CollectionScreen);
