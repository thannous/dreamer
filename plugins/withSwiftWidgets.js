// Keep the extension identity and the App Group of existing installations. Only
// the app links the Expo module that publishes timelines and starts activities.
const fs = require('node:fs');
const path = require('node:path');
const plist = require('@expo/plist').default;
const { withXcodeProject } = require('expo/config-plugins');

const TARGET = 'ExpoWidgetsTarget';
const GROUPS = 'com.apple.security.application-groups';
const sources = [
  'widgets/ios/NoctaliaWidgets.swift',
  'widgets/ios/DreamWidgets.swift',
  'widgets/ios/SleepTimerActivity.swift',
  'modules/noctalia-widgets/ios/LiveActivityAttributes.swift',
];

function configureExtension(config, bundleIdentifier, groupIdentifier) {
  const project = config.modResults;
  const { projectRoot, platformProjectRoot } = config.modRequest;
  const directory = path.join(platformProjectRoot, TARGET);
  const version = config.ios.version ?? config.version;
  const build = config.ios.buildNumber ?? '1';
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'Info.plist'), plist.build({
    NSExtension: { NSExtensionPointIdentifier: 'com.apple.widgetkit-extension' },
    ExpoWidgetsAppGroupIdentifier: groupIdentifier,
    NoctaliaScheme: config.scheme,
    CFBundleShortVersionString: version,
    CFBundleVersion: build,
  }));
  fs.writeFileSync(path.join(directory, `${TARGET}.entitlements`), plist.build({ [GROUPS]: [groupIdentifier] }));

  let target = project.findTargetKey(TARGET);
  if (!target) {
    // node-xcode needs these sections to exist before addTarget can register
    // the app -> extension dependency on a single-target Expo project.
    const objects = project.hash.project.objects;
    objects.PBXTargetDependency ??= {};
    objects.PBXContainerItemProxy ??= {};
    const added = project.addTarget(TARGET, 'app_extension', TARGET, bundleIdentifier);
    target = added.uuid;
    added.pbxNativeTarget.name = TARGET;
    const group = project.addPbxGroup([], TARGET, TARGET);
    project.addToPbxGroup(group.uuid, project.getFirstProject().firstProject.mainGroup);
    project.addBuildPhase([], 'PBXSourcesBuildPhase', 'Sources', target);
    project.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target);
  }
  const group = project.findPBXGroupKey({ name: TARGET });
  for (const source of sources) {
    // Reference the originals so the two processes compile exactly the same
    // ActivityAttributes, and incremental builds pick up edits to Swift views.
    const relative = path.relative(directory, path.join(projectRoot, source));
    if (!project.hasFile(relative)) project.addSourceFile(relative, { target }, group);
  }

  const list = project.pbxNativeTargetSection()[target].buildConfigurationList;
  for (const { value } of project.pbxXCConfigurationList()[list].buildConfigurations) {
    const { buildSettings } = project.pbxXCBuildConfigurationSection()[value];
    Object.assign(buildSettings, {
      PRODUCT_BUNDLE_IDENTIFIER: `"${bundleIdentifier}"`,
      INFOPLIST_FILE: `${TARGET}/Info.plist`,
      CODE_SIGN_ENTITLEMENTS: `${TARGET}/${TARGET}.entitlements`,
      GENERATE_INFOPLIST_FILE: 'YES',
      INFOPLIST_KEY_CFBundleDisplayName: TARGET,
      MARKETING_VERSION: version,
      CURRENT_PROJECT_VERSION: build,
      APPLICATION_EXTENSION_API_ONLY: 'YES',
      IPHONEOS_DEPLOYMENT_TARGET: config.ios.deploymentTarget ?? '16.4',
      TARGETED_DEVICE_FAMILY: '"1,2"',
      SWIFT_VERSION: '5.0',
      ...(config.ios.appleTeamId ? { DEVELOPMENT_TEAM: config.ios.appleTeamId } : {}),
    });
  }
  return config;
}

module.exports = function withSwiftWidgets(config) {
  const { ios } = config;
  if (!ios?.bundleIdentifier || typeof config.scheme !== 'string') {
    throw new Error('Noctalia widgets require an iOS bundle identifier and URL scheme.');
  }
  const bundleIdentifier = `${ios.bundleIdentifier}.${TARGET}`;
  const groupIdentifier = `group.${ios.bundleIdentifier}`;
  ios.infoPlist = {
    ...ios.infoPlist,
    NSSupportsLiveActivities: true,
    NSSupportsLiveActivitiesFrequentUpdates: false,
    ExpoWidgetsAppGroupIdentifier: groupIdentifier,
  };
  ios.entitlements ??= {};
  ios.entitlements[GROUPS] = [...new Set([...(ios.entitlements[GROUPS] ?? []), groupIdentifier])];

  // EAS needs the target before prebuild, when it prepares provisioning profiles.
  config.extra ??= {};
  const eas = config.extra.eas ??= {};
  const build = eas.build ??= {};
  const experimental = build.experimental ??= {};
  const extensions = (experimental.ios ??= {}).appExtensions ??= [];
  const extension = { targetName: TARGET, bundleIdentifier, entitlements: { [GROUPS]: [groupIdentifier] } };
  const existing = extensions.find((entry) => entry.targetName === TARGET);
  if (existing) Object.assign(existing, extension);
  else extensions.push(extension);

  return withXcodeProject(config, (next) => configureExtension(next, bundleIdentifier, groupIdentifier));
};
