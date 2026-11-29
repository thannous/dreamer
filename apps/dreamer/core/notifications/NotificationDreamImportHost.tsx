import { useNotificationDreamImport } from '@/apps/dreamer/core/notifications/useNotificationDreamImport';
import { useSiriDreamCapture } from '@/apps/dreamer/core/notifications/useSiriDreamCapture';

/**
 * Headless host that saves dreams dictated from a reminder reply or told to
 * Siri. Mounted inside `DreamsProvider`, next to the other reminder hosts.
 */
export function NotificationDreamImportHost(): null {
  useSiriDreamCapture();
  useNotificationDreamImport();
  return null;
}

export default NotificationDreamImportHost;
