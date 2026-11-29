// Background tasks must be defined before the router mounts: Android evaluates
// this entry in a headless JS instance to deliver a reminder reply.
import './apps/dreamer/core/notifications/dreamTask';
// Scrub web auth URL credentials before Expo Router captures the initial link.
import './shared/auth/webAuthBootstrap';
import 'expo-router/entry';
