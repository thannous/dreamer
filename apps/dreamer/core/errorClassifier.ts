import { PLUS_DAILY_LIMIT } from '@/apps/dreamer/features/quota/limits';
import { getImageJobFailure } from '@/apps/dreamer/features/analysis/imageJobErrors';
import { ErrorType, type AppErrorClassifier } from '@/shared/network/errors';

/**
 * What Dreamer adds to the shared error classification: its terminal image-job failures and
 * the Plus 24-hour ceiling named in its daily-limit messages. Registered once from the root
 * layout (setAppErrorClassifier), before any request can fail.
 */
export const dreamerErrorClassifier: AppErrorClassifier = {
  classifyHttpCode: (code) => {
    const imageFailure = getImageJobFailure(code);
    if (!imageFailure) return null;
    return {
      type: imageFailure.action === 'subscription' ? ErrorType.IMAGE_AUTHORIZATION : ErrorType.IMAGE_EXHAUSTED,
      messageKey: imageFailure.messageKey,
      canRetry: false,
    };
  },
  defaultDailyLimit: PLUS_DAILY_LIMIT,
};
