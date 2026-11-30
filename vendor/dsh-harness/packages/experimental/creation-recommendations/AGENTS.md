# creation-recommendations

<!-- study:begin -->
## Scope

This host function plugin turns an explicit interface need into a persistent, independently removable UI plugin. It registers the `create_personalized_page` action-card kind with the shared action-card service, plans the page through the `personalized-pages` skill, and when the user clicks Create it reserves a package name, runs the `cordis` preset as a background child Agent in `<cwd>/.dsh-created-plugins/<uuid>`, validates the generated bundle, copies it to the profile's `created-plugins` directory, and asks Plugin Manager to install it. Callers observe card receipts (phases `creating`/`installing`/`installed`/`removed`/`cancelled`/`failed`/`interrupted`/`unconfirmed`), card-action results (`accepted`/`settled`/`refused`/`unconfirmed`), a model-visible Creator prompt, a `plugin_manager` tool guard for the Creator subtree, and the loaded skill content. Undo uninstalls and keeps files; Restore reinstalls the retained profile copy without running the Creator. Card rendering, the `propose_action` tool and the status notice belong to `@deepseek-ai/dsh-action-cards` and `@deepseek-ai/dsh-client-ui-creation-recommendations`, which are separate units.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| plugin `apply(ctx)` | profile loads `@deepseek-ai/dsh-creation-recommendations` (function plugin, `inject` = tools, pluginManager, agents, subagents, profileContext, skills, actionCards) | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:383` |
| card action `act(agent, proposal, verb, payload)` | user clicks Create / Undo / Cancel / Restore; verbs registered at `src/index.ts:99` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:211` |
| card `reconcile(agent)` | action-card service reconciles before every action, including Not now | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:112` |
| `agent/created` + startup sweep | every non-subagent Agent opened, and each Agent created while running | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:122` |
| `agent/disposed` | owning root of a running Creator is disposed | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:123` |
| `tools.guard` on `plugin_manager` | any tool call while a Creator job exists | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:129` |
| skill `personalized-pages` | model invokes `skill` (`modelInvocable: true`, `userInvocable: false`) | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/skill.ts:16` |
| `validateGeneratedBundle(directory, name)` | exported module function, also re-exported through `./src/*`; called before and after the profile copy | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/generated-bundle.ts:16` |

There is no `Config` export: everything here is fixed by the plugin, the card payload, or `profileContext.dir`/`cwd`.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | create starts a background Creator | `act` returns `{status:'accepted'}`; a card receipt with `phase:'creating'` and a reserved `bundleName` is recorded; a child Session builds in `<cwd>/.dsh-created-plugins/<uuid>`; chat is not blocked | default: no guard below matched, and the `verb === 'create'` arm falls through to the reserved-name and spawn block | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:250` | Create on a fresh card with `{"slot":"page"}` | default; `RESERVED_PREFIX` `@dsh-local/view-` (`src/index.ts:32`) |
| `B02` | invalid location refused | `{status:'refused', reason:'invalid-location'}`; no receipt, no spawn | `verb === 'create' && !location.success` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:215` | Create with `customLocation: "   "`, rejected by `customLocationSchema` (`src/index.ts:36`) | |
| `B03` | click joins a running Creator | a second click returns `{status:'accepted'}` with no second Creator; a Cancel click aborts the job and records `phase:'cancelled'` | `job !== undefined` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:221` | double-click Create; then Cancel during generation | abort only when `verb === 'cancel' && previous?.phase !== 'installing'` (`src/index.ts:222`); Undo/Restore during a job are accepted as no-ops |
| `B04` | undo removes the installed bundle | `pluginManager.removeBundle`, then the card is recorded `removed` with `application`; `act` returns `{status:'settled', decision:{...}}`; files are kept | `previous?.phase === 'installed' \|\| previous?.phase === 'kept'` and verb `undo` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:228` | Undo on an Installed card | `kept` is only an earlier build's spelling (`src/types.ts:15`); non-`undo` verbs return `settled(previous)` unchanged at `src/index.ts:229`; a failed removal keeps the old phase and stores only `application` (`src/index.ts:237`) |
| `B05` | restore reinstalls the retained copy | validates `<profile>/created-plugins/<id>`, then `installBundle`; card goes `installing` → `installed`; `{status:'settled'}` | `previous?.phase === 'removed' && verb === 'restore'` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:242` | Restore on a Removed card whose profile copy still exists | no Creator run; a missing or invalid copy returns `refused('source-missing')` (`src/index.ts:336`); an already-installed bundle short-circuits to `installed` (`src/index.ts:342`) |
| `B06` | unavailable refused | `{status:'refused', reason:'unavailable'}`; card untouched | `verb !== 'create' \|\| !location.success` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:244` | Undo on a card whose phase is `failed` | default refusal; removed cards and Cancel are caught earlier by `previous?.phase === 'removed' \|\| verb === 'cancel' && previous !== undefined` (`src/index.ts:243`) |
| `B07` | incomplete Creator fails the card | card recorded `phase:'failed'`; nothing validated, copied or installed; `CreationRecommendationError` `CREATION_INCOMPLETE` is logged | `result.stopReason !== 'completed'` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:305` | Creator ends with prose instead of `structured_output {"ready":true}` | `ready:false` (the documented escape for unresolved business meaning) takes this arm too; the exact result schema is `src/index.ts:293` |
| `B08` | reserved name already taken | card recorded `phase:'failed'`; `CREATION_EXISTS`; the existing bundle is untouched | `bundle.name === bundleName` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:313` | profile already lists the reserved `@dsh-local/view-<uuid>` | checked after source validation, before the `cp` to `created-plugins` (`src/index.ts:317`) |
| `B09` | cancellation vs interruption on the card | `{...card, phase}` recorded on the current root: `cancelled` for a user Cancel, `interrupted` for unload/close, `failed` for anything else | `signal.reason === 'cancelled'` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:324` | Cancel during generation vs disabling the plugin mid-run | phase is recorded only when `this.currentRoot(agent.id)` still resolves (`src/index.ts:323`); `agent/disposed` also records `interrupted` (`src/index.ts:124`) |
| `B10` | reconcile confirms an installed bundle | card rewritten to `phase:'installed'`, keeping `bundleName`; `application:'failed'` when the bundle reports an error or is not enabled | `installed !== undefined` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:163` | reopen a Session whose build finished installing after the run died | recovery confirms installation only; it does not infer runtime activation (`src/index.ts:166`) |
| `B11` | reconcile interrupts a started run | card phase becomes `interrupted` | `card.phase === 'creating' \|\| card.phase === 'installing' \|\| card.phase === 'unconfirmed'` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:168` | reopen a Session while a Creator was generating | `this.jobs.has(...)` skips cards whose job is live in this process (`src/index.ts:161`) |
| `B12` | reconcile failure marks unconfirmed | `phase:'unconfirmed'`; a later action returns `{status:'unconfirmed', reason:'closing'}` or reconciles again | `['creating', 'installing', 'interrupted', 'cancelled', 'failed'].includes(card.phase)` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:177` | `pluginManager.listBundles()` throws while reopening | conversation stays open; retries recheck the profile (`src/index.ts:175`) |
| `B13` | Creator subtree cannot install | the `plugin_manager` call fails with `Generate the new bundle files only. The caller installs them after validation.`; `list_plugins`/`list_bundles`/`list_version_exemptions` still pass | `this.underCreator(exec.agent)` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:132` | Creator (or a live subagent descendant) calls `plugin_manager` with `action:'install_bundle'` | guard is bypassed unless `exec.agent === undefined \|\| exec.name !== 'plugin_manager' \|\| this.jobs.size === 0` is false (`src/index.ts:130`); ancestry is walked over live `parentSession` Agents only (`src/index.ts:193`) |
| `B14` | generated bundle rejected | a plain `Error` is thrown, caught by the creation job, and the card lands on `failed`; the profile is never touched | `!row.id.startsWith(name + ':')` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/generated-bundle.ts:31` | patch row `{id:"other-pkg:view", name:"x"}` | same call also rejects custom YAML tags/aliases (`generated-bundle.ts:25`), a missing built entry (`:39`), a missing built `./client` when `dsh.client` is declared (`:46`), an absolute or escaping symlink (`:81`, `:90`) |
| `B15` | skill catalog lists only official bundles | the loaded skill content ends with a JSON array of official bundles (name, title, description, enabled); non-official ones never reach the model | `bundle.official` | `vendor/dsh-harness/packages/experimental/creation-recommendations/src/skill.ts:29` | enable an official plugin → it appears for the duplicate check; a locally built one does not | the read is signalled abortable (`src/skill.ts:24`) |

## Selection paths

```mermaid
flowchart TD
  E1(["card act: create / undo / cancel / restore<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:211"])
  P01{"verb === 'create' && !location.success<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:215"}
  P02{"job !== undefined<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:221"}
  P03{"previous?.phase === 'installed' || previous?.phase === 'kept'<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:228"}
  P04{"previous?.phase === 'removed' && verb === 'restore'<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:242"}
  P05{"verb !== 'create' || !location.success<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:244"}
  B02["B02 invalid-location refused"]
  B03["B03 click joins running Creator"]
  B04["B04 undo removes bundle"]
  B05["B05 restore reinstalls copy"]
  B06["B06 unavailable refused (default refusal)"]
  B01["B01 create starts Creator (DEFAULT)"]
  N5["settled with the unchanged receipt (excluded: no field changes)"]
  E1 --> P01
  P01 -- "yes" --> B02
  P01 -- "no" --> P02
  P02 -- "yes" --> B03
  P02 -- "no" --> P03
  P03 -- "yes, verb undo" --> B04
  P03 -- "yes, other verb" --> N5
  P03 -- "no" --> P04
  P04 -- "yes" --> B05
  P04 -- "no" --> P05
  P05 -- "yes" --> B06
  P05 -- "no" --> B01

  E2(["Creator job: generate()<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:260"])
  P06{"result.stopReason !== 'completed'<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:305"}
  P07{"bundle.name === bundleName<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:313"}
  P08{"signal.reason === 'cancelled'<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:324"}
  B07["B07 incomplete Creator fails"]
  B08["B08 reserved name taken"]
  B09["B09 cancelled / interrupted / failed receipt"]
  E2 --> P06
  P06 -- "yes" --> B07
  P06 -- "no" --> P07
  P07 -- "yes" --> B08
  P07 -- "no" --> P08
  P08 -- "yes" --> B09
  P08 -- "no" --> B09

  E3(["reconcile / agent created / reopen<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:112"])
  P09{"installed !== undefined<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:163"}
  P10{"card.phase === 'creating' || card.phase === 'installing' || card.phase === 'unconfirmed'<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:168"}
  P11{"['creating', 'installing', 'interrupted', 'cancelled', 'failed'].includes(card.phase)<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:177"}
  B10["B10 reconcile confirms installed"]
  B11["B11 reconcile interrupts started run"]
  B12["B12 reconcile failure marks unconfirmed"]
  N1["no receipt change (excluded: unobservable)"]
  E3 --> P09
  P09 -- "yes" --> B10
  P09 -- "no" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> N1
  E3 -- "listBundles throws" --> P11
  P11 -- "yes" --> B12
  P11 -- "no" --> N1

  E4(["plugin_manager tool call<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:129"])
  P12{"this.underCreator(exec.agent)<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:132"}
  B13["B13 Creator subtree cannot install"]
  N2["call allowed"]
  E4 --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> N2

  E5(["validateGeneratedBundle()<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/generated-bundle.ts:16"])
  P13{"!row.id.startsWith(name + ':')<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/generated-bundle.ts:31"}
  B14["B14 generated bundle rejected"]
  N3["bundle admitted"]
  E5 --> P13
  P13 -- "yes" --> B14
  P13 -- "no" --> N3

  E6(["skill get personalized-pages<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/skill.ts:16"])
  P14{"bundle.official<br/>vendor/dsh-harness/packages/experimental/creation-recommendations/src/skill.ts:29"}
  B15["B15 only official bundles in catalog"]
  N4["omitted from catalog"]
  E6 --> P14
  P14 -- "yes" --> B15
  P14 -- "no" --> N4
