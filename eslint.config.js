// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'supabase/functions/**'], // functions run on Supabase (Deno), not in the app
  },
  {
    // Helper scripts run with Node on your PC (e.g. `node scripts/icons/make.js`), not in the app,
    // so Node's built-in names exist there. Still linted; ESLint just knows where they run.
    files: ['scripts/**/*.js'],
    languageOptions: {
      sourceType: 'commonjs',
      globals: { require: 'readonly', module: 'writable', __dirname: 'readonly', __filename: 'readonly', process: 'readonly' },
    },
  },
]);
