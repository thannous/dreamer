import { getApiBaseUrl } from '@/shared/network/config';
import { isMockModeEnabled } from '@/shared/platform/env';

/**
 * A development build talking to the local development backend
 * (tools/dev-local, plain HTTP on this network). Only that server serves the
 * guest reset and the Simulator guest session; a release build never uses them.
 */
export function isLocalDevelopmentBackend(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ &&
    !isMockModeEnabled() && getApiBaseUrl().startsWith('http://');
}
