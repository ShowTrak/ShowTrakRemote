// Metro configuration.
//
// The SDK is consumed from a sibling checkout during development
// (`file:../ShowTrakServer-SDK-TS`), which npm installs as a symlink. Metro will
// not watch files outside the project root unless told to, so an edit to the SDK
// would otherwise appear to do nothing until the cache was cleared by hand.
//
// This block is development-only scaffolding: once the SDK is consumed from npm
// it can go, and the app is unaffected either way.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const ProjectRoot = __dirname;
const SdkRoot = path.resolve(ProjectRoot, '..', 'ShowTrakServer-SDK-TS');

const config = getDefaultConfig(ProjectRoot);

config.watchFolders = [...(config.watchFolders || []), SdkRoot];

// The SDK ships ESM behind an `exports` map. Recent Metro honours package
// exports, but the flag is cheap insurance against a resolution that silently
// falls back to `main` and drags in a stale build.
config.resolver.unstable_enablePackageExports = true;

module.exports = config;
