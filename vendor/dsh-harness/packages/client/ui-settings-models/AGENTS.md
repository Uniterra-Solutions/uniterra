# @deepseek-ai/dsh-client-ui-settings-models

<!-- study:begin -->
## Scope

This package is the browser-side Models settings page plus the two product-onboarding steps that share its modal. A caller gets: a `settings.section` entry (`id: 'models'`, order 10) whose page joins the configurable-provider directory, the settings mirror, and credential state into rows, one editor card at a time, and three extension seats; a durable, versioned welcome notice; a first-run official-DeepSeek key prompt that stands down as soon as any provider can serve requests; and, on the Host half, one page-bootstrap global carrying the onboarding option. The page never owns provider facts: every mutation writes through `remote.settings`/`remote.credentials`, and the visible state is re-read from the next describe (pushed invalidation or post-apply reload).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin `apply` | Loader row `ui-settings-models`: pushes `__DSH_MODELS_ONBOARDING__` into `webserver/index-inject` | `vendor/dsh-harness/packages/client/ui-settings-models/src/index.ts:14` |
| Client plugin `apply` / `settings.section` id `models` | `dsh web` composition; page opens from the settings nav | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:136` |
| `settings.onboarding` id `welcome-notice` (order -100) | onboarding slot, web shells only | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:147` |
| `settings.onboarding` id `deepseek-official` (order 0) | onboarding slot, every shell | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:153` |
| Child slots `settings.models.provider-card` / `.sign-in` / `.footer` | another plugin's `ctx.slots.inject(...)`, keyed by `settingsNs` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/slot-contract.ts:33` |
| Exported pure helpers `joinProviderDirectory`, `providerUsable`, `onboardingReadiness`, `needsSetup`, `apiKeyFailure` | package-internal imports and `./src/*` from same-package tests; not public API | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/store.ts:374` |

The Host half has no conditional: it always publishes one value, so its default path is the client-side fallback recorded as `B01`. The `settings.models.sign-in` seat is dispatched only from the official-DeepSeek step (`DeepSeekOnboardingDialog.tsx:136`), with the shared editor as its fallback, so an unregistered seat still shows the key field.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | bootstrap global absent | an uncomposed Host half is indistinguishable from `credentialOnboarding: true`: the client validates `{}` through the schema and keeps the onboarding step armed | `Config(payload === undefined ? {} : payload)` + `credentialOnboarding: z.boolean().default(true)` (`vendor/dsh-harness/packages/client/ui-settings-models/src/onboarding-config.ts:13`) | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:81` | browser bundle loaded without the `ui-settings-models` Host row, so `__DSH_MODELS_ONBOARDING__` is `undefined` | default; the Host publish is unconditional at `src/index.ts:14-20` |
| `B02` | automatic first-run step armed | the official-DeepSeek step opens with no user gesture (`automatic: true`); when false the same step is registered but stays closed until the shell passes `explicit` | `configured.credentialOnboarding && !('dshDesktop' in globalThis)` with `credentialOnboarding` default `true` (`src/onboarding-config.ts:13`) | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:82` | web GUI, `'dshDesktop' in globalThis === false`, config left at its default → modal opens on first paint | `cross: src/index.ts:19` publishes the config value; config key is the only tunable |
| `B03` | desktop shell has no welcome notice | the preview notice is never registered: no notice modal and no `welcomeNoticeVersion` write on desktop | `!('dshDesktop' in globalThis)` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:147` | desktop app boot → `settings.onboarding` holds only `deepseek-official` | the official step at `:153` is registered unconditionally |
| `B04` | any usable provider ends the step | both first-run surfaces stand down: the dialog completes, and no row renders its setup card even without a key | `if (state.rows.some(providerUsable)) return { kind: 'provider-ready' }` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/store.ts:384` | one configured `hfai` row with a stored key plus an unkeyed `deepseek-official` → no prompt, ordinary row for the official route | most common path; `providerUsable` at `store.ts:341`; a live keyless route counts as usable |
| `B05` | credential missing prompts (default) | the shared modal opens on the official DeepSeek key editor; the app root is inert until the key saves or the user chooses later | `return { kind: 'credential-missing' }` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/store.ts:416` | first run, official row active, `credential.configured === false`, settings and credential both writable | default; earlier gates `store.ts:398`, `:404`, `:410` reject the unreadable/read-only variants first |
| `B06` | step closes without rendering | no modal appears and the whole app stays interactive: the step calls `complete()` and returns `null` for loading, absent adapter, already-usable provider without an explicit request, and every `unavailable` reason | `(!automatic && !explicit) \|\| readiness.kind === 'adapter-absent' \|\| (!explicit && readiness.kind === 'provider-ready') \|\| readiness.kind === 'unavailable'` (spans `DeepSeekOnboardingDialog.tsx:70-73`) | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/DeepSeekOnboardingDialog.tsx:70` | read-only settings provider (`settings-read-only`): user has no provider and is never prompted | precedence: this gate closes before the `switch` at `:79` renders; `adapter-absent` means navigating to Models cannot repair it (`store.ts:389`) |
| `B07` | first-run setup card replaces the row | an unconfigured whole-section provider renders its full editor as its presence on the page; closing it drops the provider back to an ordinary row with a missing-key dot for the rest of the session | `if (needsSetup(row, anyUsable) && !dismissedSetup.has(row.entry.provider))` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/ModelsSection.tsx:434` | fresh page with only `deepseek-official` and no key → setup editor instead of a row; `closeSetup` adds the route to `dismissedSetup` (`:305`) | posture alone: `needsSetup` at `:181` returns false once `anyUsable`, for `deepseek-account`, and for routes with a `settingsPath` |
| `B08` | add affordance hidden or disabled | with a mode offered but nothing addable the button renders disabled; with neither mode offered no button exists at all | `disabled={!state.writable \|\| state.status !== 'ready' \|\| (!catalogEnabled && !customEnabled)}` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/ModelsSection.tsx:701` | read-only settings provider → `+ Add` rendered but disabled; no `llm-pi-ai` namespace and every row already configured → no button (block hidden at `:693`) | `catalogEnabled = addable.length > 0` (`:387`), `customEnabled = protocols.length > 0` (`:389`) |
| `B09` | removal deletes the managed credential first | the confirm dialog names the key it will delete, and the credential is unset before the profile so a second-step failure leaves a retryable row | `if (target.credentialRef !== undefined)` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/ModelsSection.tsx:158` | row whose `apiKeyEnv` equals `deriveKeyRef(provider)` and is writable → `deleteDescriptionWithCredential` copy, `credentials.unset` then `settings.mutate` | `credentialRef` minted at `:201`; confirm action disabled while `deleting` (`:737`, `:744`) |
| `B10` | stale write reported as conflict | the card prints the localized conflict line; any other refusal prints the Host diagnostic verbatim | `code === 'settings/conflict' ? { kind: 'conflict', message } : { kind: 'refused', message }` | `vendor/dsh-harness/packages/client/ui-settings-models/src/client/operations.ts:90` | two windows edit one provider; the second Apply carries a revision the first superseded | rendered at `ProviderEditor.tsx:358` and `CustomProviderCard.tsx:198`; `CustomProviderCard` reuses `committed` (`:204`) so a post-write key retry does not re-mutate |

