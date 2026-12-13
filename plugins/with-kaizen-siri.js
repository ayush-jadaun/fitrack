// Adds plugins/KaizenSiri.swift (Siri phrases / App Shortcuts) to the main iOS app target during prebuild.
// App Shortcuts are only discovered from the app bundle's own App Intents metadata, which Xcode extracts from the app
// target's sources, not from CocoaPods modules such as modules/kaizen-bridge.
/* global __dirname */
const fs = require('fs');
const path = require('path');
const { IOSConfig } = require('expo/config-plugins');

module.exports = (config) =>
  IOSConfig.XcodeProjectFile.withBuildSourceFile(config, {
    filePath: 'KaizenSiri.swift',
    contents: fs.readFileSync(path.join(__dirname, 'KaizenSiri.swift'), 'utf8'),
    overwrite: true,
  });
