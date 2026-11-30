# @deepseek-ai/dsh-client-ui-commands

<!-- study:begin -->
## Scope

This package owns the client command surface of the Web GUI: the `/` trigger source that turns a typed or menu-picked slash token into one of four outcomes (a registered popup, a client action, a host argument claim, or a detached `command.execute`), the session-keyed command-directory cache behind that source, the `popupSelect` shell component mounted in `conversation.input.overlay`, and the `ctx.commandUi` registration face (`register` / `decorate` / `dismiss` / `popupFor`) that business plugins build their commands on. Its callers are the composer (through `ui-input-trigger`'s source pipeline), business plugins (which see only the frozen types in `contract.ts`), and the end user, who observes the outcome as a menu row, a disabled/hidden row, an opened card, a confirmation, a consumed draft token, a composer toast, or a locally emitted `command/executed` event. The Host half (`src/index.ts`) has no behavior; it exists so the plugin appears in `cordis.yml`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `/` trigger source (candidates) | user types `/` or `/<query>` in the composer | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:115` |
| Menu pick | user picks a row of the `/` menu | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:253` |
| Enter adjudication | Enter on a draft whose first token starts with `/` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:319` |
| Space / claim-restore columns | user types a space after `/cmd`, or a persisted chip restores its claim | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:279` |
| `command.execute` submit | `CommandClaim.submit(args, actx, attachments)` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:403` |
| `ctx.commandUi.register(spec)` | business plugin registers a client command | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:139` |
| `ctx.commandUi.decorate(spec)` | business plugin hangs a bare-invocation UI on a host command | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:157` |
| `ctx.commandUi.dismiss(name)` | business plugin closes that command's open popups | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:174` |
| Overlay slot entry `command-popup` | composer renders `conversation.input.overlay` for a session | `vendor/dsh-harness/packages/client/ui-commands/src/client/index.ts:64` |
| `command/executed` event | `ctx.on('command/executed', (sessionId, name, result) => …)` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:57` |
| Host plugin `apply` | Loader mounts the package | `vendor/dsh-harness/packages/client/ui-commands/src/index.ts:10` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | menu pick → contribution | the contribution's popup card opens, or its `action.run()` runs and the token is consumed | `contribution !== undefined && contribution.available(pick.session)` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:256` | pick the `/model` row registered by the model plugin | winning arm; `available()` false falls through to the host path |
| `B02` | menu pick → decoration | the decorated host command's own popup/action opens instead of executing | `decoration !== undefined && decoration.available(pick.session)` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:266` | pick host `/permission` while its decoration is registered | decoration only decorates a resolvable host row; it never manufactures one |
| `B03` | menu pick → host argument claim | the draft becomes the localized token plus a trailing space, with the argument `hint`; nothing executes yet | `desc.input !== undefined` — true arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:270` | pick host `/goal` (has `input`) | token spelling comes from `claimToken`, the submit always sends `desc.name` |
| `B04` | menu pick → detached execute (**default**) | token span consumed, `command.execute('/<name>')` runs fire-and-forget, the result renders as a durable flow node | `desc.input !== undefined` — false arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:273` | pick host `/compact` (no `input`, no decoration) | default; the sibling `desc === undefined` arm (`service.ts:261`) returns unhandled when the catalog swapped between menu and pick, and the composer's default sink takes it |
| `B05` | empty-query menu → sections (**default**) | rows render as an Add section then a Commands section, each in usage order, unlisted rows closing Commands | `req.query === ''` — true arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:249` | type `/` with nothing after it | default of the candidate pass; section membership is `SECTION_ROWS` in `presentation.ts:19` |
| `B06` | typed query → ranked rows | flat, fuzzy-ranked rows with no section headings | `req.query === ''` — false arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:249` | type `/mo` | ranking is `rankByName` from `ui-primitives`; same filtered order is used for navigation and selection |
| `B07` | Enter on a contribution | popup opens or action runs; the bare token is consumed | `contribution !== undefined && contribution.available(session)` and `ws === -1` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:336` | bare `/model` + Enter | an argued line (`ws !== -1`) returns unhandled at `service.ts:337` |
| `B08` | Enter on a decorated host command | the decoration's popup/action opens; the host command does not execute | `decoration !== undefined && decoration.available(session)` and `ws === -1` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:351` | bare `/permission` + Enter | only the bare token consults the decoration; an argued line falls to the claim/detached arms |
| `B09` | Enter → host argument claim | draft keeps `/cmd ` with `hint` (and attachments allowed only if declared); the submit transaction sends the catalog name | `desc.input !== undefined` — true arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:357` | `/goal ` + Enter, or `/计划` resolving to `goal` | args-tolerant: the typed tail is preserved |
| `B10` | attachment-carrying refusal | a localized `notice.attachmentsUnsupported` is thrown and surfaced as one composer toast; nothing executes, draft and attachment cards stay | `envelope.attachments > 0 && desc.input.attachments !== true` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:358` | `/permission` with one image attached + Enter | same refusal fires on the popup/action (`:338`, `:352`) and bare-host (`:362`) arms |
| `B11` | Enter → bare host execute (**default**) | token consumed, `command.execute('/<name>')` runs detached, `command/executed` emitted here | `desc.input !== undefined` — false arm and `ws === -1` | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:363` | bare `/compact` + Enter | default of the Enter column; the sibling `desc === undefined` arm (`service.ts:344`) declines and `ui-input-trigger`'s default sink owns the submit |
| `B12` | unmatched line → admission error | `{kind:'error', text:'unknown or malformed command: <line>'}` returns to the composer, which keeps the draft | `result.value === undefined` — true arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:425` | `/notacommand` on a session whose agent does not resolve it | an RPC failure instead throws at `service.ts:424` |
| `B13` | admitted command → success (**default**) | `{kind:'success'}`; draft/attachments consumed; `command/executed(sessionId, name, result)` emitted locally | `attachments.length > 0 && result.value.result.kind === 'error'` — false arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:429` | `/compact` with a handler that returns ok | default of `execute`; the true arm at `:429` returns the handler's error text so the draft survives; other clients see only the durable command nodes |
| `B14` | risk-gated option | the card is replaced by `RiskConfirmation`; `confirm()` no-ops until the acknowledge checkbox is set | `option.confirmation !== undefined` — true arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/popup.ts:259` | `/permission` row labelled full access | `cancelConfirmation()` returns to the still-open picker |
| `B15` | plain option settles (**default**) | `onSelect` runs, the open-time token segment is consumed, the card closes, composer focus returns | `option.confirmation !== undefined` — false arm | `vendor/dsh-harness/packages/client/ui-commands/src/client/popup.ts:305` | `/model` row without `confirmation` | default of the shell; a failed `onSelect` keeps search, highlight and token intact (`popup.ts:301`) |

Excluded as unobservable or owned elsewhere: the duplicate-name throws at registration (`service.ts:143`, `service.ts:161`) are plugin-author errors rather than user-visible states; the `req.position === 'leading' || c.hint === undefined` row filter (`service.ts:248`) only hides arg-taking rows for a trailing `/` (covered under Invariants); `warm()`'s cold/failed gate (`directory.ts:97`) has no user-visible outcome; the input machine's own submit fallback belongs to `ui-input-trigger`.

## Selection paths

```mermaid
flowchart TD
  E1(["/ typed in the composer"]) --> P1{"req.query === ''<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:249"}
  P1 -- "true" --> B05["B05 empty-query sections"]
  P1 -- "false" --> B06["B06 typed query ranked"]
  E2(["menu pick"]) --> P2{"contribution !== undefined && contribution.available(pick.session)<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:256"}
  P2 -- "true" --> B01["B01 contribution popup/action"]
  P2 -- "false" --> P3{"desc === undefined<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:261"}
  P3 -- "true" --> M1["unhandled: composer default sink"]
  P3 -- "false" --> P4{"decoration !== undefined && decoration.available(pick.session)<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:266"}
  P4 -- "true" --> B02["B02 decoration popup/action"]
  P4 -- "false" --> P5{"desc.input !== undefined<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:270"}
  P5 -- "true" --> B03["B03 host argument claim"]
  P5 -- "false" --> B04["B04 detached execute"]
```

```mermaid
flowchart TD
  E3(["Enter on /cmd"]) --> P6{"contribution !== undefined && contribution.available(session)<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:336"}
  P6 -- "true" --> B07["B07 contribution popup/action"]
  P6 -- "false" --> P7{"desc === undefined<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:344"}
  P7 -- "true" --> M2["unhandled: input machine default sink"]
  P7 -- "false" --> P8{"decoration !== undefined && decoration.available(session)<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:351"}
  P8 -- "true" --> B08["B08 decoration popup/action"]
  P8 -- "false" --> P9{"desc.input !== undefined<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:357"}
  P9 -- "true" --> P10{"envelope.attachments > 0 && desc.input.attachments !== true<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:358"}
  P10 -- "true" --> B10["B10 attachment refusal"]
  P10 -- "false" --> B09["B09 host argument claim"]
  P9 -- "false" --> B11["B11 bare detached execute"]
  E4(["command.execute submit"]) --> P11{"result.value === undefined<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:425"}
  P11 -- "true" --> B12["B12 unmatched admission error"]
  P11 -- "false" --> P12{"attachments.length > 0 && result.value.result.kind === 'error'<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/service.ts:429"}
  P12 -- "false" --> B13["B13 admitted success"]
  E5(["popup option picked"]) --> P13{"option.confirmation !== undefined<br/>vendor/dsh-harness/packages/client/ui-commands/src/client/popup.ts:259"}
  P13 -- "true" --> B14["B14 risk confirmation"]
  P13 -- "false" --> B15["B15 plain settle"]
```

## Invariants and traps

- A session's catalog resolves only while its cache entry is `'ready'`; `resolve()` returns `undefined` for cold/pending/failed, so a typed lookup after a hard reset misses until the pull lands — enforced at `vendor/dsh-harness/packages/client/ui-commands/src/client/directory.ts:57` and `directory.ts:84`.
- The directory is single-flight with an epoch guard: only the key's latest pull may publish, and a superseded pull's result is dropped — `directory.ts:113`, `directory.ts:123`. A `ready` snapshot keeps serving while a soft-invalidate repull flies (`directory.ts:110`); `commands/change` therefore does not blank an open menu (`service.ts:125`).
- A catalog pull requires a retained Client Session with an open history; an unretained or still-opening session rejects instead of reopening it — `service.ts:100` and `service.ts:105`. Subagent sessions are served an empty catalog, so their `/` menu has no rows — `service.ts:99`.
- A contribution name that collides with a host command throws inside the candidate pass (`service.ts:238`) and fails the whole menu pass — there is no shadowing. Names are unique among contributions and decorations at registration too (`service.ts:143`, `service.ts:161`).
- `active: true` on a `SelectOption` is not styling: it decides where the opening highlight parks, so an accept-without-looking confirms that row — `popup.ts:128`, documented on the field at `vendor/dsh-harness/packages/client/ui-commands/src/client/contract.ts:39`.
- Popup settlement rights die with the open binding: `dismiss`/`dispose`/reopen abort the fetch and swap the binding, so a late options fetch or late `onSelect` writes state and consumes nothing (`popup.ts:173`, `popup.ts:186`, `popup.ts:304`). Re-check `this.binding !== binding` after every await.
- A failed options load keeps the shell open in `status: 'failed'` with an error strip and a retry button; retry reuses the same binding and signal and keeps the search text — `popup.ts:191`, `popup.ts:200`, `PopupSelectView.tsx:178`. Tab stays the browser's key while the list is not ready, which is how that retry button remains reachable — `PopupSelectView.tsx:123`.
- The token is consumed only after a successful `onSelect`, and a `false` consume answer (input-side CAS miss) is benign and never retried — `popup.ts:305`, documented at `popup.ts:50`.
- `command/executed` is a local emit, not a session event: other clients receive only the durable command nodes — `service.ts:57`. Observer failures are contained to a log line and never change admission (`service.ts:438`).
- A trailing `/` after other text (`req.position !== 'leading'`) hides every row carrying `hint`— i.e. commands that need arguments — at `service.ts:248`.
- All product copy comes from the `command` locale namespace registered at `vendor/dsh-harness/packages/client/ui-commands/src/client/index.ts:59`; `verify-client-ui-i18n` rejects hardcoded strings, so new shell text needs a `locales.ts` key, not a literal.

## Verify

```
pnpm --filter @deepseek-ai/dsh-client-ui-commands bundle
pnpm exec vitest run packages/client/ui-commands/tests
pnpm run test:gui
pnpm run verify-client-ui-i18n
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` holds the dictionaries and `tests/` the specs for the same three surfaces.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-commands`
<!-- study:end -->
