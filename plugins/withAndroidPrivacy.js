const { withAndroidManifest } = require('expo/config-plugins');

/**
 * Ensures local financial SQLite databases are never backed up to cloud
 * via Android Auto Backup.
 */
function withAndroidPrivacy(config) {
  return withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app && app.$) {
      app.$['android:allowBackup'] = 'false';
    }
    return mod;
  });
}

module.exports = withAndroidPrivacy;
