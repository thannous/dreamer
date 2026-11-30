import type { DreamAnalysis } from '@/apps/dreamer/core/types';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { useCallback, useRef, useState } from 'react';
import type { ViewInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';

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

    let tempUri: string | null = null;

    try {
      setIsGenerating(true);

      tempUri = await captureRef(shareImageRef.current, {
        result: 'tmpfile',
        quality: 0.9,
        format: 'jpg',
        width: 1080,
        height: 1350,
      });

      await Sharing.shareAsync(tempUri, {
        mimeType: 'image/jpeg',
        dialogTitle: dream.title,
      });
    } catch (error) {
      if (__DEV__) {
        console.error('[useDreamShareComposite] Error sharing composite:', error);
      }
      throw error;
    } finally {
      // Clean up temporary file
      if (tempUri) {
        try {
          await FileSystem.deleteAsync(tempUri, { idempotent: true });
        } catch (cleanupError) {
          if (__DEV__) {
            console.warn('[useDreamShareComposite] Failed to clean up temp file:', cleanupError);
          }
        }
      }

      setIsGenerating(false);
    }
  }, []);

  return {
    shareImageRef,
    shareComposite,
    isGenerating,
  };
}
