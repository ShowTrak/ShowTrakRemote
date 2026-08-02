# ShowTrak Remote — Implementation Plan

A single-codebase iOS + Android remote for ShowTrak Server, built on the existing
`@showtrak/server-sdk` so control logic is never implemented twice.

This document is the working plan. It is expected to be edited as decisions land,
and deleted once the work is done (same convention as the server's old
`REFACTOR_PLAN.md`).

**All open decisions were settled on 2026-08-01 — see §13.** Nothing in this plan
is waiting on an answer.

**Progress:** phases 0a, 0b, 1, 2 and 3 are done and verified end to end against
a real server. Phase 4 (management screens beyond groups), phase 5 (polish) and
phase 6 (store builds) remain — see §12.

---

## 1. Scope

### In scope for v1

The app is a **full remote**: everything the Web UI can do from a browser, done
properly from a phone.

**Show-time — live state and actions.** Already covered by `ControlService` on the
`/sdk` namespace, so no new server command surface is needed:

| Area        | Capability                                                                 |
| ----------- | -------------------------------------------------------------------------- |
| Discovery   | mDNS browse for ShowTrak servers on the LAN, plus manual `host:port` entry |
| Pairing     | Workspace PIN, no PIN when protection is off, or QR shortcut               |
| History     | Remember paired servers and reconnect in one tap                           |
| Status      | Live client / monitor / dummy / FreeKiosk grid, group and tag roll-ups     |
| Scripts     | Run a script on a client, group, tag, or everything                        |
| Events      | Trigger integrated events on client / group / tag / all                    |
| Wake-on-LAN | Wake a client, group, tag, or everything                                   |
| Mode        | Enter show mode, enter edit mode, toggle                                   |
| Alerts      | Alerts on / off / toggle                                                   |
| Show        | Save show                                                                  |
| Identify    | Flash the identify overlay on a client _(small server addition — §5.5)_    |

**Management — mutations.** These live behind the `/ui` IPC bridge today and are
not reachable from `/sdk` at all. Phase 0b builds that bridge (§6):

| Area          | Capability                                                                                    |
| ------------- | --------------------------------------------------------------------------------------------- |
| Client detail | Telemetry, USB / application / display history, critical-entity marking                       |
| Clients       | Rename, regroup, adopt, unadopt, replace, MAC address management                              |
| Groups        | Create, rename, delete, reorder, full-width, keybind, slug                                    |
| Monitoring    | Create / edit / delete monitoring targets, dummy clients, FreeKiosk terminals; run checks now |
| FreeKiosk     | Send commands, capture screenshot / camera                                                    |
| Alerts        | Create / edit / delete / enable alert rules                                                   |
| Unassigned    | Create unassigned client slots                                                                |

Every management action is gated exactly as the Web UI gates it: **EDIT mode is
the master switch**, then a per-category permission (§6.3).

### Explicitly out of scope for v1

- **Server shutdown** — `ControlService.Shutdown()` exists, but shutting down the
  show server from a pocket is a footgun. Deliberately not surfaced.
- **Settings editing.** The server's settings surface includes secrets (the SDK
  API key, the workspace PIN) and desktop-only concerns. A phone must not be able
  to read or rewrite them. The `/ui` bridge already excludes settings channels for
  the same reason; Remote inherits that exclusion.
- **Script authoring.** Running scripts, yes. Writing them, no — that is a
  desk-and-keyboard job.
- **Remote (off-LAN) access.** LAN only. No relay, no tunnel, no cloud.

---

## 2. The core problem this plan solves

The server exposes two remote surfaces, and **they do not share authentication or
capability**:

|                                   | `/sdk` ([sdk-namespace.ts])                                      | `/ui` ([webui-namespace.ts])                                  |
| --------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------- |
| Auth                              | API key — 24 random bytes, auto-generated, 48 hex chars          | 4-digit PIN, optional via `WEBUI_PASSWORD_PROTECTION_ENABLED` |
| Session model                     | none; key presented on every handshake                           | in-memory token, **lost on server restart**                   |
| Surface                           | `ControlService` — WOL, scripts, events, alerts, mode, save show | the full renderer IPC bridge, deny-by-default allowlisted     |
| Covered by `@showtrak/server-sdk` | yes                                                              | no                                                            |

The requirement is "connect with the workspace PIN, or no PIN if it isn't set
up", and the app needs the _management_ surface that only `/ui` has. Two bad
options present themselves, and the plan takes neither:

- **Build the app against `/ui`.** It has the PIN and the management channels —
  but it is a generic string-keyed transport designed to carry the _existing
  renderer_. A native app would hand-reimplement every channel with no help from
  the SDK, and every future integration would repeat that work.
- **Reimplement management inside `ControlService`.** Typed and clean, but it
  creates a _second_ code path to the same database writes, parallel to the
  desktop IPC handlers that are currently the single authority. That is a drift
  and correctness risk, not just extra work.

**Resolution: bring both the PIN and the management bridge to `/sdk`, reusing the
server's existing machinery rather than duplicating it.** Phase 0a adds PIN
pairing; Phase 0b gives `/sdk` an RPC channel that dispatches through the _same_
`HandlerRegistry` the desktop and Web UI already use, behind the _same_
deny-by-default capability engine — extracted into one shared module so the two
surfaces cannot drift apart. The SDK then wraps every allowed channel in a typed
method, so no consumer ever touches a magic string.

One protocol. One authority for mutations. One capability engine.

[sdk-namespace.ts]: ../ShowTrakServer/src/Modules/Server/sdk-namespace.ts
[webui-namespace.ts]: ../ShowTrakServer/src/Modules/Server/webui-namespace.ts

---

## 3. Stack decision

**React Native + Expo (prebuild / custom dev client), TypeScript.**

### Why

The single hard requirement — reuse `@showtrak/server-sdk` — eliminates most of
the field before performance or ergonomics are even considered.

