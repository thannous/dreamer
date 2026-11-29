/**
 * Device storage keys only the Journal uses. Its cache, queue and local dreams keys stay in
 * shared/storage/schema.ts because the shared device store gives them its large-payload path.
 * Key strings never change: they are the users' data.
 */
export const journalStorageKeys = {
  imageJobs: 'gemini_dream_journal_pending_image_jobs',
  dreamsMigrationSyncedPrefix: 'gemini_dream_journal_dreams_migration_synced_',
  guestDreamMigrationOwner: 'gemini_dream_journal_guest_migration_owner_v1',
};
