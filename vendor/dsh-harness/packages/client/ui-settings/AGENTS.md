# @deepseek-ai/dsh-client-ui-settings (settings domain base)

<!-- study:begin -->
## Scope

This package gives every web-client feature one way to turn a Host settings namespace into an editable
preference: a namespace-scoped snapshot (`value`, inherited `base`, raw `user`, `revision`, `writable`) with an
ordered, revision-fenced write queue, plus the browser's single `settings.describe` reader that all of those
forms derive from. It renders no interface of its own; it owns the canonical `settings.*` slot-type contract
(shell chrome, pages, header actions, plugins tabs, General rows, onboarding) that registrants fill, and the
`ctx.configForms` / `ctx.settingsSchema` Cordis services cross-plugin code collaborates through because value
imports between client plugins are forbidden
(`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:229-235`). Callers are sibling client
plugins (locale, ui-theme, ui-settings-general/shell/plugins/account, ui-shortcuts, ui-chat) and, through them,
the end user reading a control whose state or enablement this package decided.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` (browser composition) | mounted with `inject = ['remote', 'remote.settings']` | `vendor/dsh-harness/packages/client/ui-settings/src/client/index.ts:36` |
| Host plugin `apply` | Host plugin load; registers the `ui-settings` namespace with `{ auto: false }` | `vendor/dsh-harness/packages/client/ui-settings/src/index.ts:23` |
| `ctx.configForms.get(entryId)` | `ctx.configForms.get('locale')` from a feature plugin | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:284` |
| `ConfigForm.set` / `unset` / `mutate` | `ctx.configForms.get(ns).set('enabled', false)` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:109` |
| `ctx.configForms.whileServed(namespaces, register)` | wraps a settings page registration | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:308` |
| `ctx.configForms.describe()` / `ctx.configForms.developerTools` | cross-namespace read face; shared Coding Tools switch | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:276` |
| Settings slot registrations | `ctx.slots.register('settings.section', …)` typed by `SlotMap` | `vendor/dsh-harness/packages/client/ui-settings/src/client/contract/slots.ts:14` |
| Invalidation events | `settings/document-updated`, `connection/reset` | `vendor/dsh-harness/packages/client/ui-settings/src/client/index.ts:43` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | form before first describe | snapshot stays `status:'loading'`, `value:undefined`, `revision:undefined`, `writable:false`; a feature renders its loading state | `if (mirrored.view === undefined) return` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:184` | `ctx.configForms.get('ui-settings')` in the same tick as client `apply`, before the first `settings.describe` answer | default for `get`: the arm nothing matches |
| `B02` | namespace not served | snapshot becomes `status:'unavailable'` with `writable` still published; a page shows "unavailable" instead of controls | `if (view === undefined) {` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:187` | form for `locale` in a deployment whose Host did not compose the locale plugin | cross: served set owned by Host plugin registration |
| `B03` | custom decoder wins | `value` is whatever the domain decoder returns; `undefined` from it keeps the last accepted value and never flips to `ready` | `if (this.spec.decode !== undefined) return this.spec.decode(view.value)` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:207` | a domain passing `decode: section => section as MyConfig` to narrow past the wire schema | the only per-form decoder hook; `get` never sets it |
| `B04` | non-object section refused | `value` keeps the last accepted section and `status` does not become `ready`; no schema call happens | `if (typeof view.value !== 'object' \|\| view.value === null \|\| Array.isArray(view.value)) return undefined` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:210` | a namespace whose stored section is `null` or `[]`: schemastery would resolve an object default instead of refusing | also reached when the schema envelope cannot be rehydrated (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:214`) |
| `B05` | schema validation outcome | `failure === undefined` publishes `status:'ready'` with the section; otherwise the previous `value` keeps serving | `return failure === undefined ? view.value as T : undefined` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:219` | Host serialized schema says `locale: string`, stored section says `locale: 5` → stays `loading`/last good | the browser-side gate; Host still validates the whole config |
| `B06` | latest write publishes | write resolves `true` and its answered namespace view is folded into the shared mirror, so a sibling scope sees it without a read | `if (generation === this.writeGeneration) {` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:140` | two rapid `set('enabled', …)`; the second settlement publishes, the first only advances the fence | default for an accepted write |
| `B07` | revision fence precedence | the write carries `expectedRevision`, else the last superseded answer's revision, else the mirrored revision; the chosen number is what the Host fences against | `const revision = expectedRevision ?? this.pendingRevision ?? this.getSnapshot().revision` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:133` | a staged editor passing the revision it read before editing, behind an already-queued `set` | a superseded write stores `pendingRevision` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:144`) |
| `B08` | refused write recovers | promise resolves `false` **after** a `mirror.load()` re-read, so the control snaps back to Host state instead of keeping the refused value | `if (!response.ok) {` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:136` | `unset('theme')` refused with a revision conflict: the toggle reverts | recovery only for the latest write (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:152`) |
| `B09` | write after teardown | queued and post-dispose writes resolve `false` without touching the wire; the in-flight mutation is still awaited by `dispose()` | `if (this.disposed) return Promise.resolve(false)` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:170` | plugin disposal while a `set` is queued: caller gets `false`, no orphan RPC | `setEnabled` turns that `false` into a thrown `Error` (`vendor/dsh-harness/packages/client/ui-settings/src/client/developer-tools.ts:35`) |
| `B10` | load during an in-flight read | no second wire read starts; one rerun is queued after the current read settles, so an invalidation mid-read is not lost | `if (this.inFlight !== undefined) {` | `vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:111` | `settings/document-updated` arriving while startup `describe` is still open | at most one pending rerun by design (`vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:76`) |
| `B11` | ensure reads only from idle | an `idle` mirror starts a read; a `ready` mirror (or one with a read running) resolves immediately, so `ensure` never re-fetches a held document | `if (this.getSnapshot().status === 'idle') return this.load()` | `vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:127` | `ctx.configForms.describe().ensure()` called by a second plugin after startup: no RPC | default of `ensure` when an answer is held |
| `B12` | write answer with no held document | the answer is not published as a partial document; an in-flight read is invalidated and reruns so it cannot publish pre-write state | `if (before.view === undefined) return` | `vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:142` | `set()` settling before the first `describe` answer arrives | with a held view the row is replaced or appended (`vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:143-146`) |
| `B13` | refresh failure keeps the held view | no answer yet → `status:'idle'` and `error` set, so `ensure` retries; a held answer → `status:'ready'`, `view` kept, only `error` reports the miss | `status: held.view === undefined ? 'idle' : 'ready',` | `vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:191` | Host restarts: existing panels keep rendering last values, a cold client stays retryable | both arms are one terminal |
| `B14` | page follows served namespaces | `register` runs once any watched namespace is in the mirror and receives the full served set; it is disposed when none is served or the returned disposer runs | `const watched = namespaces.some(namespace => served.has(namespace))` | `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:312` | a page editing `locale` offered by a companion plugin: absent owner ⇒ no page in the Plugins section | default of `whileServed`: nothing registered |
| `B15` | developer tools off until accepted | Host persists `true` for new installs, but every developer feature renders disabled until an accepted schema-resolved value arrives; failed initial reads do not enable them | `enabled: z.boolean().default(true)` | `vendor/dsh-harness/packages/client/ui-settings/src/developer-tools-settings.ts:15` | fresh profile, no stored value: Host default on, browser still shows developer views off | the render-side default is `getSnapshot: () => scope.getSnapshot().value?.enabled ?? false` (`vendor/dsh-harness/packages/client/ui-settings/src/client/developer-tools.ts:16`); Host `apply` also registers with `{ auto: false }` so no generated page appears (`vendor/dsh-harness/packages/client/ui-settings/src/index.ts:24`) |

## Selection paths

```mermaid
flowchart TD
  E1(["client plugin apply<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/index.ts:36"])
  E2(["ctx.configForms.get(ns)<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:284"])
  E3(["ConfigForm.set / unset / mutate<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:109"])
  E4(["mirror load / ensure<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:110"])
  E5(["ctx.configForms.whileServed<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:308"])
  E6(["Host plugin apply — ui-settings namespace<br/>vendor/dsh-harness/packages/client/ui-settings/src/index.ts:23"])

  P1{"if (mirrored.view === undefined) return<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:184"}
  P2{"if (view === undefined) #123;<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:187"}
  P3{"if (this.spec.decode !== undefined) return this.spec.decode(view.value)<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:207"}
  P4{"if (typeof view.value !== 'object' || view.value === null || Array.isArray(view.value)) return undefined<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:210"}
  P5{"return failure === undefined ? view.value as T : undefined<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:219"}
  P6{"if (generation === this.writeGeneration) #123;<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:140"}
  P7{"const revision = expectedRevision ?? this.pendingRevision ?? this.getSnapshot().revision<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:133"}
  P8{"if (!response.ok) #123;<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:136"}
  P9{"if (this.disposed) return Promise.resolve(false)<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:170"}
  P10{"if (this.inFlight !== undefined) #123;<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:111"}
  P11{"if (this.getSnapshot().status === 'idle') return this.load()<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:127"}
  P12{"if (before.view === undefined) return<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:142"}
  P13{"status: held.view === undefined ? 'idle' : 'ready',<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:191"}
  P14{"const watched = namespaces.some(namespace => served.has(namespace))<br/>vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:312"}
  P15{"enabled: z.boolean().default(true)<br/>vendor/dsh-harness/packages/client/ui-settings/src/developer-tools-settings.ts:15"}

  B01["B01 form still loading"]
  B02["B02 namespace unavailable"]
  B03["B03 custom decoder"]
  B04["B04 non-object refused"]
  B05["B05 schema outcome"]
  B06["B06 latest write publishes"]
  B07["B07 revision fence"]
  B08["B08 refused → recovery read"]
  B09["B09 write after teardown"]
  B10["B10 one rerun"]
  B11["B11 ensure idle-only"]
  B12["B12 no partial document"]
  B13["B13 held view survives failure"]
  B14["B14 page follows served set"]
  B15["B15 dev tools off until accepted"]

  E1 --> P1
  E2 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P5
  P5 -- "either arm" --> B05
  E3 --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P7
  P7 -- "fence chosen" --> B07
  P7 -- "write queued" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P12
  P12 -- "no held document" --> B12
  P12 -- "held document" --> P6
  P6 -- "latest" --> B06
  P6 -- "superseded" --> B07
  E4 --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "either arm" --> B11
  E4 --> P13
  P13 -- "either arm" --> B13
  E5 --> P14
  P14 -- "either arm" --> B14
  E6 --> P15
  P15 -- "either arm" --> B15
```

## Invariants and traps

- **Loading is a state, not an absence.** `status:'loading'` is the constructor's published value
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:77-83`) and `derive()` returns early
  while the mirror holds no view (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:184`); a
  feature that renders `value` unconditionally will read `undefined`, not a default.
- **Presence marks the override, not equality.** `user` is the raw stored layer
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form-types.ts:20-26`); an override equal to the
  composition base still counts, so never infer "not overridden" by comparing `value` to `base`.
