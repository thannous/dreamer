'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const appConfig = require('../app.json');
const {
  applyMainApplicationInstall,
  buildSoftExceptionLoggerSource,
} = require('../plugins/withSoftExceptionLogging');

const BASE_MAIN_APPLICATION = `package com.tanuki75.noctalia

import android.app.Application

class MainApplication : Application(), ReactApplication {

  override fun onCreate() {
    super.onCreate()
    loadReactNative(this)
    ApplicationLifecycleDispatcher.onApplicationCreate(this)
  }
}
`;

// The Android and React Native types the generated logger uses, reduced to
// what it calls, and a harness that stores entries already persisted, then
// raises 10 soft exceptions with 30 frames each and prints what is stored.
const JAVA_STUBS = {
  'android/content/Context.java': `package android.content;
public abstract class Context {
  public static final int MODE_PRIVATE = 0;
  public abstract Context getApplicationContext();
  public abstract SharedPreferences getSharedPreferences(String name, int mode);
}`,
  'android/content/SharedPreferences.java': `package android.content;
public interface SharedPreferences {
  String getString(String key, String defValue);
  Editor edit();
  interface Editor { Editor putString(String key, String value); Editor remove(String key); boolean commit(); void apply(); }
}`,
  'android/util/Log.java': `package android.util;
public final class Log {
  public static int e(String tag, String message) { return 0; }
  public static int e(String tag, String message, Throwable cause) { return 0; }
}`,
  'com/facebook/react/bridge/ReactSoftExceptionLogger.java': `package com.facebook.react.bridge;
public final class ReactSoftExceptionLogger {
  public interface ReactSoftExceptionListener { void logSoftException(String category, Throwable cause); }
  private static final java.util.List<ReactSoftExceptionListener> LISTENERS = new java.util.ArrayList<>();
  public static void addListener(ReactSoftExceptionListener listener) { LISTENERS.add(listener); }
  public static void logSoftException(String category, Throwable cause) {
    for (ReactSoftExceptionListener listener : LISTENERS) listener.logSoftException(category, cause);
  }
}`,
  'Harness.java': `import android.content.Context;
import android.content.SharedPreferences;
import com.facebook.react.bridge.ReactSoftExceptionLogger;
import java.util.HashMap;
import java.util.Map;
public class Harness {
  static final Map<String, String> STORE = new HashMap<>();
  static class Prefs implements SharedPreferences {
    public String getString(String key, String defValue) { return STORE.getOrDefault(key, defValue); }
    public Editor edit() {
      return new Editor() {
        public Editor putString(String key, String value) { STORE.put(key, value); return this; }
        public Editor remove(String key) { STORE.remove(key); return this; }
        public boolean commit() { return true; }
        public void apply() {}
      };
    }
  }
  static class App extends Context {
    public Context getApplicationContext() { return this; }
    public SharedPreferences getSharedPreferences(String name, int mode) { return new Prefs(); }
  }
  public static void main(String[] args) {
    com.example.app.NoctaliaSoftExceptionLogger.install(new App());
    StringBuilder stored = new StringBuilder();
    for (int i = 0; i < 15; i++) stored.append(i == 0 ? "" : "\\u001e").append("stored-").append(i);
    STORE.put("entries", stored.toString());
    for (int i = 0; i < 10; i++) {
      RuntimeException error = new RuntimeException("soft-" + i);
      StackTraceElement[] frames = new StackTraceElement[30];
      for (int f = 0; f < 30; f++) frames[f] = new StackTraceElement("Frame" + f, "run", "Frame.java", f + 1);
      error.setStackTrace(frames);
      ReactSoftExceptionLogger.logSoftException("category-" + i, error);
    }
    System.out.print(STORE.get("entries"));
  }
}`,
};