| Option                           | Verdict    | Reasoning                                                                                                                                                                                                                                                                                                       |
| -------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **React Native + Expo**          | **Chosen** | Only stack that runs the existing TS SDK _unchanged_ while giving first-class native modules for the two things this app cannot exist without: mDNS and Keychain/Keystore. Mature tooling (EAS Build, EAS Update, Expo Router).                                                                                 |
| Capacitor + Ionic                | Runner-up  | TS reuse is perfect and it could reuse the existing Web UI CSS almost literally. Rejected because it is a WebView (gesture/scroll feel matters for a show-critical remote), and the mDNS plugin ecosystem is markedly thinner than RN's. Reconsider only if "wrap the existing Web UI" becomes the actual goal. |
| Flutter                          | Rejected   | Technically excellent, but Dart. The SDK, protocol types, constants and status-colour helpers would all need a hand-maintained second implementation, forever. That recurring cost is the single largest line item in the project and it is avoidable.                                                          |
| .NET MAUI / Kotlin Multiplatform | Rejected   | Same language problem, weaker ecosystem for this app shape.                                                                                                                                                                                                                                                     |
| Two native apps                  | Rejected   | Fails the one-codebase requirement outright.                                                                                                                                                                                                                                                                    |

### SDK portability — verified

`@showtrak/server-sdk` is portable to React Native as-is:

- **No Node built-ins.** `src/client.ts`, `src/constants.ts` and `src/protocol.ts`
  reference no `fs`, `crypto`, `Buffer`, `process`, or `node:` imports.
- **One runtime dependency**, `socket.io-client`, which runs on Hermes over React
  Native's WebSocket implementation.
- Ships ESM with bundled type declarations.

One integration note: the package uses the `exports` field. Recent React Native
enables package-exports resolution in Metro by default; if the installed version
does not, set `config.resolver.unstable_enablePackageExports = true` in
`metro.config.js`. **Validate this on day one of Phase 2** — it is a five-minute
check that de-risks the whole stack choice.

### Consequence: no Expo Go

mDNS requires a native module, so the project runs on `expo prebuild` plus a
custom dev client, built with EAS. This is the normal professional path — but do
not plan any workflow, demo, or onboarding step around Expo Go.

### Libraries

| Concern            | Choice                    | Note                                                                                                |
| ------------------ | ------------------------- | --------------------------------------------------------------------------------------------------- |
| Navigation         | `expo-router`             | File-based, typed routes                                                                            |
| Discovery          | `react-native-zeroconf`   | Wraps `NSNetServiceBrowser` (iOS) and `NsdManager`/jmDNS (Android)                                  |
| Secret storage     | `expo-secure-store`       | Keychain / Android Keystore — device tokens only                                                    |
| Non-secret storage | `react-native-mmkv`       | Connection history, preferences                                                                     |
| Screen wake        | `expo-keep-awake`         | On while connected during a show                                                                    |
| Haptics            | `expo-haptics`            | Confirmation feedback backstage                                                                     |
| QR scan            | `expo-camera`             | Pairing shortcut (§5.4)                                                                             |
| Forms              | `react-hook-form` + `zod` | Management screens are form-heavy; validate client-side against the same shapes the server enforces |
| Transport          | `@showtrak/server-sdk`    | From npm; never vendored or forked                                                                  |

Pin the Expo SDK version in `package.json` and record it here once chosen; Expo
minor upgrades occasionally move native config plugin APIs.

---

## 4. Engineering standards

App Review rejects apps that read as machine-generated filler — thin wrappers,
placeholder screens, dead UI, boilerplate that does nothing. Beyond review, this
is show-critical software that an operator will trust in a live room. Both point
the same way, and the standard is the one already set by the server and SDK repos.

**Comments explain _why_, never _what_.** The server codebase is the reference:

> ```ts
> // The API key is a 192-bit random secret (24 random bytes), so this is NOT a
> // brute-force defence — that keyspace is far out of reach. It is a deliberately
> // GENEROUS abuse backstop: it only stops a broken or hostile client from
> // hammering the handshake indefinitely.
> ```

That comment records a decision and its reasoning. It could not be regenerated
from the code below it, and it stops the next person "fixing" a threshold that
was chosen on purpose. Every non-obvious constant, every deliberate asymmetry,
every workaround for a platform bug gets one of these. A comment restating the
line under it gets deleted.

Specifically:

- **No narration.** `// set the state` above `setState(...)` is noise.
- **Record the trap.** When a platform forces an odd shape — `NsdManager`'s OEM
  flakiness, iOS suspending sockets in the background, the multicast lock — say so
  where the workaround lives, with enough detail that it reads as lived experience
  rather than folklore.
- **Name the constraint on constants.** Timeouts, retry counts, throttle
  thresholds and window sizes each need a sentence on what they were chosen
  against.
- **Empty catch blocks carry a reason**, matching the server's
  `/* intentional: … */` convention.
- **British spelling in prose and identifiers** (`Colour`), matching the SDK.

**Code, not scaffolding.** No screen ships that does not do something real. No
component exists "for later". No commented-out alternatives left in the tree. If
a capability is deferred, it is absent from the UI entirely rather than present
and inert — inert UI is both a review flag and a live-show hazard.

**Every error path is handled and visible.** Discovery finding nothing, permission
denied, PIN wrong, token revoked, edit mode required, category forbidden, server
gone mid-command — each has a designed state with a real explanation and a real
next action. Generic "Something went wrong" is not acceptable in any of them.
This matters more with management in scope: a mutation that silently fails is
worse than one that never ran.

**Match the house conventions**: `PascalCase` exported functions and manager
objects as the server uses, strict TypeScript with no `any` escape hatches, and
the Prettier config carried over verbatim.

**Review gate before submission**: read the whole diff as a stranger would. Any
file that reads as generated gets rewritten before it is committed, not after
review bounces it.

---

## 5. Phase 0a — Pairing (ShowTrakServer)

### 5.1 PIN pairing on the `/sdk` namespace

Extend the handshake middleware in [sdk-namespace.ts] to accept three mutually
exclusive auth shapes:

```ts
auth: { apiKey: '…' }                             // existing — unchanged, Companion et al
auth: { pin: '1234', deviceName: "Tom's iPhone" } // new — pairing request
auth: { deviceToken: '…' }                        // new — an already-paired device
```

Behaviour for the pairing request:

1. If `SDK_API_ENABLED` is false → refuse, as today.
2. Read `WEBUI_PASSWORD_PROTECTION_ENABLED`.
   - **Off** → pairing succeeds with no PIN. Mirrors the existing `!Cfg.RequireAuth`
     branch in the Web UI login handler.
   - **On** → compare the presented PIN against `WEBUI_PASSWORD` using the
     existing `PasscodeMatches` constant-time helper.