- **One settlement may publish; the queue tail must stay fulfilled.**
  `this.tail = task.then(() => {}, () => {})` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:177`)
  is what keeps one failed write from stranding later ones; the returned task, not the tail, carries the caller's
  rejection.
- **Recovery belongs to the latest write only.**
  `if (this.disposed || generation !== this.writeGeneration) return`
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:152`): a superseded refusal deliberately
  skips the reload, because the successor's own pre-read fence covers it.
- **A write answer never invents a document.** `acceptView` returns before publishing when no view is held
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:142`), but still bumps `generation`
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:140`) so an in-flight read reruns
  rather than publishing pre-write state.
- **The in-flight slot clears in the same synchronous segment that observes `rerun` false**
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:158-199`, `finally` at `:198`);
  moving it into `.finally()` on the returned promise loses a `load()` landing in that microtask gap.
- **Startup normally costs two `settings.describe` reads** — the initial `ensure()` plus the `connection/reset` that
  fires on first connect (`vendor/dsh-harness/packages/client/ui-settings/src/client/index.ts:43-51`); the in-flight
  fold bounds it to at most one pending read, it does not merge them.
- **The client bundle purity gate forbids cross-plugin value imports**, which is why features must reach transport
  through `ctx.configForms` / `ctx.settingsSchema` rather than importing this package's functions
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:229-235`).
- **Both services must be injected before `apply` runs**: `export const inject = ['remote', 'remote.settings']`
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/index.ts:31`); the forms write through the providing
  fiber (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:242-247`), so consumers do not
  need `remote.settings` in their own `inject`.
