# @deepseek-ai/dsh-client-ui-plugin-recommendations

<!-- study:begin -->
## Scope

The browser contribution that renders the body of an `enable_official_plugin` card: for one official-plugin
proposal it registers the card body with the shared action-card frame, supplies the interface-language copy,
asks the Host for that plugin's current catalog text and selection, and gives the user the plugin's
title/description as a details target plus Enable and Not now and the recorded outcome of that choice. It owns
no Host state, no tool, and no model-visible text; its only Host write path is the frame's `act` call. A caller
gets a card that fills for one action name, a catalog-text Remote mounted for the plugin's lifetime, and a
localized copy namespace `pluginRecommendations`.

Every citation below is project-root-relative and always written in full, so a single one resolves on its own.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported Host `apply` | `import { apply } from '@deepseek-ai/dsh-client-ui-plugin-recommendations'` (Loader) | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/index.ts:4` |
| client `apply` (`./client`) | `ctx.plugin({ inject, apply })` through the package's `dsh.client` declaration | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/index.ts:11` |
| `mountRecommendations` | `mountRecommendations(ctx, contribution)` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:26` |
| exported `inject` | Loader reads the service list before `apply` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:19` |
| card body `PluginCardBody` | rendered by `actionCards` for `action: 'enable_official_plugin'` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:69` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unnamed card | body renders only the frame's `summary`; no buttons, and no lookup is issued | `if (name === undefined) return <div className={css.body}>{summary}</div>` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:99` | `proposal.details = {}` | default for a card without `{ name }`; a `detailsSchema` failure lands here too (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:73`) |
| `B02` | first lookup pending | placeholder description line, `aria-busy="true"` on the body, Not now and Enable both disabled | `const loading = current === undefined` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:102` | fresh card whose `describe` promise has not settled | default first paint for a named plugin |
| `B03` | remembered catalog text | a revisited card shows catalog title and description immediately, no `aria-busy`, Enable already enabled | `lookup === null \|\| lookup?.status === 'refused' ? lookup : cached ?? lookup` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:101` | second card for a plugin already described in this plugin lifetime | cache whose effect is user-visible: the placeholder line never appears; written at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:92` |
| `B04` | lookup problem banner | one `role="alert"` carrying the refusal reason (`unknown`, `unavailable`, `access-denied`, `not-live-root`, `closing`) or `lookup-failed`; footer keeps Not now and Try again, never Enable | `: current === null ? 'lookup-failed' : current.reason` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:112` | `describe` resolves `{status:'refused', reason:'closing'}` | an unlisted reason reads as `unavailable` (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:50`) |
| `B05` | Enable offered | primary Enable button in the footer; clicking it calls `act('enable')` | `const offered = !settled && available?.enabled !== true` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:109` | `{status:'available', enabled:false}` with no recorded decision | the button also needs `available !== undefined \|\| loading` (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:110`) |
| `B06` | already enabled elsewhere | `role="status"` reads `already-enabled`; footer absent | `const status = phase === undefined ? available?.enabled ? 'already-enabled' : undefined : statusKey(phase, data)` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:107` | `{status:'available', enabled:true}` with `decision` undefined | the plugin was turned on from the Plugins page |
| `B07` | enabled, restart-refined | status reads `enabled`, or `restart-required` when the decision recorded `application: 'restart-required'` | `case 'enabled': return data.application === 'restart-required' ? 'restart-required' : 'enabled'` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:57` | `{phase:'enabled', data:{application:'restart-required'}}` | `data` parsed by `dataSchema` (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:41`); other settled phases echo their own name (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:56`) |
| `B08` | unknown recorded phase | no `role="status"`, no footer, but the details target still opens | `default: return undefined` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:58` | `{phase:'future-phase'}` | settled at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:106` still hides the actions, so the card is inert but named |
| `B09` | failed with an error code | a second `role="alert"`: `version-error` for `incompatible-version`, `management-error` for any other code | `const failure = phase === 'failed' && data.errorCode !== undefined` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:113` | `{phase:'failed', data:{errorCode:'incompatible-version'}}` | shown beside the `failed` status line, not instead of it |
| `B10` | retry after a failed attempt | Enable slot stays, labelled `retry`, and calls `act('enable')` again | `const OPEN_PHASES: readonly string[] = ['failed', 'unconfirmed']` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:45` | `{phase:'unconfirmed'}` | every other phase is settled; the label is chosen at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:153` |
| `B11` | settled card keeps its outcome | footer gone entirely — no Not now, no Enable — while the recorded status copy stays | `const settled = phase !== undefined && !OPEN_PHASES.includes(phase)` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:106` | `{phase:'enabled'}` while `describe` answers `refused` | also suppresses the lookup alert (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:111`), so a later catalog change cannot relabel |
| `B12` | action in flight | the clicked button reads `working`; both footer buttons are disabled until the request settles | `const busy = pending !== undefined` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:127` | click Enable, hold the `act` promise open | Try again is busy-disabled too (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:145`) |
| `B13` | click outcome copy | one `role="alert"`: `transport` when `act` returns `undefined` or throws, else the refusal reason | `if (result === undefined) setError('transport')` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:120` | `act` rejects with a connection reset | refusal arm at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:121`; `read-only` maps to `unavailable` via `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:50` |
| `B14` | mount rollback | `apply` rejects with the registration error; the body and the Remote contribution are both disposed | `try { await body } catch (error) { await body.dispose(); await unmount(); throw error }` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:29` | `ctx.locale.register` throws inside `registerBody` | the success path returns the disposer that removes the body first, then the Remote (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:30`) |
| `B15` | details target | clicking the title/description calls `pluginNavigation.openBundle(name)`; nothing is enabled and no Session changes | `onClick={() => { openDetails(name) }}` | `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:131` | click "View details: Session search" | the accessible name embeds the title (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:132`); the description is wired only once catalog text exists |

Excluded, because nothing a caller observes differs:

- `apply(): void {}` at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/index.ts:4`
  — the Host entry has a single empty path: no service, no event, no state.
- `ctx.effect(...)` at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:44`
  and `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:45` — they only
  make the two registrations disposable; the observable registration and its removal are row `B14`.
- `detailsSchema` / `dataSchema` parse failures
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:72`,
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:104`) — already
  folded into rows `B01` and `B07`; a guard on a parsed shape, not a second outcome.
- `if (!current) return` at
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:91` — an unmount
  guard; a disposed card renders nothing.
- `catalog.set` at `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:92`
  — a cache write whose only caller-visible effect is row `B03`.

## Selection paths

```mermaid
flowchart TD
  E1(["client apply(ctx) — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/index.ts:11"])
  E2(["PluginCardBody rendered for enable_official_plugin — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:69"])
  PMOUNT{"catch (error) — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:29"}
  PNAME{"if (name === undefined) — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:99"}
  PCACHE{"lookup === null || lookup?.status === 'refused' — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:101"}
  PPROBLEM{"current === null ? 'lookup-failed' : current.reason — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:112"}
  PLOADING{"current === undefined — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:102"}
  PSTATUS{"const status = phase === undefined — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:107"}
  PSETTLED{"phase !== undefined && !OPEN_PHASES.includes(phase) — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:106"}
  POPEN{"['failed', 'unconfirmed'] — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:45"}
  PFAILED{"phase === 'failed' && data.errorCode !== undefined — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:113"}
  POFFERED{"!settled && available?.enabled !== true — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:109"}
  PBUSY{"const busy = pending !== undefined — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:127"}
  PRESULT{"if (result === undefined) setError('transport') — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:120"}
  PKEY{"case 'enabled': return data.application === 'restart-required' — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:57"}
  PUNKNOWN{"default: return undefined — vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:58"}
  B01["B01 unnamed card"]
  B02["B02 first lookup pending"]
  B03["B03 remembered catalog text"]
  B04["B04 lookup problem banner"]
  B05["B05 Enable offered"]
  B06["B06 already enabled elsewhere"]
  B07["B07 enabled, restart-refined"]
  B08["B08 unknown recorded phase"]
  B09["B09 failed with an error code"]
  B10["B10 retry after a failed attempt"]
  B11["B11 settled card keeps its outcome"]
  B12["B12 action in flight"]
  B13["B13 click outcome copy"]
  B14["B14 mount rollback"]
  B15["B15 details target"]
  E1 --> PMOUNT
  PMOUNT -- "rejects" --> B14
  PMOUNT -- "resolves" --> E2
  E2 --> PNAME
  PNAME -- "no plugin name" --> B01
  PNAME -- "name present" --> PCACHE
  PCACHE -- "refused or lost reply" --> PPROBLEM
  PCACHE -- "remembered for this name" --> B03
  PCACHE -- "nothing cached yet" --> PLOADING
  PPROBLEM -- "always" --> B04
  PLOADING -- "still pending" --> B02
  PLOADING -- "resolved" --> PSTATUS
  PSTATUS -- "no recorded phase, enabled === true" --> B06
  PSTATUS -- "recorded phase" --> PSETTLED
  PSTATUS -- "no recorded phase, enabled !== true" --> POFFERED
  PSETTLED -- "settled" --> B11
  PSETTLED -- "failed or unconfirmed" --> POPEN
  POPEN -- "keeps the Enable slot" --> B10
  POPEN -- "failed with a code" --> PFAILED
  PFAILED -- "code recorded" --> B09
  POFFERED -- "offered" --> PBUSY
  POFFERED -- "recorded outcome" --> PKEY
  PBUSY -- "footer idle" --> B05
  PBUSY -- "in flight" --> B12
  PBUSY -- "title or description clicked" --> B15
  PBUSY -- "Enable or Not now clicked" --> PRESULT
  PRESULT -- "result or throw" --> B13
  PKEY -- "enabled" --> B07
  PKEY -- "any other settled phase" --> PUNKNOWN
  PUNKNOWN -- "no copy" --> B08
```

## Invariants and traps

- Every dictionary must carry exactly the keys of `zh`: `en`, `ja`, `es`, `fr`, `de`, `ru` and `pt` are typed
  `satisfies Record<RecommendationKey, string>` at
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/locales.ts:31` and
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/locales.ts:60`, and
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:44` registers all
  eight — adding a key to `zh` breaks the other seven files at typecheck, not at runtime.
- A settled card never shows a lookup alert: `settled` short-circuits `lookupProblem` to `undefined`
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:111`). That is
  what keeps a recorded `enabled` after its plugin leaves the catalog; removing the guard makes a historical
  decision look like a live failure.
- Disposal order is body first, then Remote
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:30`), and the
  rollback path disposes both before rethrowing
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:29`). A change
  of order leaves the card body registered against a torn-down Remote.
- The card body's DOM order is Try again, Not now, Enable
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:145` through
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:152`); the browser
  spec reads the buttons positionally
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/tests/card.client.spec.tsx:66`).
- The lookup effect depends on `phase` and `attempt`
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:98`): a decision
  that settles re-asks the Host, which is the only reason an enabled plugin flips to `already-enabled`.
- `catalog` is created inside `registerBody`
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:36`), so it is one
  store per `apply`: two cards share it, two plugin instances do not. It is a plugin-lifetime cache and is never
  persisted.