3. Apply the existing per-IP throttle. The PIN is a 10,000-key space, so the
   throttle here is a genuine brute-force defence, not the generous abuse
   backstop the API key path uses. **Use the Web UI thresholds (10 failures /
   60s window / 5min lockout), not the SDK API key ones (100 failures).** Getting
   this wrong turns a 4-digit PIN into a 15-minute offline crack.
4. On success, mint a device token: 32 random bytes, hex. Store its **SHA-256
   hash**, never the token itself. Return the plaintext token once, in the
   handshake acknowledgement.

Behaviour for a `deviceToken` handshake: hash, look up, constant-time compare,
update `LastSeenAt`, admit. Unknown or revoked token → refuse with a
distinguishable error so the app can drop the stored token and re-prompt for the
PIN rather than silently retrying forever.

**Why the PIN reuses `WEBUI_PASSWORD` rather than getting its own setting:** the
user-facing concept is "the workspace PIN". Two PINs to keep straight is worse
than one, and the operator already knows where this one lives. Document in the
setting's description that it now covers Remote as well as the Web UI.

### 5.2 Persisted device tokens

A new DB table, following the existing `Schema.push({ Name, SQL })` pattern in
[schema.ts] with a new repository beside the others in `src/Modules/DB/repositories/`:

```sql
CREATE TABLE IF NOT EXISTS `RemoteDevices` (
    DeviceID    TEXT PRIMARY KEY,   -- uuid
    TokenHash   TEXT NOT NULL,      -- sha256 hex of the device token
    DeviceName  TEXT,               -- operator-readable, from the pairing request
    Platform    TEXT,               -- 'ios' | 'android'
    PairedAt    BIGINT(11) NOT NULL,
    LastSeenAt  BIGINT(11)
);
```

**Persisted, not the in-memory Web UI session model.** The `/ui` namespace keeps
sessions in a `Map` that is cleared on restart. That is fine for a browser tab; it
is wrong here. The server gets restarted between shows and occasionally during
one, and making an operator re-type a PIN because the desk rebooted mid-show is
precisely the failure mode this app exists to avoid.

Sanitise `DeviceName` on ingest — length cap and strip control characters. It is
attacker-controlled text that will be rendered in a settings list.

### 5.3 Paired-devices settings pane

List of `DeviceName` / `Platform` / paired / last seen, with a per-row **Revoke**
and a **Revoke all**. Revoking must eject any live socket holding that token, not
just block future handshakes — a stolen phone that is already connected is exactly
the case this button exists for.

New setting `SDK_ALLOW_REMOTE_PAIRING` (boolean, default true) so an operator can
disable phone pairing entirely without disabling the SDK API that Companion
depends on.

### 5.4 QR pairing

Render a QR code in the paired-devices settings pane encoding
`{ host, port, pairingCode }`, where `pairingCode` is **single-use and short-lived
(60s)**, held in memory only. No new dependency: the server already carries a
dependency-free QR generator (`UI/js/app/lib/qr-svg.ts`) behind the Web UI
address modal. The app scans it and exchanges the code for a device
token by the same path as a PIN.

PIN entry stays the primary, always-available route. QR exists because typing an
address and a PIN on a phone in a dark wing is slow and error-prone, and because a
short-lived one-time code is a _stronger_ secret than a 4-digit PIN — it removes
the brute-force surface entirely for anyone who can see the screen.

Build it in Phase 0a rather than retrofitting: the code-exchange path is cheaper
to design alongside the token mint than to graft on afterwards.

### 5.5 `ControlService.Identify`

`IdentifyClient` / `StopIdentifyingClient` currently exist only on the `/ui`
channel allowlist. "Flash the screen on the machine I am standing next to" is
_the_ phone-in-hand use case, so add `Identify(slug)` / `StopIdentify(slug)` to
`ControlService` and wire `identify.client` / `identify.stop` into the `/sdk`
`DispatchCommand` switch.

### 5.6 Enrich the Bonjour TXT record

[Bonjour/index.ts] publishes service type `_showtrak._tcp`, subtype
`showtrakv3server`, name `"<Hostname> - ShowTrak Server V3"`, TXT
`{ Version, ServerIdentity }`.

Add to the TXT payload:

| Key           | Value                          | Why                                                                |
| ------------- | ------------------------------ | ------------------------------------------------------------------ |
| `name`        | friendly workspace / host name | So the list shows something better than a parsed service name      |
| `pinRequired` | `'1'` / `'0'`                  | The list can say "PIN required" _before_ the user taps             |
| `sdkEnabled`  | `'1'` / `'0'`                  | Grey out servers that will refuse, instead of failing at handshake |
| `pairing`     | `'1'` / `'0'`                  | Reflects `SDK_ALLOW_REMOTE_PAIRING`                                |

Keep TXT small — mDNS records are size-constrained and these are advisory hints,
never authorisation. The server still enforces everything at the handshake.

### 5.7 Tests

- Pairing with PIN protection **off** succeeds with no PIN.
- Pairing with PIN protection **on** succeeds with the right PIN, fails with the wrong one.
- Wrong-PIN attempts trip the Web-UI-grade throttle at the expected threshold.
- A QR pairing code works exactly once, and expires on schedule.
- A minted token authenticates a subsequent handshake.
- A revoked token is refused **and** its live socket is ejected.
- Tokens survive a simulated restart (i.e. they are read back from the DB).
- The API key path is unchanged (regression guard for Companion).
- TXT payload contains the new keys with correct values for each settings combination.

---

## 6. Phase 0b — Management surface (ShowTrakServer)

The larger half of the server work, and the part that carries real security
weight.

### 6.1 Extract the capability engine

[webui-namespace.ts] currently holds the channel allowlists (`WEB_READ_CHANNELS`,
`WEB_CLIENT_CHANNELS`, `WEB_GROUP_CHANNELS`, `WEB_MONITORING_CHANNELS`,
`WEB_ALERT_CHANNELS`, `WEB_UNASSIGNED_CHANNELS`, `WEB_SCRIPT_CHANNELS`,
`WEB_WOL_CHANNELS`, `WEB_PUSH_CHANNELS`) and the `AuthorizeWebChannel` decision
function.

