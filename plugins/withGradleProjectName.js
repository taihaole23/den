// Why this exists: Expo uses the app's name ("den.") as the Android build's
// internal project name too, and Gradle (the Android build tool) refuses names
// that end with a period. This plugin gives Gradle a plain "den" instead.
// The name you see under the app icon still comes from app.json's "name" ("den.").
const { withSettingsGradle } = require('expo/config-plugins');

module.exports = function withGradleProjectName(config, projectName = 'den') {
  return withSettingsGradle(config, (cfg) => {
    cfg.modResults.contents = cfg.modResults.contents.replace(
      /rootProject\.name\s*=\s*(['"]).*?\1/,
      `rootProject.name = '${projectName}'`,
    );
    return cfg;
  });
};