// Compiles the generated logger with the stubs (the JDK the Android build uses) and runs the harness.
function runGeneratedLogger() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'soft-exception-logger-'));
  try {
    const sources = { ...JAVA_STUBS, 'com/example/app/NoctaliaSoftExceptionLogger.java': buildSoftExceptionLoggerSource('com.example.app') };
    for (const [name, source] of Object.entries(sources)) {
      fs.mkdirSync(path.dirname(path.join(dir, 'src', name)), { recursive: true });
      fs.writeFileSync(path.join(dir, 'src', name), source);
    }
    execFileSync('javac', ['-d', path.join(dir, 'out'), ...Object.keys(sources).map((name) => path.join(dir, 'src', name))], { stdio: 'pipe' });
    return execFileSync('java', ['-cp', path.join(dir, 'out'), 'Harness'], { encoding: 'utf8' });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

describe('withSoftExceptionLogging', () => {
  it('is registered in the Expo config', () => {
    expect(appConfig.expo.plugins).toContain('./plugins/withSoftExceptionLogging');
  });

  describe('applyMainApplicationInstall', () => {
    it('installs the listener before React Native starts', () => {
      const result = applyMainApplicationInstall(BASE_MAIN_APPLICATION);

      const installIndex = result.indexOf('NoctaliaSoftExceptionLogger.install(this)');
      const loadIndex = result.indexOf('loadReactNative(this)');

      expect(installIndex).toBeGreaterThan(-1);
      expect(installIndex).toBeLessThan(loadIndex);
    });

    it('preserves the existing onCreate body', () => {
      const result = applyMainApplicationInstall(BASE_MAIN_APPLICATION);

      expect(result).toContain('super.onCreate()');
      expect(result).toContain('loadReactNative(this)');
      expect(result).toContain('ApplicationLifecycleDispatcher.onApplicationCreate(this)');
    });

    it('keeps the original indentation', () => {
      const result = applyMainApplicationInstall(BASE_MAIN_APPLICATION);

      expect(result).toContain('    NoctaliaSoftExceptionLogger.install(this)');
    });

    it('is idempotent across repeated prebuilds', () => {
      const once = applyMainApplicationInstall(BASE_MAIN_APPLICATION);
      const twice = applyMainApplicationInstall(once);

      expect(twice).toBe(once);
      expect(twice.match(/NoctaliaSoftExceptionLogger\.install\(this\)/g)).toHaveLength(1);
    });

    it('fails loudly when onCreate cannot be found', () => {
      expect(() => applyMainApplicationInstall('class MainApplication : Application()')).toThrow(
        /Unable to locate MainApplication\.onCreate/
      );
    });
  });

  describe('buildSoftExceptionLoggerSource', () => {
    it('emits Java in the application package', () => {
      const source = buildSoftExceptionLoggerSource('com.tanuki75.noctalia');

      expect(source).toContain('package com.tanuki75.noctalia;');
      expect(source).toContain('public final class NoctaliaSoftExceptionLogger');
    });

    it('keeps logging soft exceptions itself', () => {
      // React Native stops logging soft exceptions once any listener is
      // registered, so a listener that does not log would reduce observability.
      const source = buildSoftExceptionLoggerSource('com.tanuki75.noctalia');

      expect(source).toContain('Log.e(TAG, "category=" + category, cause)');
    });

    it('persists synchronously so entries survive an imminent crash', () => {
      const source = buildSoftExceptionLoggerSource('com.tanuki75.noctalia');

      expect(source).toContain('.commit()');
      expect(source).not.toContain('.apply()');
    });

    it('bounds what it retains', () => {
      const records = runGeneratedLogger().split('\u001e');

      // At most 20 records: the oldest stored ones go first.
      expect(records).toHaveLength(20);
      expect(records[0]).toBe('stored-5');
      expect(records[19]).toContain(' category=category-9 java.lang.RuntimeException: soft-9');
      // At most 12 frames per record, then how many were left out.
      expect(records[19].split(' | ').slice(1)).toEqual([
        ...Array.from({ length: 12 }, (_, f) => `Frame${f}.run(Frame.java:${f + 1})`),
        '... 18 more',
      ]);
    }, 60000);

    it('requires an Android package name', () => {
      expect(() => buildSoftExceptionLoggerSource(undefined)).toThrow(
        /requires an Android package name/
      );
    });
  });
});