Move that machinery into a new shared module — `src/Modules/RemoteAccess/` —
parameterised by a surface descriptor:

```ts
interface RemoteSurface {
  Name: 'webui' | 'remote';
  SettingsPrefix: 'WEBUI' | 'REMOTE';
}
```

Both namespaces then consume `AuthorizeChannel(surface, channel)` and a single set
of channel allowlists.

**Why extract rather than copy:** two hand-maintained copies of a security
allowlist is precisely the drift that becomes a vulnerability. Someone adds a
channel to one surface and forgets the other; or removes a dangerous channel from
one and leaves it live on the other. The sets are already `satisfies`-checked
against the IPC registry so a typo fails the build — that guarantee should protect
both surfaces from one definition. Keep the `WEB_*` names as re-exports so the
existing tests and any external reasoning about them keep working.

### 6.2 `rpc` on the `/sdk` namespace

Mirror the `/ui` handler at [webui-namespace.ts:741] — same shape, same
`GetHandler` registry, same deny-by-default posture:

```ts
socket.on('rpc', async (channel, args, ack) => {
  // 1. session must be a PAIRED DEVICE, not an API key (see below)
  // 2. AuthorizeChannel({ Name: 'remote', … }, channel) — deny by default
  // 3. GetHandler(channel) — the same function the desktop calls
  // 4. ack({ result }) or ack({ error: reason })
});
```

**API-key sessions must not get `rpc`.** Companion's API key sits in plaintext in a
Companion config file, and Companion needs exactly the command surface it already
has. Silently widening every existing API key from "fire show actions" to "delete
every group" is an unacceptable privilege escalation for integrations that never
asked for it. `rpc` is available only to device-token sessions. Companion is
unaffected; `ControlService` commands remain available to both.

The `error` reasons must stay distinguishable — `edit_mode_required` and
`forbidden` mean very different things to the operator holding the phone, and the
`/ui` implementation already separates them for exactly that reason.

### 6.3 Remote Permissions settings

A new settings group mirroring `WEBUI_ALLOW_*`:

| Key                                    | Default | Governs                                               |
| -------------------------------------- | ------- | ----------------------------------------------------- |
| `REMOTE_ALLOW_IDENTIFY`                | on      | Identify overlay                                      |
| `REMOTE_ALLOW_REMOTE_SCRIPT_EXECUTION` | off     | Running scripts / triggering events                   |
| `REMOTE_ALLOW_WOL`                     | on      | Wake-on-LAN (also needs global `SYSTEM_ALLOW_WOL`)    |
| `REMOTE_ALLOW_CLIENT_MANAGEMENT`       | on      | Client mutations                                      |
| `REMOTE_ALLOW_GROUP_MANAGEMENT`        | on      | Group mutations                                       |
| `REMOTE_ALLOW_MONITORING_MANAGEMENT`   | on      | Monitoring / dummy / FreeKiosk mutations              |
| `REMOTE_ALLOW_ALERT_MANAGEMENT`        | on      | Alert rule mutations                                  |
| `REMOTE_ALLOW_UNASSIGNED_CLIENTS`      | on      | Unassigned slot creation (also needs the global flag) |

**Defaults match `WEBUI_ALLOW_*` exactly** — management categories on, script
execution off. One rule for both remote surfaces is easier to hold in your head
than two, and a divergence would have to be re-explained every time someone
compared the two settings panes.

The residual risk this accepts is real and worth naming, because it is what the
mitigations are sized against: a paired phone leaves the building in someone's
pocket and stays paired indefinitely, where a browser session sits on a machine
already inside the show network and dies on restart. Three things carry that
weight instead of a conservative default — pairing requires the workspace PIN,
EDIT mode gates every category, and revocation ejects a live socket rather than
merely blocking the next handshake (§5.3). If a house wants a tighter posture,
the per-category toggles are right there, and per-device permissions are the
designed next step (§13).

**EDIT mode remains the master gate** for every management category, exactly as
the Web UI enforces it. Edit mode is authoritative on the desktop and every remote
surface merely mirrors it; the per-category toggles further restrict, never widen.

### 6.4 Grow the `/sdk` read and push surface

`SDK_PUSH_ALLOWLIST` today carries the client/monitor/dummy/kiosk lists, scripts,
tags, mode, alert actions, executions and notify. Management screens need more —
add the remaining non-desktop-only channels from `WEB_PUSH_CHANNELS`
(`SetDevicesPendingAdoption`, `SetFullAlertRuleList`, `USBDeviceAdded`,
`USBDeviceRemoved`, `SetOSCList`, …).

Deliberately still excluded, matching the Web UI: desktop-only channels (menu
actions, show-file, fullscreen, native/app updates, network discovery) and
**anything carrying settings**, since settings contain the SDK API key and the
workspace PIN.

Reads (`GetClient`, `GetClientHistory`, `GetAllMonitoringTargets`, …) come free
once `rpc` is in place — they are the `WEB_READ_CHANNELS` set, allowed for any
authenticated session with no further gate.

### 6.5 Tests

Security tests carry the weight here; write them first.

- Every channel **not** on an allowlist is refused, for both surfaces.
- Each management category is refused when its permission is off, and when the
  server is not in EDIT mode — with the correct, distinguishable reason each time.
- **An API-key session is refused `rpc` entirely**, while still being allowed
  every `ControlService` command (the Companion regression guard).
- A device-token session with all permissions off can still read and still run
  `ControlService` commands.
- The extracted capability engine returns identical decisions to the old
  `AuthorizeWebChannel` for every channel in the registry — a table-driven
  equivalence test, so the refactor is provably behaviour-preserving.
- No settings channel is reachable from either surface.

---

## 7. Phase 1 — SDK changes (ShowTrakServer-SDK-TS)

Two releases, so pairing can ship and be exercised before the much larger
management API lands.

### 7.1 Release 1.2.0 — pairing and control

```ts
// Exchange a PIN (or a QR pairing code, or nothing when protection is off)
// for a device token.
const { deviceToken } = await ShowTrakControlClient.pair({
  host: '192.168.1.50',
  port: 3000, // optional, defaults to DEFAULT_SERVER_PORT
  pin: '1234', // or pairingCode: '…' from a scanned QR
  deviceName: "Tom's iPhone",
  platform: 'ios',
});

client.connect({ host, port, deviceToken });
```

