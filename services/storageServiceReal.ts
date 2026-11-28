// The real storage, by owner. Callers import services/storageService.ts; this file keeps the
// one entry point the facade and the existing tests select.
export * from '@/shared/storage/preferences/real';
export * from '@/apps/dreamer/core/preferences/real';
export * from '@/apps/dreamer/features/capture/draftStorage/real';
export * from '@/apps/dreamer/features/journal/storage/real';
