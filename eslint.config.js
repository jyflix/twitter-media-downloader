// https://docs.expo.dev/guides/using-eslint/
// ESLint runs Expo's rules (React hooks and the React Compiler's checks); Biome does formatting and the rest.
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'dist-web/*', '.expo/*', 'coverage/*', 'playwright-report/*', 'test-results/*', 'android/*', 'ios/*'],
  },
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/ui/entering-view.tsx'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'JSXOpeningElement[name.object.name="Animated"] > JSXAttribute[name.name="entering"]',
          message: 'Use EnteringView from @/ui: on a busy Android phone an Animated.View with an entrance can stay invisible.',
        },
      ],
    },
  },
]);