## Selection paths

The official-DeepSeek step: registration and readiness. `B02`'s true arm (web + config on) and `P3`'s true arm both continue into the same readiness projection at `P4`; the drawing follows the explicit-only arm so `B02` stays a terminal.

```mermaid
flowchart TD
  E1(["client apply(ctx) — settings.onboarding deepseek-official"])
  P1{"payload === undefined ? {} : payload<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:81"}
  B01["B01 bootstrap global absent → schema default"]
  P2{"configured.credentialOnboarding && !('dshDesktop' in globalThis)<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:82"}
  B02["B02 automatic first-run step armed"]
  P3{"!('dshDesktop' in globalThis)<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/index.ts:147"}
  B03["B03 desktop shell has no welcome notice"]
  P4{"if (state.rows.some(providerUsable))<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/store.ts:384"}
  B04["B04 any usable provider ends the step"]
  P6{"(!automatic && !explicit) || readiness.kind === 'adapter-absent' || (!explicit && readiness.kind === 'provider-ready') || readiness.kind === 'unavailable'<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/DeepSeekOnboardingDialog.tsx:70"}
  B06["B06 step closes without rendering"]
  B05["B05 credential missing prompts (default)"]
  E1 --> P1
  P1 -- "undefined" --> B01
  P1 -- "Host-published object" --> P2
  P2 -- "true: armed" --> B02
  P2 -- "false: config off or desktop" --> P3
  P3 -- "false: desktop" --> B03
  P3 -- "true: web" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P6
  P6 -- "true: complete(), render null" --> B06
  P6 -- "false: render the key editor" --> B05
```

The Models section: setup posture, the add affordance, and the two write paths a card can report.

```mermaid
flowchart TD
  E2(["settings.section 'models' — ModelsSection"])
  Q1{"if (needsSetup(row, anyUsable) && !dismissedSetup.has(row.entry.provider))<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/ModelsSection.tsx:434"}
  B07["B07 first-run setup card replaces the row"]
  Q2{"disabled={!state.writable || state.status !== 'ready' || (!catalogEnabled && !customEnabled)}<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/ModelsSection.tsx:701"}
  B08["B08 add affordance hidden or disabled"]
  Q3{"if (target.credentialRef !== undefined)<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/ModelsSection.tsx:158"}
  B09["B09 removal deletes the managed credential first"]
  Q4{"code === 'settings/conflict' ? { kind: 'conflict', message } : { kind: 'refused', message }<br/>vendor/dsh-harness/packages/client/ui-settings-models/src/client/operations.ts:90"}
  B10["B10 stale write reported as conflict"]
  E2 --> Q1
  Q1 -- "yes" --> B07
  Q1 -- "no" --> Q2
  Q2 -- "disabled or hidden" --> B08
  Q2 -- "enabled: add card opens" --> Q3
  Q3 -- "yes: managed key" --> B09
  Q3 -- "no" --> Q4
  Q4 -- "conflict or refused" --> B10
```

