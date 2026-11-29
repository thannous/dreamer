// Dreamer's composition root lives in core/ui; evaluating this line runs its module-load
// registrations, in their order, before anything else. Import that module from nowhere else.
export { default } from '@/apps/dreamer/core/ui/DreamerRootLayout';

/**
 * Expo Router settings for this app.
 *
 * See: https://docs.expo.dev/router/reference/unstable-settings/
 */
export const unstable_settings = {
  anchor: '(tabs)',
};
