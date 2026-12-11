// Values that must not live in the public repo (the Apple team belongs to the account owner) or that change
// per build come from the environment; everything else is in app.json.
module.exports = ({ config }) => ({
  ...config,
  ios: {
    ...config.ios,
    appleTeamId: process.env.APPLE_TEAM_ID || config.ios.appleTeamId,
    buildNumber: process.env.BUILD_NUMBER || config.ios.buildNumber || '1',
  },
});
