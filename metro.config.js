// Metro configuration.
//
// `@showtrak/server-sdk` comes from npm. To work on the SDK alongside the app,
// link a local checkout over it (`npm install ../ShowTrakServer-SDK-TS
// --no-save --legacy-peer-deps`); npm installs it as a symlink. Metro does not
// watch files outside the project root unless told to, so an edit to a linked
// SDK would otherwise appear to do nothing until the cache was cleared by hand.
const fs = require('node:fs');
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const ProjectRoot = __dirname;

const config = getDefaultConfig(ProjectRoot);

const SdkRoot = LinkedSdkRoot();
if (SdkRoot) config.watchFolders = [...(config.watchFolders || []), SdkRoot];

// The SDK ships ESM behind an `exports` map. Recent Metro honours package
// exports, but the flag is cheap insurance against a resolution that silently
// falls back to `main` and drags in a stale build.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;

// The SDK's real folder when it is linked from outside the project, else null.
function LinkedSdkRoot() {
  try {
    const Real = fs.realpathSync(path.join(ProjectRoot, 'node_modules', '@showtrak', 'server-sdk'));
    const Relative = path.relative(ProjectRoot, Real);
    return Relative.startsWith('..') || path.isAbsolute(Relative) ? Real : null;
  } catch {
    return null;
  }
}
