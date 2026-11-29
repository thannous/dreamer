import { CaptureScreen } from '@/apps/dreamer/features/capture/CaptureScreen';
import { withHeaderScroll } from '@/shared/ui/HeaderScrollScope';

// `/recording` is an external path (deep links, widgets, notifications, auth redirect): the route
// stays here and the capture screen lives in its feature.
export default withHeaderScroll(CaptureScreen);
