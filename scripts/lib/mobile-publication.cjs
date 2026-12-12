'use strict';

const APPS = Object.freeze(['noctalia', 'lucid', 'meditation']);
const fields = ['app', 'platform', 'version', 'build', 'sourceRef'];
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

// The version number is spent at App Review or beyond Play internal testing.
// This does not certify public visibility or authenticate a provider receipt.
function countsAsPublished(candidate, receipt) {
  if (!record(candidate) || !record(receipt)) return false;
  if (!fields.every(key => Object.hasOwn(candidate, key) && Object.hasOwn(receipt, key)
    && typeof candidate[key] === 'string' && candidate[key] === receipt[key])) return false;
  const { app, platform, version, build, sourceRef } = candidate;
  if (!APPS.includes(app) || !/^\d+\.\d+\.\d+$/.test(version)
    || !/^[1-9]\d*$/.test(build) || !/^[0-9a-f]{40}$/.test(sourceRef)) return false;
  const { channel, state } = receipt;
  if (platform === 'ios') {
    return channel === 'app-store' && ['waiting-for-review', 'in-review', 'released'].includes(state);
  }
  return platform === 'android' && ['closed', 'open', 'production'].includes(channel)
    && ['inProgress', 'completed'].includes(state);
}

module.exports = { APPS, countsAsPublished };
