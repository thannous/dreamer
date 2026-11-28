/**
 * Mock implementation of storageService for development mode
 * Uses in-memory storage and can optionally preload predefined dreams
 */
// The mock storage, by owner. Mock mode only: scripts/metro-native-stubs.js keeps these out of release builds.
export * from '@/shared/storage/preferences/mock';
export * from '@/apps/dreamer/core/preferences/mock';
export * from '@/apps/dreamer/features/capture/draftStorage/mock';
export * from '@/apps/dreamer/features/journal/storage/mock';
export { clearMockDogfoodStorage } from '@/shared/storage/mockDeviceStore';
