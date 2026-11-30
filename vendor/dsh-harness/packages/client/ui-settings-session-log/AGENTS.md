# @deepseek-ai/dsh-client-ui-settings-session-log

<!-- study:begin -->
## Scope

The Web-side General-settings control for the Host `session-log-deepseek` plugin's `enabled` field. A caller
(any deployment that composes this package into the Web profile) gets one row above the version number in
**Settings → General** whose switch displays the *accepted* Host value and writes each toggle immediately, plus a
shell-overlay toast that reports the write outcome after Settings is closed. When the Host does not serve the
`session-log-deepseek` settings namespace, the row is absent and no state is published; the package's Node half is
an inert stub so the Loader can mount it in either face.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Browser plugin `apply(ctx)` | Loader mounts `@deepseek-ai/dsh-client-ui-settings-session-log/client` (`dsh.client.inject` = `slots`, `locale`, `configForms`) | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:25` |
| Host half `apply()` | Loader mounts the package root `.` export (`lib/index.js`) | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/index.ts:4` |
| General-settings row `UploadRow` | rendered into slot `settings.general.item` (id `session-log-deepseek`, `order: 90`) | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:26` |
| Shell overlay `UploadToast` | rendered into slot `shell.overlay` (id `session-log-upload-toast`) | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:45` |
| `UploadPreference.setEnabled(enabled)` | called by the row's injected `setEnabled` on every toggle | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:30` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | row served | the `settings.general.item` contribution is registered, so a General-settings row exists | `namespaces.some(namespace => served.has(namespace))` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:312`) | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:312` | Host `settings.describe` lists ns `session-log-deepseek` → `slots.entries('settings.general.item')` has length 1 (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/apply.client.spec.ts:37`) | cross: `@deepseek-ai/dsh-client-ui-settings` owns the served predicate; this unit registers inside it at `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:36` |
| `B02` | row absent | no row is rendered; the settings page shows no upload preference | `!watched && off !== undefined` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:314`) | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:314` | `settings.describe` returns `namespaces: []` → row count 0 (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/apply.client.spec.ts:53`) | cross: same owner; default path of the row entry point — a deployment without the Host plugin shows no trace |
| `B03` | switch on/off state | switch `aria-checked` follows the Host value: `true` renders on, `false`/absent renders off | `upload.value?.enabled === true` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:34` | Host value `{ enabled: true }` → `aria-checked="true"` (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/upload.client.spec.tsx:41`) | no optimistic flip: the switch never shows the requested value while the write is pending |
| `B04` | switch disabled | the control is rendered disabled and a click performs no write | `busy \|\| upload.status !== 'ready' \|\| !upload.writable` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:35` | `writable: false` (read-only client) → `disabled` present and `set` never called (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/upload.client.spec.tsx:75`) | three causes collapse into one visual state: pending write, form not ready, read-only Host |
| `B05` | toggle writes immediately | an enabled switch change calls the writer; no client-side confirmation step | `void setEnabled(enabled)` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:36` | click a ready, writable switch showing `true` → `form.set('enabled', false)` | default path of the row entry point: when `B04` does not disable the control, every change is written |
| `B06` | concurrent write dropped | a second toggle while a write is in flight performs no additional `form.set` | `this.state.getSnapshot().busy` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:31` | two toggles before the first promise settles → `set` called once (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/upload.client.spec.tsx:64`) | guard, not a queue: the dropped intent is never retried |
| `B07` | write outcome | `saved` renders "Preference saved" with the success tone; refusal renders "Could not save preference" with the default tone | `accepted ? 'saved' : 'failed'` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:41` | `form.set` resolves `true` → saved toast; resolves `false` → failed toast | one decision, two observable outcomes; `state.sequence++` on the same line group makes the toast re-show |
| `B08` | transport failure | same failed notice as a refusal; the accepted Host value stays displayed, no error text | `catch (_error)` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:36` | `form.set` rejects `Error('Disconnected')` → failed toast, switch still `aria-checked="true"` (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/upload.client.spec.tsx:54`) | failure class is erased on purpose: the caller cannot distinguish refusal from a dropped connection |
| `B09` | no notice | the overlay renders nothing, so the shell stays clear | `state.notice === null` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:47` | fresh plugin mount, no write yet → `shell.overlay` contribution renders `null` | default path of the toast entry point |
| `B10` | toast tone | `saved` gets `tone: 'success'`, `failed` gets the default (error) tone | `state.notice === 'saved'` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:49` | notice `saved` → green toast; notice `failed` → default Tone | the spread adds the prop only on the success arm, so `failed` inherits `Toast`'s own default |
| `B11` | notice dismissed | the toast unmounts and the overlay is empty again | `state.notice = null` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:48` | toast `onDone` fires → snapshot `notice` is `null` (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/apply.client.spec.ts:49`) | also survives the row unmounting, which is why `mutation.state` lives on the preference, not the component |
| `B12` | Host half is a no-op | loading the `.` export registers nothing and throws nothing | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-settings-session-log/src/index.ts:4` | `hostApply()` in a Node test process → no throw (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/apply.client.spec.ts:13`) | default path of the Host entry point; the browser work all lives behind `./client` |

## Selection paths

```mermaid
flowchart TD
  E1(["./client apply(ctx)"])
  E2(["package root apply()"])
  E3(["switch toggle"])
  E4(["toast render"])
  E5(["toast onDone"])

  P1{"namespaces.some(namespace => served.has(namespace))<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:312"}
  P2{"!watched && off !== undefined<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:314"}
  S1{"row registered<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:36"}
  P4{"busy || upload.status !== 'ready' || !upload.writable<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:35"}
  P3{"upload.value?.enabled === true<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:34"}
  P6{"this.state.getSnapshot().busy<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:31"}
  S3{"write begins<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:32"}
  P8{"catch (_error)<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:36"}
  P7{"accepted ? 'saved' : 'failed'<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:41"}
  P9{"state.notice === null<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:47"}
  S2{"toast rendered<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:48"}
  P10{"state.notice === 'saved'<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:49"}
  P11{"state.notice = null<br/>vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:48"}

  B01["B01 row served"]
  B02["B02 row absent"]
  B03["B03 switch on/off state"]
  B04["B04 switch disabled"]
  B05["B05 toggle writes immediately"]
  B06["B06 concurrent write dropped"]
  B07["B07 write outcome"]
  B08["B08 transport failure"]
  B09["B09 no notice"]
  B10["B10 toast tone"]
  B11["B11 notice dismissed"]
  B12["B12 Host half is a no-op"]

  E1 --> P1
  P1 -- "yes" --> S1
  P1 -- "no" --> P2
  P2 --> B02
  S1 --> B01
  S1 --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P3
  P3 --> B03

  E2 --> B12

  E3 --> P6
  P6 -- "busy" --> B06
  P6 -- "idle" --> S3
  S3 --> B05
  S3 --> P8
  P8 -- "throws" --> B08
  P8 -- "resolves" --> P7
  P7 --> B07

  E4 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> S2
  S2 --> P10
  P10 --> B10

  E5 --> P11
  P11 --> B11
```

## Invariants and traps

- **The accepted Host value is the only checked source.** `checked={upload.value?.enabled === true}`
  (`vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:34`) means a pending or
  refused write never flips the switch; the test asserts `aria-checked` stays `true` after a refusal
  (`vendor/dsh-harness/packages/client/ui-settings-session-log/tests/upload.client.spec.tsx:54`). Adding an
  optimistic local state here silently changes what a refusal looks like.
- **`busy` must be cleared on both the success and the throw path.** The guard at
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:31` drops every later write while it is set, and only the
  single `state.update` at
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:39` clears it — a
  second `catch` that returns early would wedge the switch disabled forever.
- **`notice` is reset to `null` when a write begins**, not when it ends
  (`vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/upload-preference.ts:32`), so a stale
  toast cannot outlive the write that replaces it.
- **`state.sequence++` drives the toast identity.** `key={state.sequence}` at
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:48` remounts the toast on
  every settled write, which is what makes a second save visible while an earlier toast is fading. Remove the
  increment and later notices become invisible — not enforced anywhere else.
- **One form, one preference, shared by both contributions.** `ctx.configForms.get` is called once
  (`vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:29`) and the same `face` closure
  is injected into the row and the toast (`vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:37`,
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:39`); that shared snapshot is what lets the toast report a
  write started from a row that has since unmounted.
- **`session-log-deepseek` is a cross-package identity, not a local label.** It is both the `configForms` namespace
  (`vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:27`) and the Host plugin's `name` (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:42`).
  Renaming it makes `whileServed` watch a namespace nobody serves, and the row vanishes with no error.
- **Host default `true` versus a missing delivered value.** The Host declares
  `enabled: z.boolean().default(true)` (`vendor/dsh-harness/packages/session/session-log-deepseek/src/index.ts:60`),
  but `upload.value?.enabled === true` renders off when the served document carries no `enabled` field. A namespace
  served with an empty value object therefore shows upload *disabled* while the Host would upload — not enforced by
  any line here.
- **The overlay contribution is registered outside the served watch**
  (`vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:38` versus
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:36`), so the toast exists even in deployments that never
  serve the namespace; it is invisible only because no write can start
  without the row (`B02`).
- **All eight dictionaries are registered eagerly** at
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/index.ts:28` under namespace
  `settings.sessionLog`; `t(state.notice)` at
  `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/UploadRow.tsx:48` indexes them by the notice key, so a new notice variant
  needs a key in every dictionary or the toast falls back to the raw key.

## Verify

```
pnpm --filter @deepseek-ai/dsh-client-ui-settings-session-log exec vitest run tests/apply.client.spec.ts tests/upload.client.spec.tsx
pnpm --filter @deepseek-ai/dsh-client-ui-settings-session-log bundle
pnpm run test:gui
```

## Nested package roots

None — no nested `package.json` exists. `vendor/dsh-harness/packages/client/ui-settings-session-log/src/client/`
is this package's browser build face (own bundle entry `lib/client.js` via the `./client` export,
`tsdown.config.ts`), not a separate unit; its entry points are the rows above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-settings-session-log`
<!-- study:end -->