`ConnectOptions.apiKey` must stop being unconditionally required in the type —
model it as a union so exactly one of `apiKey` / `deviceToken` is supplied. The
`connect()` docs and README need the same treatment.

**Typed pairing errors.** The app shows a different screen for each, so they
cannot all collapse into a generic `error` string. Export a discriminated union:

| Condition                            | App response                                   |
| ------------------------------------ | ---------------------------------------------- |
| `invalid_pin`                        | Shake the keypad, let them retry               |
| `rate_limited` (with `retryAfterMs`) | Show a countdown                               |
| `code_expired`                       | Ask them to refresh the QR on the server       |
| `pairing_disabled`                   | Explain, point at server settings              |
| `sdk_disabled`                       | Explain, point at server settings              |
| `token_revoked`                      | **Drop the stored token**, return to PIN entry |
| `unreachable`                        | Offer manual entry / retry                     |

**Discovery types.** The SDK cannot do mDNS itself (no portable implementation
across Node, RN and the browser), but it should own the shape and the parsing so
every integration agrees:

```ts
export interface DiscoveredServer {
  identity: string; // ServerIdentity token — the stable primary key
  name: string;
  host: string;
  port: number;
  version: string;
  pinRequired: boolean;
  sdkEnabled: boolean;
  pairingEnabled: boolean;
}

export function ParseServiceTxt(txt: Record<string, unknown> /* … */): DiscoveredServer | null;
```

Also export the service constants (`_showtrak._tcp`, subtype `showtrakv3server`)
so the app never hardcodes them. Note `constants.ts` is a deliberate
hand-maintained mirror of the server's values — these additions inherit that
contract and the sync note applies.

Plus `identify(slug)` / `stopIdentify(slug)`, matching §5.5.

### 7.2 Release 1.3.0 — management API

Wrap every allowed `rpc` channel in a typed method, grouped into namespaces so
the surface stays navigable as it grows:

```ts
client.clients.get(slug);
client.clients.update(slug, { Nickname, GroupID });
client.clients.history(slug);
client.clients.markUsbCritical(slug, deviceId);
client.groups.create({ Title });
client.groups.setOrder(ids);
client.monitoring.createTarget({ … });
client.freekiosk.command(slug, name);
client.alerts.createRule({ … });
```

Three things this layer owes its consumers:

1. **Types for every payload**, extending `protocol.ts`. This is where the
   hand-maintained-mirror discipline gets its real test — the management shapes
   are far wider than the current view types. Keep to the fields integrations
   actually consume, as `protocol.ts` already does, rather than mirroring every
   internal column.
2. **A `Capabilities` snapshot** — `client.getCapabilities()` returning which
   categories this session may mutate right now, given mode and permissions, so
   the app can _hide_ what is forbidden instead of offering it and failing. The
   Web UI renderer already builds an equivalent object; this is the same idea
   through a typed API.
3. **Structured errors**, not thrown strings — the app must distinguish
   `edit_mode_required` from `forbidden` from `failed` to say anything useful.

The server stays the authority. Client-side capability checks are a UX affordance
and nothing more; every call is re-authorised server-side regardless.

---

## 8. Phases 2–5 — The app (this repo)

### 8.1 Repo scaffolding

- TypeScript strict, `noUncheckedIndexedAccess`
- ESLint flat config (`eslint.config.mjs`) + Prettier (100 cols, single quotes, semi, trailing es5)
- Husky pre-commit
- `.github/workflows/ci.yml` — lint, format:check, typecheck, test. Same shape as
  the server's: `push` + `pull_request`, concurrency group, a timeout well under
  GitHub's 6-hour default.
- Dependabot, respecting the holds recorded for the other repos
- **Licence: AGPL-3.0-only** (decided), matching the server. `LICENSE` is in place.
- Bundle identifier: `io.showtrak.remote` (consistent with `io.showtrak.sdk` on Android)

### 8.2 State model — the SDK _is_ the store

`ShowTrakControlClient` already maintains caches updated by server pushes and
emits `clientsChanged` / `tagsChanged` / `scriptsChanged` / `modeChanged` /
`alertsChanged`. That is precisely a React external store:

```ts
const clients = useSyncExternalStore(
  (cb) => sdk.on('clientsChanged', cb), // on() already returns the unsubscribe fn
  () => sdk.getAllClients()
);
```

**Do not mirror server state into Redux/Zustand/TanStack Query.** A second copy is
pure drift risk and buys nothing — the SDK's reads are already synchronous and
cheap. A small local store (MMKV-backed) handles only what is genuinely the app's:
connection history, preferences, and the active-connection lifecycle.

Two caveats for the hook layer:

- `getAllClients()` must return a referentially stable snapshot between changes,
  or `useSyncExternalStore` will loop. If the SDK rebuilds the array on every
  call, memoise per change-event in the app's store adapter and note it as a
  candidate SDK improvement.
- Detail reads (`clients.history(slug)`) are request/response, not pushed. Those
  _are_ server state with no local cache, so they get a small
  fetch-on-focus + invalidate-on-mutation helper. This is the one place a query
  cache would earn its keep; keep it hand-rolled and tiny rather than pulling in
  a library for a handful of screens.

### 8.3 Screens

```
app/
  (setup)/
    discover.tsx        mDNS list + history + "Enter address manually"
    manual.tsx          host / port entry
    pair.tsx            PIN keypad, or straight through when pinRequired = false
    scan.tsx            QR pairing
  (connected)/
    _layout.tsx         stack; mode pill and stale banner
    index.tsx           status grid + tag filter + selection — the main screen
    client/[slug].tsx   the desktop's Client Info panel
    settings.tsx        mode toggle, alerts, wake all, save show
    groups.tsx          groups + tags, roll-up status                 (edit mode)
    monitoring.tsx      targets, dummies, FreeKiosk terminals             — TODO
    alerts.tsx          rules list, enable / disable                      — TODO
  _layout.tsx           root; connection lifecycle, AppState handling
```

**A stack, not a tab bar** (revised 2026-08-02). The first cut gave Clients,
Groups, Scripts and Show a tab each. Three of those turned out not to be
destinations at all:

