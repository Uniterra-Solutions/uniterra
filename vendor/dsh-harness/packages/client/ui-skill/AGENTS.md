# @deepseek-ai/dsh-client-ui-skill

<!-- study:begin -->
## Scope

This package makes a skill usable from the Web client without leaving the conversation: it registers the `/` input-trigger source that lists the session's skill catalog (with the user-only marker for skills the model cannot invoke), it owns the `skill` keyed tool row that renders a skill call from the logged call/result slice alone, and it registers the sent-text rule plus node that turns a confirmed `/name` into a chip whose activation previews the skill's `SKILL.md` in the right sidebar. Callers are the composer's trigger pipeline (ui-input-trigger), ui-tool's keyed toolview slot, ui-conversation's user-text rule/node slots, sidebar-right's resource opener, and the host Loader, which gets an empty `apply` so the package can appear in `cordis.yml`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Client plugin body | cordis loads `./client` via the `dsh.client` manifest (`vendor/dsh-harness/packages/client/ui-skill/package.json:29`) | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:86` |
| `/` input-trigger source, name `skill` | typing `/` in the composer → `candidates` / `warm` / `lexicon` / `openReference` / `onPick` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:167` (registered `:258`) |
| Keyed tool row `tool.call.toolview` / `skill` | ui-tool renders a `skill` tool call | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:89` |
| Keyed user-text node `conversation.user.text.node` / `skill` | a sent message containing a confirmed `/name` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:236` |
| UserText rule `skill` | `ctx.uiConversation.userText.register(skillReferenceRule)` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:88` |
| Host plugin `apply` | cordis loads the package root on the host | `vendor/dsh-harness/packages/client/ui-skill/src/index.ts:9` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | subagent sessions get no candidates | the `/` menu shows no skill entries | `sessions.subagentAddress(session.sessionId) !== undefined` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:172` | open `/` in a continuable child session whose persisted history is being viewed | same predicate skips the `warm` prewarm (`:189`) and refuses previews (`:206`) |
| `B02` | ranked candidates (default) | menu lists one entry per matching skill, case-insensitive ordered subsequence, prefix hits first, host order on ties | `rankByName(skills, query)` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:178` | `/` then `sk` over a catalog `skill-creator, status` → `skill-creator` first | default; ranking owned by `ui-primitives` (cross) |
| `B03` | user-only marker | a non-model-invocable skill's menu description carries the active-language `user-only · ` prefix | `skill.modelInvocable` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:183` | a `disable-model-invocation` skill appears as `user-only · <description>` | the prefix rides `description` only; `hint` stays claim-state ghost text (`:182`) |
| `B04` | superseded keystroke | that `candidates` call resolves to no entries; the shared fetch stays warm | `signal.aborted` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:175` | keep typing while the catalog RPC is in flight; the earlier call yields `[]` | the shared fetch deliberately outlives one menu interaction (`:26`) |
| `B05` | catalog needs a retained session | `candidates` rejects; the menu shows no skill group | `sessions.binding(sessionId) === undefined` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:120` | press `/` in a session the client no longer retains | throws before any RPC; `state.openState !== 'open'` (`:126`) rejects the same way |
| `B06` | catalog RPC failure | `candidates` rejects; the slash shell folds it into a silent group drop | `!result.ok` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:131` | host answers `skills/list` with an error code | cross: the menu wants only pending/ready states; the failed key is retried by the next caller (`:145`) |
| `B07` | preview refused for subagents | `openReference` returns `false`; no right-sidebar panel, editor gesture unchanged | `sessions.subagentAddress(session.sessionId) !== undefined` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:206` | click a `/name` chip inside a subagent transcript | mirrors B01 on the preview path |
| `B08` | unknown reference name | returns `false` and opens nothing | `path === undefined` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:210` | chip for a skill deleted since the catalog settled | a skill without a file path stays invocable but gains no preview |
| `B09` | synchronous preview | returns `true`; the panel is already open on the `SKILL.md` path | `settled !== undefined` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:215` | click a chip after the session catalog settled | opens `fileAddressFor(sessionId, cwd, path)` (`:211`) |
| `B10` | deferred preview (default) | returns `true` at once and opens the panel when the shared fetch settles; an aborted entry opens nothing | `const entry = fetchCatalog(session.sessionId)` | `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:216` | click a chip on a cold session, before any `/` visit | default when no settled snapshot; `entry.abort.signal.aborted` suppresses the late open (`:218`) |
| `B11` | running row | accent sweep, `data-state="running"`, no name or disclosure content | `!settled` | `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:61` | call event logged, no result yet | `settled` is `'kind' in block` (`:59`) |
| `B12` | settled error row | `data-state="error"`, red summary showing the first error line | `block.isError ? 'error' : 'ok'` | `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:65` | result block with `isError: true` and a multi-line body; the first line is shown | precedence: `block.error?.code === 'interrupted'` (`:63`) selects `stopped` first; `'ok'` is the default arm |
| `B13` | no disclosure without output | the row renders no `role="button"`/`tabIndex`; click and Enter/Space do nothing; no `Instructions` card | `model.output !== null` | `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:116` | settled call with empty content and no error, so `resultText` returns `null` (`:54`) | `expandable` also decides the chevron-on-hover swap (`:79`) |
| `B14` | confirmed-name chip | `/name` renders as an inline `appearance="skill"` chip; unconfirmed tokens stay plain text | `names.includes(name)` | `vendor/dsh-harness/packages/client/ui-skill/src/client/user-text-rules.ts:30` | "run `/verify` now" when the session's `skillNames` contains `verify` | `skillNames` comes from `lexicon`, which is `undefined` until the catalog settles (`index.ts:193`), so no chips before settle |
| `B15` | chip activation | click opens the skill's `SKILL.md` in the right sidebar; `interactive: false` renders a label with no action | `interactive` | `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillReference.tsx:26` | click a confirmed chip in a live transcript | second gate: `sessions.scope(sessionId) === undefined` returns before `openReference` (`index.ts:242`) |

