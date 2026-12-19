const { AndroidConfig, withAppBuildGradle, withMainApplication } = require('expo/config-plugins');

// expo-image 58 passes an Activity to Glide 5's deprecated overload, which
// uses the application manager. Match that scope and wait until all activities
// are hidden so a dialog or a configuration change won't blank the artwork.
const observer = `
    ProcessLifecycleOwner.get().lifecycle.addObserver(object : DefaultLifecycleObserver {
      private var pausedImages: RequestManager? = null

      override fun onStop(owner: LifecycleOwner) {
        val images = Glide.with(applicationContext)
        // Release completed targets before trimming the memory cache and pool.
        // Keep their requests so even screens behind the player can redraw.
        images.pauseAllRequests()
        pausedImages = images
        Glide.get(applicationContext).clearMemory()
      }

      override fun onStart(owner: LifecycleOwner) {
        pausedImages?.resumeRequests()
        pausedImages = null
      }
    })
  `;

module.exports = function withAndroidImageMemory(config) {
  // Already packaged by Expo at runtime. Make it available to Kotlin as well.
  config = withAppBuildGradle(config, (mod) => {
    const gradle = mod.modResults;
    if (!gradle.contents.includes('androidx.lifecycle:lifecycle-process:')) {
      gradle.contents = AndroidConfig.CodeMod.appendContentsInsideDeclarationBlock(
        gradle.contents,
        'dependencies',
        '    implementation("androidx.lifecycle:lifecycle-process:2.9.3")\n'
      );
    }
    return mod;
  });
  return withMainApplication(config, (mod) => {
    const source = mod.modResults;
    if (source.language !== 'kt') throw new Error('Meditation requires a Kotlin MainApplication');
    if (source.contents.includes('private var pausedImages: RequestManager?')) return mod;

    const { addImports, appendContentsInsideDeclarationBlock } = AndroidConfig.CodeMod;
    const contents = addImports(source.contents, [
      'androidx.lifecycle.DefaultLifecycleObserver',
      'androidx.lifecycle.LifecycleOwner',
      'androidx.lifecycle.ProcessLifecycleOwner',
      'com.bumptech.glide.Glide',
      'com.bumptech.glide.RequestManager',
    ], false);
    source.contents = appendContentsInsideDeclarationBlock(contents, 'override fun onCreate', observer);
    return mod;
  });
};
