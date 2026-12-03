# Developing ShowTrak Remote

The technical reference for building and working on ShowTrak Remote. For what it does and how to get it, see the [README](README.md) or [showtrak.co.uk](https://showtrak.co.uk).

Cross-platform (iOS + Android) remote control app for [ShowTrak Server][showtrak].

Discover ShowTrak installs on the local network, pair with the workspace PIN, and
run the show from a phone - live client status, scripts, Wake-on-LAN, identify,
show/edit mode, and workspace management.

Built with React Native + Expo in TypeScript, on top of the
[`@showtrak/server-sdk`][sdk] so the control logic lives in exactly one place.

## Running it

The app uses native modules (mDNS discovery, Keychain/Keystore, camera), so
**Expo Go will not work** - it needs a development build. That is the normal path
for anything with native dependencies, not a workaround.

```bash
npm install --legacy-peer-deps
npx expo prebuild            # generates ios/ and android/
npm run ios                  # or: npm run android
```

For subsequent runs, just start the bundler:

```bash
npm start
```

### Why `--legacy-peer-deps`

The Expo 57 dependency tree carries a `react-dom` peer conflict of its own
(`react@19.2.3` against a transitive `react-dom` wanting `19.2.8`). It predates
this app and blocks every install without the flag. CI passes it for the same
reason.

### Working on the SDK alongside the app

`@showtrak/server-sdk` comes from npm. To try unreleased SDK changes, build a
sibling checkout and link it over the npm copy:

```sh
(cd ../ShowTrakServer-SDK-TS && npm run build)
npm install ../ShowTrakServer-SDK-TS --no-save --legacy-peer-deps
```

`metro.config.js` adds a linked SDK's folder to Metro's watch list, so an edit to
the SDK is picked up without a cache clear. `npm install --legacy-peer-deps`
puts the npm copy back.

## Trying it without a server

Tap **Explore demo workspace** on the first screen. It runs the entire app -
status grid, groups, scripts, show controls - against a canned workspace with no
network behind it.

It exists for two reasons that want the same thing: App Review cannot reach a
ShowTrak server on a private LAN, and neither can a simulator.

## Connecting to a real server

The server needs a build that includes device pairing on the `/sdk` control API,
with:

- **SDK Control API** enabled - Settings › SDK / Integration API
- **Allow ShowTrak Remote Pairing** enabled - same section

Pairing then asks for the **workspace PIN**: the same 4-digit code the Web UI
uses, under Settings › Web UI. Workspaces without password protection pair with
no PIN at all.

Paired devices appear under **Settings › Paired Devices** on the server, where
they can be revoked individually or all at once. Revoking disconnects the device
immediately, not just at its next reconnect.

### If discovery finds nothing

Discovery uses mDNS, which fails quietly in several ordinary situations:

- **iOS** shows a Local Network permission prompt on first launch. If it was
  denied, browsing returns nothing forever, with no error - check Settings.
- **Android emulators** are NAT'd away from the host's network and will never
  discover anything.
- **Venue networks** frequently block multicast, split VLANs, or isolate clients.

**Enter address manually** is always available on the first screen, and is the
expected path on any of the above.

## Layout

```
app/                    expo-router screens
  index.tsx             discovery, history, manual entry, demo
  pair.tsx              PIN keypad and every pairing failure state
  (connected)/          once a session is live
    (tabs)/             Home, Clients and Show
    client/[slug].tsx   one client in full
    groups.tsx          groups and tags
src/
  lib/                  discovery, stored history, demo controller, wording
  state/                session lifecycle and the React bindings
  ui/                   theme (the ShowTrak Portal app's, light and dark),
                        shared components, status rows and tiles
```

State deliberately lives in the SDK rather than a store: it already caches every
entity and emits change events, and `src/state/hooks.ts` reads it through
`useSyncExternalStore`. A second copy would be a second version of the truth on a
screen whose whole job is to say whether a machine is alive.

## Development

```bash
npm run typecheck
npm run lint
npm test          # pure logic only - the repo runs no jsdom, by choice
npm run format
```

## Status

Working end to end against a real server: discovery, PIN pairing, token
reconnect, live status, scripts, Wake-on-LAN, identify, mode and alert control,
group management.

See [PLAN.md](./PLAN.md) for the full implementation plan and what remains.

## Licence

AGPL-3.0-only. See [LICENSE](./LICENSE).

The [ShowTrak Server SDK][sdk] this app is built on is MIT-licensed separately, so
other integrations can use it freely.

[showtrak]: https://showtrak.co.uk
[sdk]: https://www.npmjs.com/package/@showtrak/server-sdk
