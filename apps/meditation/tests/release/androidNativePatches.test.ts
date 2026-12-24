import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import packageJson from '../../package.json';

const source = (path: string) =>
  readFileSync(join(__dirname, '../../node_modules', path), 'utf8');

/** Both defects were seen on a real phone; only a source build ships the patches. */
describe('Android native patches', () => {
  it('compiles the patched modules instead of using their published binaries', () => {
    expect(packageJson.expo.autolinking.android.buildFromSource).toEqual(
      expect.arrayContaining(['expo-audio', 'expo-speech'])
    );
  });

  it('keeps the voice engine alive when Back destroys the activity', () => {
    const speech = source('expo-speech/android/src/main/java/expo/modules/speech/SpeechModule.kt');
    expect(speech).toMatch(/OnActivityDestroys \{\s*_textToSpeech\?\.stop\(\)\s*\}/);
    expect(speech).toMatch(/OnDestroy \{\s*_textToSpeech\?\.shutdown\(\)\s*\}/);
  });

  it('removes the playback notification after any update already on its way', () => {
    const service = source(
      'expo-audio/android/src/main/java/expo/modules/audio/service/AudioControlsService.kt'
    );
    const clear = service.slice(service.indexOf('private fun clearSessionInternal()'));
    // The identifier is derived from the playable, so it must be read first. The
    // foreground goes before the session: otherwise Android posts it again itself.
    const order = [
      'val closedNotificationId = notificationId',
      'stopForeground(STOP_FOREGROUND_REMOVE)',
      'currentPlayable = null',
      'session?.release()',
      'mainQueue?.launch { hideNotification(closedNotificationId) }',
    ].map((step) => clear.indexOf(step));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(service.match(/if \(currentPlayable !== playable\) return@launch/g)).toHaveLength(2);
  });
});