## Invariants and traps

- Both onboarding steps portal into `OnboardingModal`, which sets `document.getElementById('root').inert = true` and restores the previous value on unmount (`OnboardingModal.tsx:29-32`). A step that renders but never calls `complete()` therefore blocks every click in the application, which is why `B06` closes rather than rendering an unusable prompt.
- The welcome notice is only finished when the Host holds the exact copy version: `scope.value?.[WELCOME_NOTICE_ACK_FIELD] === WELCOME_NOTICE_VERSION` (`welcome-store.ts:108`, version `2026-09-28.1` in `src/onboarding-copy.ts:11`). Bumping the version re-shows the notice to every user; the acknowledgement is exact equality, not a date compare.
- A refused acknowledgement is judged against the state the write left behind, and reports its own copy (`welcome-store.ts:77-83`); `derive()` ignores scope updates while `saving` (`:94`) so the follow-up read is what decides.
- Pushed invalidations never fetch for an unopened page: `refreshIfLoaded` returns while the store is `idle` (`src/client/index.ts:57-60`), and the first load happens when the section renders (`ModelsSection.tsx:332`). An edit that removes that guard turns every invalidation into a background fetch.
- Latest load wins. `generation` gates publication (`store.ts:237`, `:287`), and `settleLoads` refuses to resolve or reject callers of a superseded read (`store.ts:316`); a superseded rejection is dropped rather than surfaced.
- Credential describe is batched at 64 references per call (`store.ts:279`) and a failed batch only degrades the badge (`store.ts:284-285`) while still setting `credentialError`, which `B05` reads to refuse prompting (`store.ts:398`).
- The provider-card seat is keyed by `ProviderDirectoryEntry.settingsNs`, dispatched on the saved card, the setup card, and the catalog draft card; the hand-declared draft card has no directory row and dispatches nothing until saved (`slot-contract.ts:33`). Without a registrant the area renders nothing.
- Rows are ordered account first, official second, everything else stable (`store.ts:73-75`, `toSorted`), and the `deepseek-account` row is dropped unless `session.modelCatalog()` lists models for it (`store.ts:293`). Its display name is localized at render (`ModelsSection.tsx:250-251`), not in the store.
- Setup-card dismissal is session-local (`dismissedSetup`, `ModelsSection.tsx:270`, `:305`); nothing is written to settings, so a reload restores the setup card.
- The add-card mode switch is locked while either panel has a write or interrogation in flight (`switchLocked`, `ModelsSection.tsx:393`) because switching would orphan the in-flight answer; each mode's panel mounts on first visit and stays mounted, hidden (`mounted`, `:392`).
- `deriveKeyRef` and the API-key charset are client-side twins of Host rules (`apiKey.ts:6-13` mirrors `normalizeApiKey`; `store.ts:126` derives `<ROUTE>_API_KEY`). Keeping them in step is not enforced by any test.
- Gemini's `google-generative-ai` protocol is the one route that cannot authenticate without a key (`protocol-rules.ts:20-22`, used at `ProviderEditor.tsx:289` and `CustomProviderCard.tsx:146`) and only accepts `minimal|low|medium|high` (`protocol-rules.ts:41-43`). The Host schema accepts a wider set, so the form is the only gate.
- `removeProviderProfile` unsets the credential before the profile so a second-step failure leaves a retryable row; both unsets are idempotent (`ModelsSection.tsx:158-170`).

## Verify

From `vendor/dsh-harness`:

```
pnpm vitest run packages/client/ui-settings-models/tests
pnpm run test:gui          # vitest run packages/client packages/host
pnpm run typecheck
```

Package suites that pin the rows above: `tests/readiness.client.spec.ts` (`onboardingReadiness`, `providerUsable`), `tests/onboarding-dialog.client.spec.tsx`, `tests/welcome-notice.client.spec.tsx`, `tests/welcome-store.client.spec.ts`, `tests/store.client.spec.ts`, `tests/provider-form.client.spec.tsx`, `tests/retry-policy.client.spec.tsx`, `tests/model-order.client.spec.tsx`. Rebuild the browser bundle (`pnpm --filter @deepseek-ai/dsh-client-ui-settings-models bundle`) before probing a live `dsh web` server; the registry serves `lib/client.js`, not sources. No command here was run for this study.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/*.json` are dictionary payloads for `settings.models` (`src/client/locales.ts`), and `tests/` is not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only <base> HEAD -- vendor/dsh-harness/packages/client/ui-settings-models`
<!-- study:end -->