- _Scripts_ was a screen for picking a script and then choosing what to run it
  on — the desktop's flow inverted. On the desk you select the machines and then
  pick the verb, which is faster (one gesture covers six machines) and safer (you
  are looking at what you are about to act on when you commit). The app now does
  the same: long-press to start selecting, then **Actions**.
- _Groups_ was already on the workspace, as the sections the grid is built from.
  A second screen listing the same groups was a duplicate view of one model.
  Group management moved behind Settings, where it is used once a season.
- _Show_ was workspace controls, which is a settings screen — somewhere you go
  and come back from, not a peer of the workspace.

That leaves one destination, so there is nothing for a tab bar to switch between,
and everything else is a push with a native back. Disconnecting is the
workspace's own back button, because on a phone that is what back from the root
means.

Visual parity comes free: use `getClientStatusColour()` / `StatusRgb()` and
`COLOUR_PALETTE` from the SDK so tiles and script colours match the desktop
exactly and cannot drift.

### 8.4 Capability-driven UI

Every management affordance is rendered from `client.getCapabilities()`, never
hardcoded. Three states, three different treatments:

| State                 | Treatment                                                                                                        |
| --------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Allowed               | Normal, interactive                                                                                              |
| Blocked by SHOW mode  | Visible but disabled, with a one-tap "Switch to Edit mode" — the operator has the power to fix this, so offer it |
| Blocked by permission | **Absent entirely.** The operator cannot fix it from the phone, so showing a dead control is noise               |

That distinction matters: dead UI is both an App Review flag (§4) and a live-show
annoyance, but hiding a mode-gated control would leave the operator confused about
why the app "can't" do something they know it can.

### 8.5 Connection lifecycle

- **History is keyed on `ServerIdentity`, not IP.** The server already mints a
  stable per-install token in [ServerIdentity/index.ts] and publishes it in TXT.
  DHCP moves IPs between shows; the identity does not. Store
  `{ identity, name, lastHost, lastPort, lastSeenAt }` in MMKV, and the device
  token in SecureStore keyed by identity.
- **Reconnect races two paths**: dial the last-known `host:port` immediately, and
  concurrently start an mDNS browse filtered to that identity. First to succeed
  wins. This makes the common case instant and the moved-IP case automatic.
- **Foreground reconnect.** iOS suspends sockets in the background. Hook
  `AppState`; on transition to `active`, force a reconnect and show a
  "reconnecting — data may be stale" banner. **Never render a stale status grid as
  if it were live** — a confidently wrong "all green" is the worst possible bug in
  this app.
- **Mutations are blocked while disconnected or reconnecting**, not queued. A
  rename that fires ten seconds late against a changed workspace is worse than one
  that never fired. Show-time commands are equally not queued, for the same reason.
- **Keep awake while connected**, released on disconnect/background.

### 8.6 Interaction rules for show use

- Large touch targets, high contrast, dark theme first — this gets used backstage
  in the dark, at speed, one-handed.
- Haptic confirmation on every command dispatch, distinct success/failure.
- **Confirm broad or destructive actions**: `runScriptOnAll`, `triggerEventOnAll`,
  mode changes, and every delete. A phone in a pocket is a different risk profile
  from a mouse.
- Surface `CommandResult.detail` and rpc errors on failure. Silent failure is
  unacceptable during a show.
- Show/edit mode state must be unmissable — a persistent, colour-coded header. It
  now also governs what half the app can do.

### 8.7 Native configuration

**iOS** (`app.json` / config plugin → `Info.plist`):

```
NSBonjourServices              = ["_showtrak._tcp"]
NSLocalNetworkUsageDescription = "ShowTrak Remote finds ShowTrak servers on your network."
NSCameraUsageDescription       = "Scan a pairing code from your ShowTrak server."
NSAppTransportSecurity.NSAllowsLocalNetworking = true
```

- iOS 14+ shows a Local Network permission prompt. **If denied, discovery silently
  returns nothing** — detect this state and explain it with a link to Settings,
  rather than showing an empty list forever.
- `NSAllowsLocalNetworking` is the correctly-scoped ATS exemption. Do **not** use
  `NSAllowsArbitraryLoads`; it is broader than needed and draws App Review
  questions.

**Android** (`AndroidManifest.xml` + network security config):

- `INTERNET`, `ACCESS_NETWORK_STATE`, `CHANGE_WIFI_MULTICAST_STATE`, `CAMERA`
- Acquire a multicast lock while browsing; release when done (battery).
- Cleartext permitted to local subnets via a scoped `network_security_config.xml`,
  not a blanket `usesCleartextTraffic="true"`.
- `NsdManager` is historically unreliable across OEMs; `react-native-zeroconf` can
  use jmDNS instead. Budget real device-testing time here, on more than one handset.

**Manual `host:port` entry is non-negotiable.** Venue networks block multicast,
split VLANs, and run client isolation on guest Wi-Fi. Every serious pro-AV remote
ships a manual path, and this one will be used more often than you would expect.

---

### 8.8 Visual language: mirror the Web UI, with native chrome

**Decided 2026-08-01, after seeing the first build.** The initial pass invented
its own look — flat near-black, generic cards, a summary strip. It is legible,
but it is a *different product* to the one on the desk, and that is the wrong
trade for this app. An operator glancing between the ShowTrak desktop and their
phone should not have to re-learn where anything is.

**The target: the workspace view reads as ShowTrak. The chrome reads as the
platform.**

What must come across from the Web UI, because these are what make it
recognisable at a glance:

| Element | Web UI does | Remote must |
| --- | --- | --- |
| Background | `radial-gradient(circle at 50% 80%, #151232, #0c091c)` — a deep indigo, not black | Match it. It is the single strongest visual signature and the current flat `#101014` throws it away |
| Layout | Clients grouped **under their group**, groups flowing across a column grid | Group the grid. A flat list of every entity loses the structure the operator built the workspace around |
| Group label | Vertical bar down the left of each group (`writing-mode: vertical-rl`) | Keep the vertical label bar — it is unmistakably ShowTrak, and it costs almost no width |
| Tile size | Fixed `220×100` (`244` compact) | Fixed, not stretchy. Uniform tiles are scannable; ragged ones are not |
| Tile content | hostname + version (small) → nickname (bold) → status → IP → live area | Same order. Muscle memory is the whole point |
| Live area | CPU and RAM progress bars when online; degraded warning text when degraded; offline-since counter when offline | Same three states. The offline counter especially — "how long has it been down" is the question being asked |
| Tags | Tag badges replace the hostname line when a client carries any | Same substitution, same fixed tile height either way |

