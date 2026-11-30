# ui-directory-picker-native

<!-- study:begin -->
## Scope

This package is the Web GUI's native directory-picking composition: for each of the three `ui-workspace` directory-flow holes it registers a renderless occupant that, when a workspace flow asks for a directory, opens the operating system's own folder chooser on the machine running the Desktop app or the Host, and reports exactly one outcome back to the workspace flow — a picked absolute path, a cancellation, or a failure message. It contributes no rendered chrome of its own (the occupant returns `null`), and it registers only while the current Peer is allowed to call `directoryPicker/pick`, so a denied Peer leaves every hole empty and the workspace trigger surfaces hide themselves. The Node half (`src/index.ts`) is an inert Loader seat with no host behaviour.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` (browser half) | Loader row `@deepseek-ai/dsh-client-ui-directory-picker-native` in a Web profile; `inject = ['slots', 'uiWorkspace', 'remoteAccess']` | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:23` |
| Exported component `NativeDirectoryFlow` | rendered by `ui-workspace` into `conversation.hero.workspace.directoryFlow`, `sidebar.workspaces.directoryFlow`, `workspace.picker.directoryFlow` with `DirectoryFlowOwnerProps` + the injected `pick` | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:25` |
| Injected face `NativeFlowInjected.pick` | `entry.inject().pick()` from a slot entry's inject factory; each rising `open` edge also calls it | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:28` |
| Node plugin `apply` (host half) | same Loader row on the Host side; empty body | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/index.ts:10` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | desktop bridge pick | `pick()` resolves through the preload bridge `__DSH_DIRECTORY_PICKER__.pick()` and `ctx.uiWorkspace.pickDirectory()` is never called | `const pick = desktop === undefined ? () => ctx.uiWorkspace.pickDirectory() : () => desktop.pick()` — **false arm** (`desktop === undefined` is false) | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:27` | Desktop boot where `vendor/dsh-harness/apps/desktop/src/preload-app.ts:104` exposed `__DSH_DIRECTORY_PICKER__` | cross: `apps/desktop` owns the bridge; `vendor/dsh-harness/packages/client/ui-directory-picker-native/tests/desktop-picker.client.spec.tsx:21` asserts the Host is not called |
| `B02` | host chooser pick | `pick()` resolves through `ctx.uiWorkspace.pickDirectory()` → remote `directoryPicker.pick()`; no local dialog | `const pick = desktop === undefined ? () => ctx.uiWorkspace.pickDirectory() : () => desktop.pick()` — **true arm** (`desktop === undefined` is true) | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:27` | ordinary Web (non-Electron) browser page | default; cross: `ui-workspace` owns `pickDirectory` (`vendor/dsh-harness/packages/client/ui-workspace/src/client/navigation.ts:405`) |
| `B03` | access denied, holes left empty | all three directory-flow holes stay unoccupied; the workspace surfaces that read occupancy hide "Add workspace…" and report a disabled shortcut reason | `ctx.remoteAccess.whenAccess('directoryPicker/pick', () =>` — **not-granted answer** | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:32` | a Peer whose access answer for `directoryPicker/pick` is false | cross: `remote-access` owns the answer; the observable is `ui-workspace`'s occupancy hook (`vendor/dsh-harness/packages/client/ui-workspace/src/client/shortcuts.ts:68`) |
| `B04` | access granted, three registrations install | all three holes hold exactly one occupant each, installed as one transactional effect and re-installed after a false→true flip | `ctx.remoteAccess.whenAccess('directoryPicker/pick', () =>` — **granted answer** | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:32` | owner/default Peer with access to `directoryPicker/pick` | default; the three `yield ctx.slots.register(` calls (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:36`) are one generator, so a conflict in any hole rolls all three back |
| `B05` | request withdrawn | `armed` resets, no chooser opens, the occupant keeps rendering `null` | `if (!open) {` | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:47` | owner closes the flow (`open={false}`) before the user answers | re-arms the next request |
| `B06` | already armed, no second chooser | re-renders, `busy` flips, and a replaced injected `pick` identity launch no additional pick | `if (armed.current) return` | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:51` | owner re-renders with `busy` true and a new handler set while the dialog is up | guards both the `[open, pick]` re-run and StrictMode replay |
| `B07` | rising `open` edge runs one pick | exactly one `pick()` promise starts per open request | `}, [open, pick])` — no guard returns early, so the effect body reaches `armed.current = true` and `pick().then(` | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:63` | first render with `open` true | default of the occupant effect |
| `B08` | settlement after unmount discarded | the dead instance calls neither `onPicked`, `onCancel`, nor `onError`; the answer lands nowhere | `if (!alive.current) return` | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:55` | HMR replaces the occupant while the OS dialog is still open | same guard repeated on the rejection arm (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:59`) |
| `B09` | cancellation reported | the owner's `onCancel` runs once and `onPicked` does not | `if (path === null) outcome.current.onCancel(); else outcome.current.onPicked(path)` — **then arm** | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:56` | user dismisses the OS folder dialog | `pick()` resolving `null` is the only cancellation signal |
| `B10` | picked path reported | the owner's `onPicked(path)` runs with the absolute path and `onCancel` does not | `if (path === null) outcome.current.onCancel(); else outcome.current.onPicked(path)` — **else arm** | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:56` | user chooses `/tmp/project` | callback reached through `outcome.current`, so the latest `onPicked` fires |
| `B11` | chooser failure as message | the owner's `onError` receives the error's `message` string | `reason instanceof Error ? reason.message : String(reason)` — **true arm** | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:60` | `pick()` rejects with `new Error('no chooser installed')` | owner shows its retryable error surface; no retry happens here |
| `B12` | chooser failure as stringified value | the owner's `onError` receives `String(reason)` | `reason instanceof Error ? reason.message : String(reason)` — **false arm** | `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:60` | `pick()` rejects with a bare `throw 'denied'` | thrower outside this package's control |

## Selection paths

Registration path — what the Loader row installs:

```mermaid
flowchart TD
  E1(["Loader row @deepseek-ai/dsh-client-ui-directory-picker-native"])
  P1{"desktop === undefined<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:27"}
  B01["B01 desktop bridge pick"]
  B02["B02 host chooser pick (default)"]
  P2{"ctx.remoteAccess.whenAccess('directoryPicker/pick', () =><br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:32"}
  B03["B03 access denied, holes left empty"]
  B04["B04 access granted, three registrations install"]
  E1 --> P1
  P1 -- "false arm" --> B01
  P1 -- "true arm" --> B02
  E1 --> P2
  P2 -- "not granted" --> B03
  P2 -- "granted" --> B04
```

Occupant path — what one rendered `NativeDirectoryFlow` does:

```mermaid
flowchart TD
  E2(["render NativeDirectoryFlow with DirectoryFlowOwnerProps + pick"])
  P3{"if (!open) {<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:47"}
  B05["B05 request withdrawn"]
  P4{"if (armed.current) return<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:51"}
  B06["B06 already armed, no second chooser"]
  B07["B07 rising open edge runs one pick (default)"]
  E3(["pick() resolves"])
  P5{"if (!alive.current) return<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:55"}
  B08["B08 settlement after unmount discarded"]
  P6{"if (path === null) outcome.current.onCancel(); else outcome.current.onPicked(path)<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:56"}
  B09["B09 cancellation reported"]
  B10["B10 picked path reported"]
  E4(["pick() rejects"])
  P8{"if (!alive.current) return<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:59"}
  P7{"reason instanceof Error ? reason.message : String(reason)<br/>vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:60"}
  B11["B11 chooser failure as message"]
  B12["B12 chooser failure as stringified value"]
  E2 --> P3
  P3 -- "true" --> B05
  P3 -- "false" --> P4
  P4 -- "true" --> B06
  P4 -- "false" --> B07
  E3 --> P5
  P5 -- "true: unmounted" --> B08
  P5 -- "false" --> P6
  P6 -- "then arm: path === null" --> B09
  P6 -- "else arm: path !== null" --> B10
  E4 --> P8
  P8 -- "true: unmounted" --> B08
  P8 -- "false" --> P7
  P7 -- "true arm: instanceof Error" --> B11
  P7 -- "false arm: not an Error" --> B12
```

## Invariants and traps

- The pick function is chosen once per `apply`, not per pick: `desktop` is read from `globalThis` at plugin apply time and closed over (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:24-28`). A preload bridge installed after apply is not picked up.
- The three registrations are one atomic effect. A generator inside nested `ctx.slots.inject()` yields each registration (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/index.ts:35`); a conflict in any hole disposes the earlier ones, so a failure leaves no partial mix of holes occupied — asserted at `vendor/dsh-harness/packages/client/ui-directory-picker-native/tests/client-flow.client.spec.tsx:140`.
- A hole is `kind: 'single'` (`vendor/dsh-harness/packages/client/ui-workspace/src/client/contract/slots.ts:141`), so mounting this row twice fails loud with `already has a registration` rather than deduplicating — asserted at `vendor/dsh-harness/packages/client/ui-directory-picker-native/tests/client-flow.client.spec.tsx:92`.
- Settlements read callbacks through the `outcome` ref refreshed on every render (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:31`); capturing `props` in the effect closure would deliver the answer to the handlers captured when the chooser opened.
- `alive` starts `true` (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:39`) and is re-armed in the setup body specifically so StrictMode's development replay does not discard the real settlement (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:43`).
- Unmount discards the settlement permanently, not just the callbacks: the wire carries no per-request abort, so the OS dialog survives until answered and the replacement instance re-arms under the still-open request (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:40-45`). This is a documented limitation, not a bug to "fix" by adding an abort (`vendor/dsh-harness/packages/client/ui-directory-picker-native/README.md:80`).
- The occupant renders nothing in every state — `return null` is unconditional (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:64`); any visible chrome belongs to the owner or to the OS dialog, and product copy must not appear here.
- `busy` is accepted in `DirectoryFlowOwnerProps` but unused by this occupant (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/client/flow.ts:26` destructures only `open` and `pick`): there is no commit affordance to disable, since the dialog is the OS's.
- The Node half must stay empty. Removing `apply` from `vendor/dsh-harness/packages/client/ui-directory-picker-native/src/index.ts` drops the row from the host roster even though the browser half would still load (`vendor/dsh-harness/packages/client/ui-directory-picker-native/src/index.ts:10`).

## Verify

```
pnpm run test:gui -- --filter @deepseek-ai/dsh-client-ui-directory-picker-native
pnpm exec vitest run vendor/dsh-harness/packages/client/ui-directory-picker-native/tests/client-flow.client.spec.tsx
```

The second command alone covers the pick selection arms (B01/B02), the access gate and registration rollback (B03/B04), the rising-edge / unmount / outcome arms (B05–B12); `vendor/dsh-harness/packages/client/ui-directory-picker-native/tests/desktop-picker.client.spec.tsx` covers the composed row through production client boot.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The OS chooser backend it delegates to is a sibling package, `vendor/dsh-harness/packages/host/directory-picker-native/`, and the slot declarations plus occupancy hooks it fills are owned by `vendor/dsh-harness/packages/client/ui-workspace/`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-directory-picker-native`
<!-- study:end -->
