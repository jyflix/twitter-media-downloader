const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Each module runs when it's first needed, not all 2,000 of them at every start. React Native's own default does the same,
// Expo's doesn't. The order in which modules run changes with it, so no module may count on another having run before.
config.transformer.getTransformOptions = async () => ({
  transform: { experimentalImportSupport: true, inlineRequires: true },
});

module.exports = config;