- The title falls back to `proposal.title` whenever the lookup has no catalog text
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:114`), and the
  model's `brief` is never rendered on the named path — only the frame's `summary` is, on `B01`
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/Card.tsx:99`).
- The Host entry is empty
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/index.ts:4`): `apply` returns
  `void` and registers nothing, so a Host-only import of this package is a no-op by design.
- `locale/*.json` carries bundle catalog metadata only
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/locale/en.json`); it is not the copy
  the card renders. The rendered copy is the TypeScript dictionaries in
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/locales.ts`.
- The consumer is the `personalized-recommendations` bundle, which enables this plugin as a client entry
  (`vendor/dsh-harness/packages/experimental/personalized-recommendations/cordis.patch.yml:13`); the plugin declares
  its four injected services at
  `vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:19`, and the body
  is not registered until `remote.pluginRecommendations` exists
  (`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/src/client/mount.ts:28`).

## Verify

Run from `vendor/dsh-harness` (read-only study: these commands were not executed here).

```
pnpm vitest run packages/experimental/client-ui-plugin-recommendations/tests/card.client.spec.tsx
pnpm vitest run packages/experimental/client-ui-plugin-recommendations/tests
pnpm run typecheck
```

`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/tests/card.client.spec.tsx` exercises
rows `B01`–`B13` and `B15`;
`vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations/tests/browser-plugin.client.spec.tsx`
exercises the mount lifecycle and registration teardown (row `B14`).

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The `locale/*.json` files are static
exported metadata, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/client-ui-plugin-recommendations`
<!-- study:end -->
