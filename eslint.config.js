// https://docs.expo.dev/guides/using-eslint/
// ESLint runs Expo's rules (React hooks and the React Compiler's checks); Biome does formatting and the rest.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'dist-web/*', '.work/*', '.expo/*', 'coverage/*', 'playwright-report/*', 'test-results/*', 'android/*', 'ios/*'],
  },
]);
