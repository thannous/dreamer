// Include Swift sources outside the autolinked modules so an update that
// expects a new Siri or WidgetKit contract only reaches compatible binaries.
/** @type {import('expo/fingerprint').Config} */
module.exports = {
  extraSources: [
    { type: 'dir', filePath: 'app-intents', reasons: ['appIntents'] },
    { type: 'dir', filePath: 'widgets/ios', reasons: ['swiftWidgets'] },
  ],
};
