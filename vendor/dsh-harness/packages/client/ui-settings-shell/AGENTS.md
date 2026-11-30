# @deepseek-ai/dsh-client-ui-settings-shell (shell executor settings page)

<!-- study:begin -->
## Scope

This package puts one page on the web client's Plugins page for the limits every shell command the agent runs is
bound by: the foreground command timeout (`timeoutMs`) and the per-stream output cap (`maxOutputBytes`). The page
is not a settings owner — it edits the settings namespace of whichever shell executor entry the Host composed
(`bash-sandbox` off Windows, `pwsh-sandbox` on it) through `ctx.configForms.get`, and disappears entirely from a
deployment that composed neither. Callers are the Plugins page (which renders the `plugins.item` entry it
registers), the renderer (which binds the registration's inject face), and a deployment operator who expects the
card to be absent when there is no local shell executor. The Host half exists only so the Loader has a row to load
the browser half from; it registers no namespace and has no host-side behavior
(`vendor/dsh-harness/packages/client/ui-settings-shell/src/index.ts:9-10`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | Host `cordis.yml` Loader row for `@deepseek-ai/dsh-client-ui-settings-shell` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/index.ts:10` |
| Client plugin `apply` (browser half) | module load with `inject = ['slots', 'locale', 'configForms']` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:43` |
| `ShellCard` component | rendered by the Plugins page as the `plugins.item` entry `shell` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:20` |

The registration's inject face — `{ hooks: { shellCard }, ...actions }` — is produced by
`ShellCardController.inject()` (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/shell-card-controller.ts:61`)
and is the page's only data path; it has no decision of its own.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | page entry, bash form | `plugins.item` gains an entry `{ id: 'shell', order: 40 }` whose label is `t('title')` and whose face projects the `bash-sandbox` form | `ctx.configForms.whileServed([BASH_NS, PWSH_NS], served => ctx.slots.inject('plugins.item', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:50` | Host serves `bash-sandbox` only (POSIX) | cross: `whileServed`'s "any watched namespace served" test is owned by `ui-settings` (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:308-318`); the served set is the Host's `settings.describe` answer |
| `B02` | nothing registered (default) | no `plugins.item` entry, no form, no card anywhere; the Plugins page shows no trace of this package | the describe answer lists neither `bash-sandbox` nor `pwsh-sandbox`, so `whileServed` never runs its callback (`const watched = namespaces.some(namespace => served.has(namespace))`, `vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:312`) | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:50` | deployment whose `settings.describe` answers `namespaces: [agent-loop]` | default of the client half; the entry is withdrawn again when the last watched namespace stops being served (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:314-317`) |
| `B03` | PowerShell form wins | the page's snapshot and save/discard actions come from the `pwsh-sandbox` form; the `bash-sandbox` controller is built but never bound | `served.has(PWSH_NS) ? pwsh : bash` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:51` | Host serves both entries (desktop with both executor rows composed) — the `pwsh-sandbox` form is the page | precedence: `pwsh` wins even when `bash` is served too; the `: bash` arm is `B01` |
| `B04` | registration waits for the slot's declaration | apply before the Plugins page declares `plugins.item` registers nothing yet; the entry still appears once the declaration arrives, with no second apply | `ctx.slots.inject('plugins.item', () => ctx.slots.register({` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:50` | client half activates before the Plugins page's `plugins.item` declaration | cross: `ui-slots` owns waiting, rerun and collapse of the declaration |
| `B05` | summary one-liner | the Plugins row renders exactly the locale `description` copy — no field and no form frame | `if (props.view === 'summary') return t('description')` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:23` | `view: 'summary'` while browsing the Plugins list | copy resolves through the active locale (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:15`) |
| `B06` | full page form (default) | the shared form frame plus the two numeric fields `timeoutMs` and `maxOutputBytes`, Save/Discard wired to the staged form | the render continues past the summary return: `view` is `'page'`, the Plugins page's detail view | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:26` | `view: 'page'` after clicking the Shell card | default of the card; it renders no title of its own — the slot label is the title (`vendor/dsh-harness/packages/client/ui-settings-shell/tests/card.client.spec.tsx:53`) |
| `B07` | controls disabled on a read-only deployment | both fields are `disabled`, Save is inert, and the frame shows the read-only status instead of an editable page | `const disabled = !state.writable` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:24` | Host answers `writable: false` (a read-only settings store) | cross: `writable`, `available`, `invalid`, `saving`, `failed` are published by `ui-settings` / `ui-primitives`; this page only forwards them |
| `B08` | Host half is inert | loading the Host row registers no settings namespace, no generated settings page, no event; only `./client` produces the page | `export function apply(): void {}` | `vendor/dsh-harness/packages/client/ui-settings-shell/src/index.ts:10` | any Host `cordis.yml` row for this package | default and only Host path: no `name`, no `Config`, no default export |

Excluded, because no caller can tell the difference: the unconditional construction of both controllers
(`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:47-48`) — `configForms.get` for an entry
is idempotent per id (`vendor/dsh-harness/packages/client/ui-settings/src/client/config-form.ts:284-292`) and the
faces are only read once served; the `projection()` spread and the per-field `onEdit`/`onReset` forwards
(`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:37-38,50-51`) — staging is decided
in `SettingsFormModel`, and the staged-vs-written distinction is `ui-primitives`' behaviour (the specs assert it at
`vendor/dsh-harness/packages/client/ui-settings-shell/tests/controller.client.spec.ts:59-67`).

## Selection paths

```mermaid
flowchart TD
  E1(["Host Loader row — Host apply()<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/index.ts:10"])
  E2(["client apply(ctx)<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:43"])
  E3(["ShellCard(props)<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:20"])

  P1{"ctx.configForms.whileServed([BASH_NS, PWSH_NS], served => ctx.slots.inject('plugins.item', () => ctx.slots.register<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:50"}
  P2{"ctx.slots.inject('plugins.item', () => ctx.slots.register<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:50"}
  P3{"served.has(PWSH_NS) ? pwsh : bash<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:51"}
  P4{"if (props.view === 'summary') return t('description')<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:23"}
  P5{"const disabled = !state.writable<br/>vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:24"}

  B01["B01 page entry, bash form"]
  B02["B02 nothing registered (default)"]
  B03["B03 PowerShell form wins"]
  B04["B04 registration waits for declaration"]
  B05["B05 summary one-liner"]
  B06["B06 full page form (default)"]
  B07["B07 controls disabled, read-only"]
  B08["B08 Host half inert"]

  E1 --> B08
  E2 --> P1
  P1 -- "neither bash-sandbox nor pwsh-sandbox served" --> B02
  P1 -- "bash-sandbox or pwsh-sandbox served" --> P2
  P2 -- "plugins.item declared" --> P3
  P2 -- "declaration not yet present" --> B04
  P3 -- "served has pwsh-sandbox" --> B03
  P3 -- "otherwise (bash arm)" --> B01
  E3 --> P4
  P4 -- "view is summary" --> B05
  P4 -- "any other view" --> P5
  P5 -- "writable is false" --> B07
  P5 -- "writable is true" --> B06
```

## Invariants and traps

- **Disposal owns both form subscriptions.** The controllers are created once per `apply` and released by the
  effect at `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:49`; the page registration is
  itself an effect (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:50`). Building a controller in a component body or dropping that
  disposer leaks a subscription per remount — this is why the face carries a store, not the controller.
- **`pwsh` beats `bash` when both are served** (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:51`); the code carries no platform test,
  it trusts the composition ("The base bundle composes exactly one shell executor per platform",
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:46`). A deployment that dims one platform's bundle by overlay rather than by composition
  still shows the `pwsh-sandbox` form.
- **The watched keys are profile entry ids, not a literal `shell` namespace**: `BASH_NS = 'bash-sandbox'` /
  `PWSH_NS = 'pwsh-sandbox'` (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/shell-card-controller.ts:10-12`), while README and the Host JSDoc call
  it "the `shell` namespace" (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:5-6`). Renaming an executor entry silently deletes this page
  (B02) rather than failing loud.
- **The edited schema is a subset by design.** `ShellSettings` declares only `timeoutMs` and `maxOutputBytes`
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/shell-card-controller.ts:15-20`), so a field the
  served schema carries that the page does not list — the PowerShell executor's `pwshPath` — never appears on the
  page and never enters a save's ops; the save writes only the staged fields
  (`vendor/dsh-harness/packages/client/ui-settings-shell/tests/controller.client.spec.ts:66`).
- **Entry identity is `id: 'shell'` + `order: 40`** (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:51`): the Plugins page keys the entry
  by that id and sorts by `order`, so a second copy of this package collides on the id instead of listing twice.