- **Slot content is registrant-owned**: the shell has zero copy, so an absent `settings.trigger` / `settings.close`
  contribution yields a button without an accessible name — a broken-composition state, not a styled fallback
  (`vendor/dsh-harness/packages/client/ui-settings/src/client/contract/slots.ts:27-45`).
- **The mirror is the only `settings.describe` reader in the browser**: a second consumer must derive from
  `ctx.configForms.describe()` or `get()`, never call the remote itself, or startup cost and freshness stop being
  properties of one store (`vendor/dsh-harness/packages/client/ui-settings/src/client/settings-mirror.ts:1-9`) —
  not enforced by a gate.
- **This tree is a read-only vendored snapshot**; the citations above point at `vendor/dsh-harness/...` and no
  source line here may be edited in place.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/ui-settings/tests/config-form.client.spec.ts
pnpm vitest run packages/client/ui-settings/tests/settings-mirror.client.spec.ts packages/client/ui-settings/tests/while-served.client.spec.ts
pnpm vitest run packages/client/ui-settings/tests/developer-tools.client.spec.ts packages/client/ui-settings/tests/plugin.client.spec.ts packages/client/ui-settings/tests/config.host.spec.ts
```

The first suite covers B01-B09 (loading, unavailable, invalid/custom decode, write ordering, fence, recovery,
disposal); the second covers B10-B14; the third covers B15 and the Host `{ auto: false }` registration. The
package's own scripts are only `bundle` / `watch`
(`vendor/dsh-harness/packages/client/ui-settings/package.json:37-40`); tests run from the workspace root vitest
config, not from the package.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` and `locale/` are fixtures, not
package roots; `vendor/dsh-harness/packages/client/ui-settings/src/client/contract/slots.ts` is a type-only
contract with no runtime entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings`
<!-- study:end -->
