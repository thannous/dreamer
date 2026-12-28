import { useContentWindow } from '@/shared/design/ContentWindowContext';
import { isTabletWindow } from '@/shared/design/layout';

/** The theme that follows the device is drawn as the phone it runs on, or as half light, half dark on a tablet. */
export function useAutomaticThemeIcon() {
  const { width, height } = useContentWindow();
  return isTabletWindow(width, height) ? 'circle.lefthalf.filled' as const : 'iphone' as const;
}
