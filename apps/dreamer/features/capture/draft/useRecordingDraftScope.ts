import { useAuth } from '@/shared/auth/AuthContext';
import { toAccountScope } from '@/shared/auth/accountScope';
import type { RecordingDraftScope } from '@/apps/dreamer/core/types';

/** Whose capture draft this is: `null` while the signed-in account is still unknown. */
export function useRecordingDraftScope(): RecordingDraftScope | null {
  const { user, loading } = useAuth();
  if (loading) return null;
  return toAccountScope(user?.id);
}
