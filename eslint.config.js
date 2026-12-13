// https://docs.expo.dev/guides/using-eslint/
// oxlint runs first (`npm run lint`); eslint-plugin-oxlint turns off the ESLint rules oxlint already covers,
// so ESLint only does what oxlint can't (Expo config, React Compiler checks).
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const oxlint = require('eslint-plugin-oxlint');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  ...oxlint.buildFromOxlintConfigFile('./.oxlintrc.json'),
]);