- **Copy is locale-owned, all eight dictionaries or none.** `ShellSettingsLocaleKey` (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:6-10`)
  is the key set; `en`/`zh` are typed `Record<ShellSettingsLocaleKey, string>`
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:13`,
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:31`) and the other six close with
  `satisfies Record<keyof typeof en, string>`
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:73`,
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:91`,
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:109`,
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:127`,
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:145`,
  `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:163`), so adding a key breaks
  typecheck until every dictionary has it. The dictionaries are registered as one `ctx.locale.register`
  effect (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:45`); a locale outside these eight is served by the locale plugin's fallback,
  not by this package.
- **The locale namespace constant is `'settings.shell'`** (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:34`) and must match the
  `LocaleNamespaceMap` augmentation (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:26-31`)
  and the `locale: NS` passed at registration
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:51`); the component's
  `PropsLocale<'settings.shell'>` type is what makes a mismatched key a compile error.
- **`hooks.shellCard` becomes the `useShellCard` prop** — the hooks compartment key is the renderer's contract
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/shell-card-controller.ts:34`, consumed at `vendor/dsh-harness/packages/client/ui-settings-shell/src/client/ShellCard.tsx:22`); renaming the key
  renames the prop the renderer binds and breaks the card at render time, not at typecheck of this package.
- **The card draws no title and no save chrome of its own**: the title is the slot label
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/index.ts:51`) and Save/Save-failed/read-only/invalid copy is passed into `SettingsForm` as
  `formLabels(t)` (`vendor/dsh-harness/packages/client/ui-settings-shell/src/client/locales.ts:53-55`); a page that hardcodes any of it violates the client i18n
  gate.
- **Nothing here is state-changing on the Host**: the Host `apply` body is empty
  (`vendor/dsh-harness/packages/client/ui-settings-shell/src/index.ts:10`), so a Cordis profile can load this package with no settings namespace of its own and no
  risk of shadowing the executor's registration.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/ui-settings-shell/tests/apply.client.spec.ts \
  packages/client/ui-settings-shell/tests/card.client.spec.tsx \
  packages/client/ui-settings-shell/tests/controller.client.spec.ts
```

`apply.client.spec.ts` covers B01-B04 and the host half's inertness (served/unserved transitions, pwsh binding,
late slot declaration, teardown); `card.client.spec.tsx` covers B05-B07 (summary copy, page form, read-only
disable); `controller.client.spec.ts` covers the staged edit/reset/discard path over a stubbed form. The package's
own scripts are only `bundle` / `watch` (`vendor/dsh-harness/packages/client/ui-settings-shell/package.json:39-42`);
suites run from the workspace root vitest config.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `tests/` and `locale/` are spec and fixture
data, and `src/css-modules.d.ts` is an ambient declaration with no runtime entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/client/ui-settings-shell`
<!-- study:end -->