What stays native, because imitating it would be worse than matching it:

- **Navigation** — the tab bar, headers, back gestures and screen transitions
  stay platform-standard. A web-styled nav bar on a phone reads as a website in
  a wrapper, which is exactly the impression to avoid.
- **Controls** — buttons, switches, text fields, alerts, pickers, the pull-to-
  refresh. These should feel like the OS.
- **Sheets and modals** — native presentation, not a CSS overlay.
- **Feedback** — haptics and the system alert, as now.

**Use the real components, not lookalikes.** `@expo/ui/swift-ui` exposes actual
SwiftUI views — `Form`, `Section`, `Toggle`, `Picker`, `LabeledContent`,
`ContextMenu`, `ContentUnavailableView` — and Expo's router exposes the system
header and blur. Where a screen is settings-shaped, it should BE a SwiftUI form,
not a stack of custom views styled to resemble one: hand-rolled furniture is
where an app stops feeling like it belongs on the device, and it is also more
code to maintain than the thing it imitates.

The specific wins taken:

| Surface | Native thing used |
| --- | --- |
| Headers | `headerLargeTitle` + `headerBlurEffect` — large titles that collapse on scroll, content sliding under frosted chrome. The workspace opts out of the large title: a grid needs the height |
| Navigation | A native stack, with the platform's own back gesture and transition |
| Settings screen | A real SwiftUI `Form` with `Section`, system `Toggle` and segmented `Picker` |
| Confirmations | The system alert, as before |

**The transparent-header trap.** `headerTransparent` means content starts at
y = 0, under the status bar. A `ScrollView` fixes itself with
`contentInsetAdjustmentBehavior="automatic"`, but ONLY when it is the scroll view
the navigator can see — anything laid out beside or above it gets no inset and
renders under the clock. The workspace's tag filter hit exactly this. It is now a
`stickyHeaderIndices` row inside the scroll view, which insets correctly and
pins where it is wanted anyway; the fix and the feature are the same change.

**The Client Info panel is a deliberate copy.** Every value in `src/ui/detail.tsx`
and `src/ui/timeline.tsx` is lifted from ShowTrakServer's stylesheet and carries
the selector it came from (`.status-timeline`, `.monitor-status-card`,
`.bg-ghost`, `.progress`). The timeline buckets a fixed hour into sixty blocks
using the desktop's own arithmetic, so a block sits at the same position on both
screens. Anything less than that is not parity — it is a phone-flavoured
interpretation the operator has to translate.

Android keeps the shared components. Jetpack Compose equivalents exist in the
same package, but they are a different API with different affordances, and one
implementation pretending to cover both is how a screen ends up feeling wrong on
both platforms.

**A prerequisite this exposes.** The tile content above needs `IP`, `Vitals`
(CPU/RAM), `LastSeen` and `DegradedWarnings`. The server already serialises all
four onto the `/sdk` wire (`ToPublicClient`), but the SDK's `ClientView` is a
deliberately narrow mirror and does not declare them. Widening it is additive and
carries no server change — but it is SDK work, so it lands as a 1.3.0 release
before the UI can use it.

**Two layouts, not one.** The Web UI switches to a distinct mobile view under
768px, and Remote switches at the same breakpoint for the same reasons — an
operator who has seen the Web UI on their phone has already learned that layout.

| | Tablet and above | Phone (<768px) |
| --- | --- | --- |
| Groups | Vertical label rail beside the tiles | Horizontal header above them |
| Entities | Fixed 220×100 tiles flowing in rows | Full-width compact rows, one per line |
| Tile detail | Hostname, IP, CPU/RAM bars | Name and state only — detail is one tap away |

A column of 100pt cards on a phone means scrolling past four machines to see the
fifth, and the question a phone is held to answer is "is anything wrong", not
"what is the RAM figure on stage-left". The compact row keeps the parts that
answer it: the status colour, the degradation reason, the offline counter.

The one deliberate divergence is height. The Web UI's compact tile is 36px; the
app uses its 48pt touch floor instead, because the browser tile is a mouse target
and this is a thumb target in the dark.

**A tag filter sits above both.** Tags are the operator's own cross-cutting
collections — the one grouping that does not follow the group tree — so a chip
strip pinned to the top of the workspace is the fastest route from a hundred
machines to the four that matter. Counts come from the whole workspace rather
than the filtered view, so they describe the tag rather than the filter. This is
an addition to the Web UI, not a reproduction of it: it earns its place because a
phone screen holds a fraction of what a desk monitor does.

**Not a licence to reimplement Bootstrap.** The goal is that the workspace view
is recognisable, not that the app is a pixel copy. Where the two conflict —
touch targets, safe areas, one-handed reach, the stale banner — the phone wins,
because a 220pt tile designed for a mouse is not the same object as one designed
for a thumb in the dark.

---

## 9. Security model

State it plainly so the trade-offs are deliberate:

- **The server is plain HTTP.** `Server/index.ts` calls `HTTP.createServer()` —
  there is no TLS. Socket.IO traffic, including the PIN during pairing, crosses
  the LAN in cleartext. This is the accepted model for a closed show network and
  matches what the Web UI already does.
- **The PIN is exposed once**, at pairing. Everything afterwards uses a 32-byte
  random device token, so the low-entropy secret is not replayed on every connect.
  QR pairing avoids exposing it at all.
- **Tokens are stored hashed** server-side and in Keychain/Keystore client-side.
- **Brute force is bounded** by the per-IP throttle at Web UI thresholds (§5.1).
- **Revocation is real** — revoking ejects live sockets, not just future handshakes.
- **Management is allowlisted and doubly gated**: only channels on an explicit
  allowlist are reachable at all, and each is gated on EDIT mode plus its
  per-category permission (§6.3). Those permissions default on, matching the Web
  UI, so the load-bearing controls for a lost phone are the PIN at pairing, the
  EDIT-mode gate, and revocation — not the defaults.
- **API keys gain nothing.** `rpc` is device-token-only, so existing integrations
  keep exactly the privileges they were given (§6.2).