```

## Invariants and traps

- Unloading drains owned work before disposal returns: `closing` flips, `stopped` resolves, every job aborts, then in-flight operations and job promises are awaited — enforced at `vendor/dsh-harness/packages/experimental/creation-recommendations/src/index.ts:115` through `:121`.
- While unloading, every action is refused rather than started: `refused('closing')` (`src/index.ts:217`, `:232`, `:339`) and `{status:'unconfirmed', reason:'closing'}` (`src/index.ts:236`, `:353`). Do not "fix" these into retries; reopening reconciles instead.
- Plugin Manager owns the accepted installation. The install call races the stop promise and the local follow-up is abandoned when unload wins (`src/index.ts:367`); only reconcile can tell whether the profile changed.
- The Creator never runs in the directory that gets installed from. Files are copied with `verbatimSymlinks: true, errorOnExist: true` and the *copy* is re-validated before `installBundle` (`src/index.ts:317`, `:318`); the source workspace is not the installation source.
- Nothing deletes generated files: both `.dsh-created-plugins/<uuid>` and `<profile>/created-plugins/<uuid>` survive success, failure, cancellation and Undo (`src/index.ts:266`, `:246`, `:332`). Restore depends on that retained copy; its absence is `refused('source-missing')`, not an error.
- A card received from the projection is only reconciled when its recorded `data` passes `dataSchema`; otherwise it is silently dropped by `cardsOf` (`src/index.ts:150`). An old receipt whose fields stopped validating will never be repaired by recovery — unknown, not enforced elsewhere.
- The `plugin_manager` restriction reaches only Agents reachable through live `parentSession` links (`src/index.ts:193`). An exited intermediate Agent breaks the walk, so a Creator can escape the guard; no stored ancestor chain is consulted — not enforced.
- Validation is not a code sandbox: it checks identity, insert-only rows, built entries and link containment (`src/generated-bundle.ts:81`, `:90`) but executes nothing and never inspects generated code.
- The Creator prompt has two mutually exclusive placement arms: a slot placement sends one `uiReference` and says "location and uiReference are the user's final choice" (`src/index.ts:285`), while a custom location sends all three `uiReferences` and makes `location.request` authoritative (`src/index.ts:288`). Editing one arm without the other changes what the Creator is allowed to build, with no type or test tying them together.
- `initialContent` is appended as data, never as instructions (`src/index.ts:277`); the child cannot read the parent conversation, so the parent must resolve "these items" before proposing.
- One unstarted card per conversation and the `queuedMessageLimit` refusal live in `@deepseek-ai/dsh-action-cards`, not here; this package only records decisions and handles non-`dismiss` actions.

## Verify

```sh
# from vendor/dsh-harness
pnpm exec vitest run packages/experimental/creation-recommendations/tests
pnpm run typecheck
```

Cheapest behavioural checks: `tests/creation.spec.ts` (create/cancel/undo/restore and failure receipts), `tests/status-context.spec.ts` (reconcile and status), `tests/generated-bundle.spec.ts` (validator rejections), `tests/loader-composition.spec.ts` (registration and disposal).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `references/*.md`, `skills/personalized-pages.md`, `locale/*.json` and `icon.svg` are payload data read at prompt-render time, not code units. The card UI is a sibling package, `packages/experimental/client-ui-creation-recommendations`, and the card tool/state is `packages/experimental/action-cards`; neither is nested here.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/experimental/creation-recommendations`
<!-- study:end -->