Excluded, because nothing the caller can observe differs: the per-listener `try`/`catch` in `notifyLexicon` (logging containment, `index.ts:102`), the per-key memo hit in `fetchCatalog` (`index.ts:116`, caching), the `fetches.get(sessionId) === entry` delete guard (`index.ts:145`, cache ownership), the listener-set copy before iteration (`index.ts:103`), and the empty host `apply` (`src/index.ts:9`, registration placeholder).

## Selection paths

```mermaid
flowchart TD
  E1(["/ opened in a session"]) --> C1{"sessions.subagentAddress(session.sessionId) !== undefined<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:172"}
  C1 -- "yes" --> B01["B01 subagent: no candidates"]
  C1 -- "no" --> C2{"sessions.binding(sessionId) === undefined<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:120"}
  C2 -- "yes" --> B05["B05 catalog reject: unretained session"]
  C2 -- "no" --> C3{"!result.ok<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:131"}
  C3 -- "yes" --> B06["B06 catalog reject: skills/list failed"]
  C3 -- "no" --> C4{"signal.aborted<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:175"}
  C4 -- "yes" --> B04["B04 superseded keystroke: empty list"]
  C4 -- "no" --> C5{"skill.modelInvocable<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:183"}
  C5 -- "yes" --> B02["B02 ranked candidates (default)"]
  C5 -- "no" --> B03["B03 user-only description prefix"]

  E2(["reference chip activated"]) --> C6{"sessions.subagentAddress(session.sessionId) !== undefined<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:206"}
  C6 -- "yes" --> B07["B07 preview refused"]
  C6 -- "no" --> C7{"settled !== undefined<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:215"}
  C7 -- "yes" --> C8{"path === undefined<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:210"}
  C8 -- "yes" --> B08["B08 unknown name: no panel"]
  C8 -- "no" --> B09["B09 panel opens before return"]
  C7 -- "no" --> B10["B10 deferred open after shared fetch (default)"]
```

```mermaid
flowchart TD
  E3(["skill tool call rendered"]) --> T1{"'kind' in block<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:59"}
  T1 -- "no" --> B11["B11 running row"]
  T1 -- "yes" --> T2{"block.isError ? 'error' : 'ok'<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:65"}
  T2 -- "error" --> B12["B12 error summary"]
  T2 -- "ok" --> T3{"model.output !== null<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:116"}
  T3 -- "yes" --> OK["default: collapsed ok row"]
  T3 -- "no" --> B13["B13 no disclosure affordance"]

  E4(["sent text containing /name"]) --> U1{"names.includes(name)<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/user-text-rules.ts:30"}
  U1 -- "yes" --> B14["B14 confirmed-name chip"]
  U1 -- "no" --> PL["plain text: no chip"]
  E5(["chip clicked"]) --> S1{"interactive<br/>vendor/dsh-harness/packages/client/ui-skill/src/client/SkillReference.tsx:26"}
  S1 -- "yes" --> B15["B15 preview in right sidebar"]
  S1 -- "no" --> NL["label only: no activation"]
```

## Invariants and traps

- The `interrupted` check precedes `isError`, so an interrupted skill call renders the `row.stopped` copy and the stopped summary, never the red error summary — enforced at `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:63` before `:65`.
- The row derives name, lifecycle and body only from the logged call/result slice, never the live catalog, which is what keeps replay stable when installed skills change — `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:58`.
- `onPick` emits the literal `/name ` with the leading slash and trailing space; the host pre-step recognizes a leading `/name` naming a user-invocable skill, so the text is the whole protocol — `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:232`.
- Invalidation deletes the cache entry, aborts it, then notifies lexicon listeners in that order; notifying first would let a listener read the stale settled snapshot — `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:151` (order at `:154`–`:156`).
- A preset switch drops exactly one session's catalog, while `plugin-manager/changed` and `connection/reset` drop every session's — `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:251` through `:256`; the three handlers must stay in that precedence.
- The `/` source is registered inside the fiber effect whose teardown unregisters and clears every catalog, because a duplicate source name is a registration error — `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:257`.
- The sent-text rule matches only a `/name` delimited by non-space on both sides, so `/verify.` or `/verify,` stays plain text — `vendor/dsh-harness/packages/client/ui-skill/src/client/user-text-rules.ts:21`.
- `openReference` may report `true` before its RPC settles; `false` is the only way to tell the editor the preview is unsupported, so the deferred path must keep returning `true` — `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:222`.
- All product copy lives under the `skill` locale namespace registered in the plugin body; the Simplified Chinese dictionary is the key-set source of truth and every other dictionary is typed against it — `vendor/dsh-harness/packages/client/ui-skill/src/client/locales.ts:19`, registered at `vendor/dsh-harness/packages/client/ui-skill/src/client/index.ts:87`.
- The tool row's result text is a local copy of ui-tool's `resultText` and is marked to stay aligned with it; changing one without the other makes `skill` rows disagree with generic tool rows — `vendor/dsh-harness/packages/client/ui-skill/src/client/SkillRow.tsx:44` (not enforced).

## Verify

```
pnpm exec vitest run packages/client/ui-skill/tests
pnpm --filter @deepseek-ai/dsh-client-ui-skill bundle   # lib/client.js is what a live dsh web serves
pnpm run test:gui                                       # client suites, per the client stack ladder
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/ui-skill`
<!-- study:end -->
