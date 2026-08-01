# ShowTrak Remote

Cross-platform (iOS + Android) remote control app for [ShowTrak Server][showtrak].

Discover ShowTrak installs on the local network, pair with the workspace PIN, and
run the show from a phone — client status at a glance, scripts, Wake-on-LAN,
show/edit mode, and full workspace management.

Built with React Native + Expo in TypeScript, on top of the published
[`@showtrak/server-sdk`][sdk] so the control logic lives in exactly one place.

> **Status: planning.** No application code yet. See [PLAN.md](./PLAN.md) for the
> full implementation plan, the server- and SDK-side prerequisites, and the
> phased delivery schedule.

## Licence

AGPL-3.0-only. See [LICENSE](./LICENSE).

The [ShowTrak Server SDK][sdk] this app is built on is MIT-licensed separately, so
other integrations can use it freely.

[showtrak]: https://showtrak.co.uk
[sdk]: https://www.npmjs.com/package/@showtrak/server-sdk
