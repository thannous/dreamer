#!/usr/bin/env node
'use strict';
const { spawnSync } = require('node:child_process');
// The backend service (tools/e2e/backend-service.ts) writes this profile for its own stack.
if (!process.env.E2E_BACKEND_PROFILE) throw new Error('Start the backend product (npm run test:e2e:backend): its service provides E2E_BACKEND_PROFILE');
const result = spawnSync(process.execPath, [require.resolve('./expo-safe-runner.js'), '--profile', process.env.E2E_BACKEND_PROFILE, 'start', ...process.argv.slice(2)], { stdio: 'inherit' });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
