import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import type { ViewInstance } from 'react-native';

/** How a drawn view leaves as a picture: its pixel size, its format and the share sheet's title. */
export type ShareViewImageOptions = {
  width: number;
  height: number;
  format: 'jpg' | 'png';
  dialogTitle?: string;
};

/**
 * Captures a view drawn off screen and hands the picture to the system's share sheet, on a
 * phone. The temporary file is removed once the sheet is done, shared or not. Every share
 * card of the app leaves through here, so they all behave alike.
 */
export async function shareViewImage(view: ViewInstance, { width, height, format, dialogTitle }: ShareViewImageOptions): Promise<void> {
  let tempUri: string | null = null;
  try {
    const { captureRef } = await import('react-native-view-shot');
    tempUri = await captureRef(view, {
      result: 'tmpfile',
      quality: 0.9,
      format,
      width,
      height,
    });
    await Sharing.shareAsync(tempUri, {
      mimeType: format === 'png' ? 'image/png' : 'image/jpeg',
      dialogTitle,
    });
  } finally {
    if (tempUri) {
      await FileSystem.deleteAsync(tempUri, { idempotent: true }).catch((cleanupError: unknown) => {
        if (__DEV__) console.warn('[shareViewImage] Failed to clean up temp file:', cleanupError);
      });
    }
  }
}