- **Settings are unreachable** from either remote surface, so neither the SDK API
  key nor the workspace PIN can be read or rewritten remotely.
- **The server is the only authority.** Client-side capability checks shape the UI;
  every call is re-authorised server-side.
- **Not defended against**: an attacker already on the show LAN with packet
  capture during a PIN pairing. If that matters for a given deployment, the answer
  is TLS on the server, which is a separate and much larger piece of work. QR
  pairing sidesteps it in the meantime.

---

## 10. Testing

| Layer     | Approach                                                                                                                                                                                             |
| --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Server    | Extend existing server tests — the lists in §5.7 and §6.5. The authorisation table and the capability-engine equivalence test are the highest-value tests in the whole project                       |
| SDK       | `node --test`, per repo convention; a fake Socket.IO server exercising pair → token → connect → rpc → revoke                                                                                         |
| App logic | Extract pure logic (TXT parsing, history ranking, reconnect strategy, capability→UI mapping, form validation) into plain modules and unit-test them with no renderer                                 |
| App UI    | **No jsdom.** Same call as the server and client repos — the cost/benefit does not land                                                                                                              |
| Device    | Manual matrix: iOS + Android, mDNS on and blocked, PIN on and off, QR pairing, server restart mid-session, token revoked mid-session, mode flipped to SHOW mid-edit, app backgrounded through a show |

No CI coverage gate, consistent with the other repos.

---

## 11. Distribution

- **EAS Build** for both platforms; **EAS Update** for JS-only OTA fixes (valuable
  when a bug shows up on site).
- **TestFlight** and **Google Play internal/closed testing** first. For a niche
  pro-AV tool, a closed track is likely the long-term home, not a public listing.
- **Demo mode** (decided, built in Phase 5): a canned workspace behind a documented
  toggle so a reviewer can drive the entire UI — including management screens —
  with no server present. Reviewers cannot reach a ShowTrak server, and LAN-only
  apps get rejected as non-functional surprisingly often; a rejection costs about
  a week and delays every resubmission. Build it as a fake SDK client behind the
  same interface, which doubles as a useful development and screenshot harness.

---

## 12. Phases and exit criteria

| Phase     | Repo                  | Work                                                                                                                                                                                      | Done when                                                                                                                                                                                           |
| --------- | --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0a** ✅ | ShowTrakServer        | PIN pairing on `/sdk`; `RemoteDevices` table + repository; paired-devices pane with working revoke; QR pairing codes; `SDK_ALLOW_REMOTE_PAIRING`; `ControlService.Identify`; enriched TXT | A scripted socket.io client pairs by PIN and by QR code, reconnects with the token, survives a restart, and is revoked mid-session. CI green.                                                       |
| **0b** ✅ | ShowTrakServer        | Extract capability engine to `RemoteAccess`; `rpc` on `/sdk`; Remote Permissions settings; grown push/read allowlists                                                                     | The equivalence test proves the refactor changed no Web UI decision; a device token can mutate exactly what its permissions and mode allow, and an API key still cannot use `rpc` at all. CI green. |
| **1**     | ShowTrakServer-SDK-TS | 1.2.0 pairing + discovery types + identify; then 1.3.0 typed management API + `getCapabilities()`                                                                                         | Both flows exercised through the SDK's public API against a fake server. CI green, published.                                                                                                       |
| **2**     | ShowTrakRemote        | Scaffolding + CI; **validate Metro resolves the SDK on day one**; discovery, manual entry, PIN + QR pairing, history, connect; live client grid                                           | A real phone discovers a real server, pairs both ways, and shows a live status grid that updates on server change.                                                                                  |
| **3**     | ShowTrakRemote        | Show-time actions: scripts, events, WOL, identify, mode, alerts, save show; per-client sheet; groups + tags                                                                               | Every show-time capability in §1 is dispatchable and reports success/failure.                                                                                                                       |
| **4**     | ShowTrakRemote        | Management: client edit + detail/history, groups, monitoring, FreeKiosk, alert rules; capability-driven UI                                                                                | Every management capability in §1 works, and each is correctly hidden or disabled per §8.4 across all permission/mode combinations.                                                                 |
| **5**     | ShowTrakRemote        | Foreground reconnect + stale banner, keep-awake, haptics, confirmations, permission-denied states, dark theme parity, demo mode                                                           | Survives the device matrix in §10.                                                                                                                                                                  |
| **6**     | —                     | EAS Build, TestFlight, Play internal                                                                                                                                                      | Installed from a store track on a device that has never had a dev build.                                                                                                                            |

Phases 0a and 0b carry the design and security risk. Phase 4 is the largest by
volume. Phases 2, 3 and 5 are execution.

---

## 13. Decisions

All settled 2026-08-01. Recorded here so the reasoning survives the plan.

| Decision                    | Outcome                                                       |
| --------------------------- | ------------------------------------------------------------- |
| v1 scope                    | **Full management**, not read-and-trigger — hence Phase 0b    |
| Licence                     | **AGPL-3.0-only**, matching the server. `LICENSE` in place    |
| QR pairing                  | **Built in Phase 0a**, alongside PIN entry                    |
| Demo mode                   | **Built in Phase 5**, before submission                       |
| Remote Permissions defaults | **Match `WEBUI_ALLOW_*`** — management on, scripts off (§6.3) |
| Permission scope            | **Per-surface**, mirroring the Web UI model                   |
| `SDK_ALLOW_REMOTE_PAIRING`  | **`true`** — pairing works on a fresh install                 |

**Deferred, not rejected: per-device permissions.** "The ASM's phone may identify
but not delete" is a genuine want in larger houses, and it is the natural answer
if the per-surface defaults ever prove too broad. Deferring it keeps Phase 0b's
capability engine parameterised by _surface_ alone, which is a materially simpler
thing to get right and to test. `RemoteDevices` (§5.2) has room to carry a
permissions column when the time comes, so this stays cheap to add — do not design
it away.

[schema.ts]: ../ShowTrakServer/src/Modules/DB/schema.ts
[Bonjour/index.ts]: ../ShowTrakServer/src/Modules/Bonjour/index.ts
[ServerIdentity/index.ts]: ../ShowTrakServer/src/Modules/ServerIdentity/index.ts
[webui-namespace.ts:741]: ../ShowTrakServer/src/Modules/Server/webui-namespace.ts#L741
