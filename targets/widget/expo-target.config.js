/** Kaizen home-screen widget (small / medium / large). It renders a generic JSON payload the app writes to the
 *  App Group (modules/kaizen-bridge), so widget content can change through OTA updates without a rebuild. */
/** @type {import('@bacons/apple-targets/app.plugin').ConfigFunction} */
module.exports = (config) => ({
  type: 'widget',
  bundleIdentifier: '.widget',
  colors: { $widgetBackground: '#0B0B0C', $accent: '#C6F432' },
  deploymentTarget: '16.4',
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
});
