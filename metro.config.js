const { getDefaultConfig } = require('expo/metro-config');
const config = getDefaultConfig(__dirname);

// Keep independent reference projects out of the app module graph.
config.resolver.blockList.push(/[\\/]\.audit[\\/]/);
module.exports = config;
