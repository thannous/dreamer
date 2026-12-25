'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const plist = require('@expo/plist').default;
const xcode = require('xcode');
const withSwiftWidgets = require('../plugins/withSwiftWidgets');

const TARGET = 'ExpoWidgetsTarget';
const GROUPS = 'com.apple.security.application-groups';

describe('Noctalia WidgetKit extension', () => {
  it.each([
    ['com.tanuki75.noctalia', 'noctalia'],
    ['com.tanuki75.noctalia.qa', 'noctalia-qa'],
  ])('keeps installed widget identities and needs no Expo runtime for %s', async (id, scheme) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'noctalia-widget-'));
    try {
      // Use the single-target iOS project shipped with the pinned Expo version.
      // A relative archive name: GNU tar reads the C: of a Windows path as a remote host.
      const expo = path.dirname(require.resolve('expo/package.json'));
      const pbx = path.join(root, 'project.pbxproj');
      fs.writeFileSync(pbx, execFileSync(
        'tar', ['-xOf', 'template.tgz', 'package/ios/HelloWorld.xcodeproj/project.pbxproj'], { cwd: expo },
      ));
      const config = withSwiftWidgets({
        ios: { bundleIdentifier: id, buildNumber: '41' }, version: '4.3.0', scheme,
      });
      const entitlements = { [GROUPS]: [`group.${id}`] };
      expect(config.ios.entitlements).toMatchObject(entitlements);
      expect(config.ios.infoPlist).toMatchObject({
        NSSupportsLiveActivities: true, ExpoWidgetsAppGroupIdentifier: `group.${id}`,
      });
      expect(config.extra.eas.build.experimental.ios.appExtensions).toEqual([
        { targetName: TARGET, bundleIdentifier: `${id}.${TARGET}`, entitlements },
      ]);

      // A repeated prebuild must not embed another extension or duplicate sources.
      for (let pass = 0; pass < 2; pass++) {
        const project = xcode.project(pbx);
        project.parseSync();
        await config.mods.ios.xcodeproj({
          ...config, modResults: project, modRequest: { platformProjectRoot: root, projectRoot: path.dirname(__dirname) },
        });
        fs.writeFileSync(pbx, project.writeSync());
        const objects = project.hash.project.objects;
        const key = project.findTargetKey(TARGET);
        const phases = objects.PBXNativeTarget[key].buildPhases;
        const source = phases.map(({ value }) => objects.PBXSourcesBuildPhase[value]).find(Boolean);
        const files = source.files.map(({ value }) => objects.PBXFileReference[objects.PBXBuildFile[value].fileRef]);
        expect(files.map(file => path.basename(file.path.replaceAll('"', ''))).sort()).toEqual([
          'DreamWidgets.swift', 'LiveActivityAttributes.swift', 'NoctaliaWidgets.swift', 'SleepTimerActivity.swift',
        ]);
        for (const file of files) {
          const swift = fs.readFileSync(path.resolve(root, TARGET, file.path.replaceAll('"', '')), 'utf8');
          expect(swift).not.toMatch(/import (Expo|React|Hermes)/);
        }
        const embedded = Object.values(objects.PBXCopyFilesBuildPhase).flatMap(phase => phase.files ?? []);
        expect(embedded.filter(file => file.comment.includes(TARGET))).toHaveLength(1);
        expect(project.getFirstTarget().firstTarget.dependencies).toHaveLength(1);
      }
      const read = name => plist.parse(fs.readFileSync(path.join(root, TARGET, name), 'utf8'));
      expect(read(`${TARGET}.entitlements`)).toEqual(entitlements);
      expect(read('Info.plist')).toMatchObject({
        ExpoWidgetsAppGroupIdentifier: `group.${id}`, NoctaliaScheme: scheme,
        CFBundleVersion: '41', CFBundleShortVersionString: '4.3.0',
        NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
      });
    } finally {
      fs.rmSync(root, { force: true, recursive: true });
    }
  });
});
