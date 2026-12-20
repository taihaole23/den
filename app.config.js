// Expo reads this file on top of app.json. It changes exactly one thing, and only for the
// website build: it tells the app it lives under /app (den.ericzhong.ca/app).
//
// Why not put baseUrl in app.json? The Expo CLI applies baseUrl to EVERY platform, so the
// phone app would start looking for its files under /app too. Instead the website build
// script (scripts/build-site.mjs) sets DEN_WEB_BASE_URL for its own run only. Never set it
// in eas.json or EAS environment variables. Checked by scripts/test-app-config.mts.

module.exports = ({ config }) => {
  const baseUrl = process.env.DEN_WEB_BASE_URL;
  if (!baseUrl) return config;

  // EAS sets EAS_BUILD=true on its build servers (docs.expo.dev/eas/environment-variables/usage).
  // A phone build with baseUrl would be broken, so refuse loudly instead.
  if (process.env.EAS_BUILD) {
    throw new Error('DEN_WEB_BASE_URL is for the website build only. Remove it from this EAS build.');
  }

  return { ...config, experiments: { ...config.experiments, baseUrl } };
};
