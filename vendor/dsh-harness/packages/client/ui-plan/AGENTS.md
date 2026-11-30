# @deepseek-ai/dsh-client-ui-plan

<!-- study:begin -->
## Scope

The Web GUI surface of plan mode: the composer chip that shows plan mode is the effective target and exits it through `/plan off`, the persistent turn-tail cards for plans the model submitted through `exit_plan_mode`, the auto-open/“View full plan” navigation for a pending review, and the right-sidebar `plan` / `plan-review` document tabs. Callers are the host composition (`apply` registers into slots declared elsewhere) and the end user, who observes either a rendered control or preview, a hidden seat, or the effect of the `/plan off` command this package dispatches. Plan-mode policy, the `/plan` command, the projection and the `exit_plan_mode` tool schema belong to `@deepseek-ai/dsh-plan-mode`; the `conversation.input.plan` seat and the review action slot are declared by `ui-conversation` and `ui-user-questions`. All product copy is owned here under the `plan` locale namespace.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin `apply` | cordis activates the browser half through `dsh.client`; waits on the services in `inject` | `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:58` |
| Plan chip | `conversation.input.plan` seat, rendered while plan mode is the effective target; click executes `/plan off` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:19` |
| Plan cards | `conversation.chat.turnTail`, one card per submitted plan of the completed Turn | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:43` |
| Review opener | `conversation.plan-review.actions`: auto-open plus “View full plan” button | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:72` |
| Sidebar document tab | `sidebar.right.pane.tab` for `dsh-resource://plan/**` and `dsh-resource://plan-review/**` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:18` |
| Sidebar tab title | `sidebar.right.pane.tab.title` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:47` |
| `plan` resource protocol | `resources.register` → `open(address, { signal })` | `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:34` |
| Conversation node `submitted-plan` | `uiConversation.events.register(planDefinition)` → `match`/`start`/`update`/`buildViewNode` | `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:15` |
| Locale `plan` namespace | `ctx.locale.register('plan', { zh, en, ja, es, fr, de, ru, pt })` | `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:59` |
| Host plugin body | loader row only; `apply()` is intentionally empty | `vendor/dsh-harness/packages/client/ui-plan/src/index.ts:11` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | event is not a submitted plan | no card and no plan tab; the event stays in its generic tool row | `event.type !== 'tool/call' && event.type !== 'tool/ptc-dispatch-start' && event.type !== 'tool/ptc-dispatch'` | `vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:34` | a `user/message` event, or a `tool/call` for `read_file` | default of the Conversation Definition; further gates `!record(data) \|\| data.name !== 'exit_plan_mode'` (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:36`) and an empty `callId` (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:38`) also return undefined |
| `B02` | plan without a leading heading | an `exit_plan_mode` call whose Markdown has no first-line ATX heading produces no card and therefore no tab, even though the tool succeeded | `title === undefined` (true arm of `title === undefined ? undefined : { … }`) | `vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:48` | `{"plan":"Step 1: read the tree"}` — prose first line | title comes only from `/^#\s+(\S[^\r\n]*)/` (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:47`); there is no fallback title anywhere |
| `B03` | PTC settlement folds into the existing card | one invocation keeps one card: the settled dispatch updates the card the start created instead of adding a second | `event.type === 'tool/ptc-dispatch' ? 'update' : 'start'` (`'update'` arm) | `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:20` | a continuable PTC run that dispatches `exit_plan_mode` and settles later | `update: context => context.state` keeps the start’s submission (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:23`); a cropped start recovers the data from the settlement at `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:26`; `visibility: 'hidden'` (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:31`) keeps it out of the transcript body |
| `B04` | chip absent without a projection | the composer plan seat renders nothing | `if (plan === undefined) return null` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:32` | host composed without `@deepseek-ai/dsh-plan-mode`, so `useProjection('plan')` has no value | default for the chip |
| `B05` | chip hidden when the effective target is not plan mode | the seat stays empty while the target is the ordinary mode | `const target = plan.pending ? !plan.active : plan.active` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:33` | projection `{ active: false, pending: false }` on a plain ask-mode Draft | guard is `if (!target) return null` (`vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:34`); `pending` inverts the folded value so an arriving frame corrects the chip in either direction |
| `B06` | chip disabled | the button is inert — no `/plan off` dispatch — and stays visible | `disabled={locked \|\| leaving}` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:58` | the owning surface passes `locked` during a pending whole-composer interaction such as plan review; or a click is already in flight | `off()` deliberately has no leaving/locked guard, so the disable is the only protection (`vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:36`) |
| `B07` | exit failure line | the chip stays and a `role="status"` line “Failed to exit plan mode” appears beside it; on success no line appears | ``if (!result.ok) return `${result.error.message} (${result.error.code})` `` | `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:123` | `/plan off` answered `{ ok: false, error: { code: 'command/admission', message: '…' } }` | rendered at `error !== null` (`vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:67`); `result.value === undefined` maps to `'unknown command: /plan off'` (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:124`); failure strings stay English by policy (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:120`) |
| `B08` | turn tail with no plans | the Turn’s final artifact area renders no plan cards | `if (plans === undefined \|\| plans.length === 0) return null` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:45` | a Turn that answered without calling `exit_plan_mode` | default for `conversation.chat.turnTail`; the hook is Turn-scoped (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:88`), so transcript paging never adds cards |
| `B09` | review auto-opens once per identity | a pending review opens its sidebar document once; a manual close survives remount, and a new submission opens its own | `if (opened \|\| !mounted) return` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:77` | close the auto-opened tab, navigate away, come back: the review strip does not reopen it | identity is `review:${requestKey}` / `call:${callId}` (`vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:73`); `opened` lives in the per-apply store (`vendor/dsh-harness/packages/client/ui-plan/src/client/review-store.ts:20`); `mounted` is `sidebarMounted` (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:106`) |
| `B10` | logged invocation vs temporary document | a review with a tool invocation focuses or opens the persistent plan tab; one without renders its in-memory text in a `plan-review` tab | `if (review.callId !== undefined) { open(sessionId).openPlan(review.callId); return }` (true arm) | `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:101` | a plan answered before any `exit_plan_mode` call was logged → preview that expires on reload | temporary address minted per apply with `${reviewWindow}:${requestKey}` (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:77`, `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:102`) |
| `B11` | subagent plan opens in the visible sidebar | the tab appears in the Session on screen while the document is read from the child Session | `const session = child === undefined ? { kind: 'session' as const, sessionId } : { kind: 'subagent' as const, ...child }` | `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:73` | clicking a plan card inside an embedded child conversation | address encodes parent, child, mode and call (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:60`); decoded back at `vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:78` |
| `B12` | sidebar tab gate | the address opens as a `plan` tab only when it decodes as a plan or review address; otherwise another tab type handles it | `canOpen: address => parsePlanAddress(address) !== undefined \|\| isReviewPreviewAddress(address)` | `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:67` | a saved `dsh-resource://plan/<sessionId>/<callId>` and a `dsh-resource://plan-review/<sid>/<key>` both open | pattern list at `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:66`; parse accepts 2 parts (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:75`) or 5 with `subagent` + a known mode (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:78`), everything else is undefined (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:82`) |
| `B13` | temporary review text vs logged document | a `plan-review` tab renders the Markdown carried in tab navigation; a `plan` tab renders the Session-read value | `const temporary = isReviewPreviewAddress(tab.tab.navigation.address)` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:21` | reload a `plan-review` tab: the params are gone, so the body says the preview expired | selected at `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:23`; tab label falls back to `plan?.title ?? tab.tab.title` (`vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:53`); review params are never persisted in sidebar layout (`vendor/dsh-harness/packages/client/ui-plan/src/client/review-preview.ts:8`) |
| `B14` | preview status label | one localized line, and nothing else, while no plan is available: expired / unavailable / failed / loading | `{temporary ? t('preview.expired') : resource.status === 'none' ? t('preview.unavailable')` | `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:30` | open a persisted plan tab whose history page holds no records → “Plan preview is unavailable” | remaining arms at `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:31`; failure detail comes from `planFailureLine` (`vendor/dsh-harness/packages/client/ui-plan/src/client/failure-line.ts:12`), whose default arm keeps the carrier diagnostic (`vendor/dsh-harness/packages/client/ui-plan/src/client/failure-line.ts:16`) |
| `B15` | resource read keyed by callId | the exact logged invocation’s Markdown is yielded; a Session that never logged it ends as `plan/not-found` | `if (plan?.callId === target.callId) {` | `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:56` | reopen a plan card after a page reload: one page at the log end, then pages back from that cursor | paging at `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:63`; `plan/not-found` at `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:68`; `plan/invalid-address` at `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:42`; `plan/read-failed` / carrier error at `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:72`; abort ends silently (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:39`) |

Excluded, because no caller can observe them: the `typeof callId !== 'string'` and `typeof args !== 'string'` gates (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:38`, `vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:41`) reject data the type already forbids at the tool boundary and land on the same “no card” state as `B01`; the malformed-JSON catch (`vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:43`) is covered by `B01` in practice. `PlanTitle`’s `plan?.title ?? tab.tab.title` fallback (`vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:53`) changes only the tab label text, not routing or content.

## Selection paths

```mermaid
flowchart TD
  E1(["apply()<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:58"])
  E2(["conversation.input.plan → PlanChip"])
  C1{"plan === undefined<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:32"}
  C2{"plan.pending ? !plan.active : plan.active<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:33"}
  C3{"locked || leaving<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:58"}
  C4(["click → exitPlanMode() → ctx.remote.commands.execute(sessionId, '/plan off', [])<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:122"])
  B04["B04 chip absent"]
  B05["B05 chip hidden, not target"]
  B06["B06 chip disabled"]
  B07["B07 exit failure line"]
  N1(["no line; chip waits for the projection to confirm the exit"])
  E3(["conversation.chat.turnTail → PlanCards"])
  K1{"plans === undefined || plans.length === 0<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:45"}
  B08["B08 empty turn tail"]
  N2(["one button per plan.callId → openPlan(callId)<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:48"])
  E4(["conversation.plan-review.actions → PlanReviewOpen"])
  R1{"opened || !mounted<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:77"}
  B09["B09 auto-open once"]
  R2(["openReview(review, requestKey) then actions.markOpened(identity)"])
  R3{"review.callId !== undefined<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:101"}
  B10["B10 logged tab vs temporary"]
  N3(["reviewPreviewAddress(sessionId, reviewWindow:requestKey)<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:102"])
  S1{"child === undefined ? { kind: 'session', sessionId } : { kind: 'subagent', ...child }<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:73"}
  B11["B11 subagent address, visible sidebar"]
  T1{"parsePlanAddress(address) !== undefined || isReviewPreviewAddress(address)<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:67"}
  B12["B12 sidebar tab gate"]
  N4(["another tab type keeps the address"])
  E1 --> E2
  E2 --> C1
  C1 -- "yes" --> B04
  C1 -- "no" --> C2
  C2 -- "target false, line 34" --> B05
  C2 -- "target true" --> C3
  C3 -- "yes" --> B06
  C3 -- "no" --> C4
  C4 -- "!result.ok" --> B07
  C4 -- "ok, value defined" --> N1
  E1 --> E3
  E3 --> K1
  K1 -- "yes" --> B08
  K1 -- "no" --> N2
  E1 --> E4
  E4 --> R1
  R1 -- "yes" --> B09
  R1 -- "no" --> R2
  R2 --> R3
  R3 -- "yes" --> B10
  R3 -- "no" --> N3
  E1 --> S1
  S1 -- "either arm" --> B11
  E1 --> T1
  T1 -- "yes" --> B12
  T1 -- "no" --> N4
```

```mermaid
flowchart TD
  E7(["uiConversation.events.register(planDefinition) → match()"])
  D1{"event.type !== 'tool/call' && event.type !== 'tool/ptc-dispatch-start' && event.type !== 'tool/ptc-dispatch'<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:34"}
  D2{"title === undefined<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:48"}
  D3{"event.type === 'tool/ptc-dispatch' ? 'update' : 'start'<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:20"}
  B01["B01 not a submitted plan"]
  B02["B02 no heading, no card"]
  B03["B03 settlement updates the card"]
  N5(["card created at the invocation's Turn<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/plan-definition.ts:22"])
  E6(["resources.register(planResourceProvider) → open(address, signal)"])
  P1{"plan?.callId === target.callId<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:56"}
  B15["B15 read keyed by callId"]
  N6(["plan/not-found<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:68"])
  E5(["sidebar.right.pane.tab → PlanPreview / PlanTitle"])
  V1{"isReviewPreviewAddress(tab.tab.navigation.address)<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:21"}
  V2{"plan === undefined<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:28"}
  V3{"temporary ? t('preview.expired') : resource.status === 'none' ? t('preview.unavailable')<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:30"}
  B13["B13 temporary text vs logged value"]
  B14["B14 status label"]
  N7(["MarkdownText renders the plan<br/>vendor/dsh-harness/packages/client/ui-plan/src/client/PlanPreview.tsx:37"])
  E7 --> D1
  D1 -- "yes" --> B01
  D1 -- "no" --> D2
  D2 -- "yes" --> B02
  D2 -- "no" --> D3
  D3 -- "'update'" --> B03
  D3 -- "'start'" --> N5
  E6 --> P1
  P1 -- "yes" --> B15
  P1 -- "no, and no earlier page" --> N6
  E5 --> V1
  V1 -- "yes" --> B13
  V1 -- "no" --> V2
  V2 -- "yes" --> V3
  V3 -- "one of four labels" --> B14
  V2 -- "no" --> N7
```

## Invariants and traps

- **The chip never exits plan mode optimistically.** It dispatches `/plan off` and only disappears when the host projection drops the target; a failure keeps it visible with the inline line — `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:122` through `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:126`, gate at `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanModeControl.tsx:34`.
- **Plan resource addresses carry identity, never document text.** `planAddress` encodes only Session kind and ids — `vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:61`. Temporary review text lives only in tab navigation params (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:102`), which is why a reload loses it (`B13`).
- **A plan is only a card if it has a heading.** `submittedPlan` returns undefined for a plan without a first-line ATX heading, and nothing downstream supplies a title — `vendor/dsh-harness/packages/client/ui-plan/src/client/plan.ts:47`. Widening the card renderer will not help; the tool schema/prompt side lives in `@deepseek-ai/dsh-plan-mode`.
- **The “already opened” memory is per apply and keyed by invocation or request**, so a manual close is not undone by a component remount — `vendor/dsh-harness/packages/client/ui-plan/src/client/review-store.ts:20`, consumer at `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:73`.
- **Automatic open waits for a Session on screen.** `ctx.sidebarRight` names the Session before the commit that mounts its Conversation renders, so the effect keyed on `mounted` is what actually opens it — `vendor/dsh-harness/packages/client/ui-plan/src/client/PlanCard.tsx:76`.
- **Every contribution is an effect or a slot injection**, so disposing the plugin fiber removes the chip, cards, review seats and tabs — `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:59` through `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:128`; registrations into slots declared elsewhere use `ctx.slots.inject` (`vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:79`).
- **All copy is locale-owned under the `plan` namespace**, with `zh` as the key-set source of truth and every other dictionary checked `satisfies Record<keyof typeof en, string>` — adding a key to `zh` fails the typecheck until all eight dictionaries gain it: `vendor/dsh-harness/packages/client/ui-plan/src/client/locales.ts:24`, `vendor/dsh-harness/packages/client/ui-plan/src/client/locales.ts:44`.
- **Failure strings from the command face stay English** (error-surface policy), unlike preview failures which are localized — `vendor/dsh-harness/packages/client/ui-plan/src/client/index.ts:120` versus `vendor/dsh-harness/packages/client/ui-plan/src/client/failure-line.ts:13`.
- **The resource provider neither activates nor subscribes to the Session**; it reads one page then pages backwards from that fixed cut, so it cannot disturb the chat window — `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:48`, `vendor/dsh-harness/packages/client/ui-plan/src/client/plan-resource.ts:63`.

## Verify

```
pnpm run test:gui                                  # client suites, including tests/*.client.spec.tsx
DSH_SNAPSHOT=replay pnpm run test:web               # only when assembled visible output changes
pnpm --filter @deepseek-ai/dsh-client-ui-plan bundle # before probing a live `dsh web` server
```

The four specs are `vendor/dsh-harness/packages/client/ui-plan/tests/plan-mode-control.client.spec.tsx` (chip visibility, `locked`, `/plan off`, failure line), `vendor/dsh-harness/packages/client/ui-plan/tests/plan-preview.client.spec.tsx` (card identity, Turn ordering, auto-open, temporary preview), `vendor/dsh-harness/packages/client/ui-plan/tests/plan-resource.client.spec.ts` (history paging, failures) and `vendor/dsh-harness/packages/client/ui-plan/tests/browser-plugin.client.spec.ts` (apply wiring, `inject` completeness, teardown, embedded child plan).

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The sibling packages it composes with (`@deepseek-ai/dsh-plan-mode`, `ui-conversation`, `ui-user-questions`, `ui-sidebar-right`, `client-resources`) are cross members, not nested roots, and own their own `AGENTS.md`.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-plan`
<!-- study:end -->
