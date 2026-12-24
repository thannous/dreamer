/* global describe, it, expect */
const {
  CLASS_NAME,
  addReminderRestoreService,
  applyMainApplicationInstall,
  buildReminderRestoreJobSource,
} = require('../plugins/withReminderRestoreJob');

const PACKAGE = 'com.tanuki75.noctalia';
const mainApplication = `package ${PACKAGE}

class MainApplication : Application(), ReactApplication {
  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
  }
}
`;

describe('withReminderRestoreJob', () => {
  it('installs before React Native starts and stays idempotent across prebuilds', () => {
    const once = applyMainApplicationInstall(mainApplication);
    expect(once.indexOf(`${CLASS_NAME}.install(this)`)).toBeLessThan(once.indexOf('loadReactNative(this)'));
    expect(applyMainApplicationInstall(once)).toBe(once);
    expect(() => applyMainApplicationInstall('class MainApplication')).toThrow(/onCreate/);
  });

  it('declares one private job service bound by the system only', () => {
    const manifest = { manifest: { application: [{ $: { 'android:name': '.MainApplication' } }] } };
    addReminderRestoreService(addReminderRestoreService(manifest, PACKAGE), PACKAGE);
    expect(manifest.manifest.application[0].service).toEqual([
      {
        $: {
          'android:name': `${PACKAGE}.${CLASS_NAME}`,
          'android:permission': 'android.permission.BIND_JOB_SERVICE',
          'android:exported': 'false',
        },
      },
    ]);
  });

  it('survives a reboot without a boot receiver and re-arms once per boot', () => {
    const source = buildReminderRestoreJobSource(PACKAGE);
    expect(source).toContain('.setPersisted(true)');
    expect(source).toContain('Settings.Global.BOOT_COUNT');
    expect(source).toContain('ExpoSchedulingDelegate(context).setupScheduledNotifications()');
    expect(source).not.toContain('BOOT_COMPLETED');
  });

  it('is started at boot by the receiver of expo-task-manager', () => {
    // Without it, reminders due before the next run of the job would be lost.
    const manifest = require('fs').readFileSync(require.resolve('expo-task-manager/android/src/main/AndroidManifest.xml'), 'utf8');
    expect(manifest).toMatch(/TaskBroadcastReceiver"[\s\S]*android\.intent\.action\.BOOT_COMPLETED[\s\S]*<\/receiver>/);
  });

  it('re-arms again when a force stop dropped the job with the alarms', () => {
    const source = buildReminderRestoreJobSource(PACKAGE);
    expect(source).toContain('restoreOncePerBoot(context, alarmsDropped = ensureScheduled(context))');
    expect(source).toContain('return pending == null');
    expect(source).toContain('if (!alarmsDropped && bootCount != -1');
  });
});
