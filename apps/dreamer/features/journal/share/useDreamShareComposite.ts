import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import { shareViewImage } from '@/apps/dreamer/features/journal/share/shareViewImage';
import { useCallback, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';

export interface UseDreamShareCompositeReturn {
  shareImageRef: React.RefObject<ViewInstance | null>;
  shareComposite: (dream: DreamAnalysis) => Promise<void>;
  isGenerating: boolean;
}

export function useDreamShareComposite(): UseDreamShareCompositeReturn {
  const shareImageRef = useRef<ViewInstance>(null);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);

  const shareComposite = useCallback(async (dream: DreamAnalysis): Promise<void> => {
    if (!shareImageRef.current) {
      if (__DEV__) {
        console.warn('[useDreamShareComposite] shareImageRef is not set');
      }
      return;
    }

    try {
      setIsGenerating(true);
      await shareViewImage(shareImageRef.current, { width: 1080, height: 1350, format: 'jpg', dialogTitle: dream.title });
    } catch (error) {
      if (__DEV__) {
        console.error('[useDreamShareComposite] Error sharing composite:', error);
      }
      throw error;
    } finally {
      setIsGenerating(false);
    }
  }, []);

  return {
    shareImageRef,
    shareComposite,
    isGenerating,
  };
}
