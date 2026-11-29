import { RitualDetailScreen } from '@/apps/dreamer/features/ritual/RitualDetailScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/ritual/[id]` is the ritual's path: the route stays here and the screen lives in its feature.
export default withHeaderScroll(RitualDetailScreen);
