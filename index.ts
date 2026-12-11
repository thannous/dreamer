// Select QA adapters before loading background tasks or Expo Router.
import './shared/platform/qaEnvironmentBootstrap';
// Background tasks must be defined before the router mounts: Android evaluates
// this entry in a headless JS instance to deliver a reminder reply.
import './apps/dreamer/core/notifications/dreamTask';
// Each app names the paths a web auth return may land on; the Supabase client reads
// them when it is first loaded, just below. Each registers only in its own variant.
import './apps/dreamer/core/supabaseReturnPaths';
import './apps/lucid/core/supabaseReturnPaths';
// Each app names where its auth emails and redirects send the person back, read at the
// first sign-up or reset request, after the router mounts. Each registers only in its own variant.
import './apps/dreamer/core/authRedirectAddresses';
import './apps/lucid/core/authRedirectAddresses';
// Scrub web auth URL credentials before Expo Router captures the initial link.
import './shared/auth/webAuthBootstrap';
import 'expo-router/entry';
