# session-turn-outline

<!-- study:begin -->
## Scope

This package is one projection unit, `turnOutline`: a pure fold over committed session events that gives any client a whole-session list of started turns, each with the turn number, the `turn/start` event seq a history jump can page back through, a bounded first-human-prompt preview, and a bounded settled-assistant-response preview. Callers do not get events, a router, or storage: they mount the Cordis plugin, and the `dsh-session-projection` registry serves the unit through snapshot, change feed, checkpoint and (version-gated) restore, while the unit itself only decides which events move the outline. A turn whose prompt is images-only, or whose response never settles, stays navigable with `''` previews.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply(ctx)` (via `name` + `inject`) | `- name: '@deepseek-ai/dsh-session-turn-outline'` in a loader YAML, or `ctx.plugin(SessionTurnOutlinePlugin)` | `vendor/dsh-harness/packages/session/session-turn-outline/src/index.ts:28` |
| Projection unit `turnOutline` — fold | `ctx.sessionProjections.snapshot(session)` / `onChanged` / `restore(checkpoint, events)` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:85` |
| Wire value (readonly entry array) | `snapshot.values.turnOutline`, change-feed `value`, checkpoint `view` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:133` |
| Type outlets `./types` (host) and `./client` (client code) | `import type { TurnOutlineEntry } from '@deepseek-ai/dsh-session-turn-outline/client'` | `vendor/dsh-harness/packages/session/session-turn-outline/src/types.ts:16` |
| `SessionProjectionMap` key declaration | `SessionProjectionSummaryExcluded<readonly TurnOutlineEntry[]>` augmentation | `vendor/dsh-harness/packages/session/session-turn-outline/src/types.ts:49` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | unit registered | `turnOutline` appears in every projection carrier of every session; unloading the plugin returns the key to absent (other assemblies then fall back to loaded-window navigation) | `inject = ['sessionProjections']` — registration itself at `vendor/dsh-harness/packages/session/session-turn-outline/src/index.ts:29` | `vendor/dsh-harness/packages/session/session-turn-outline/src/index.ts:20` | loader YAML mounts `@deepseek-ai/dsh-session-turn-outline` beside the session store and projection registry | default path; `cross: dsh-session-projection` owns the drive/serve; registration is a fiber effect, so HMR unmount removes the key; `summary: false` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:136`) keeps it out of summary payloads |
| `B02` | uninteresting event | no change-feed push and no state change — the same state reference is returned, so the registry's `Object.is` gate emits nothing | `default:` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:129` | a `tool/result` or `turn/end`-less event mid-turn | default path of the fold; gates at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:916` and `vendor/dsh-harness/packages/session/session-projection/src/index.ts:925` |
| `B03` | turn entry appended | one new `{turn, seq, prompt:'', response:''}` entry is pushed; `seq` is the `turn/start` event's seq, so paging a window back through it loads the whole turn; draft resets | `case 'turn/start': {` — append at `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:102` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:95` | `turn/start {turn:1}` as the first event → `[{"turn":1,"seq":0,"prompt":"","response":""}]` | default for any new turn; keep `seq: event.seq`, not the prompt's seq |
| `B04` | non-advancing boundary ignored | no entry, no push; a retried/replayed boundary leaves the standing entry and its previews untouched | `last !== undefined && event.data.turn <= last.turn` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:100` | state's last turn is 2, then `turn/start {turn:2}` → same state reference (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:216`) | order guard; keeps the wire strictly increasing (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:69`) |
| `B05` | prompt preview filled | the newest entry's `prompt` becomes the bounded, whitespace-collapsed preview of the turn's first human prompt; one push | `case 'user/message': {` — fill at `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:115` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:106` | `content:[{type:'text',text:'  spaced\n\nprompt\t' + 'p'.repeat(80)}], source:{kind:'user'}` → prompt `spaced prompt p…`, 50 chars (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:121`) | reached only when B06/B07/B08 guards pass; injected context and tool results never fill it |
| `B06` | non-human source ignored | `prompt` stays `''`; no push | `event.data.source.kind !== 'user'` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:110` | `source: { kind: 'test-injector', form: 'relay' }` (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:140`) | only the human channel labels navigation |
| `B07` | steering / pre-turn prompt ignored | the first preview wins: a later human message in the same turn, or a prompt logged before any `turn/start`, changes nothing and pushes nothing | `last === undefined \|\| last.prompt !== ''` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:112` | prompt `'first'`, then steering `'second'` → `prompt` stays `'first'`; a prompt appended before any turn is dropped (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:140`) | the `last === undefined` half also covers prompts with no open turn |
| `B08` | empty prompt preview | `prompt` stays `''` (the turn is still listed and labeled by number); no push | `prompt === ''` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:114` | an images-only `user/message`, or text `'   '` that normalizes to `''` | |
| `B09` | draft buffered | no push and no `turns` change; the open turn's eventual `response` will be this preview — the newest text-bearing assistant message wins | `case 'assistant/message': {` — draft write at `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:121` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:117` | assistant `'answer ' + 'r'.repeat(200)`, then `turn/end` → `response` is the 120-char draft | keeps `turns` identity (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:121`), so only the draft moves between turn boundaries |
| `B10` | no-text / repeated draft ignored | same state reference, no push — text-free messages and a draft identical to the standing one are dropped | `draft === '' \|\| draft === state.draft` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:120` | `content:[{type:'tool-call'}]`, or the same text message twice (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:181`) | the `draft === ''` half also covers whitespace-only text |
| `B11` | response committed | the newest entry gains `response` = the draft, one push, and the draft clears | `case 'turn/end': {` — commit at `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:127` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:123` | turn 1 with draft `'done'` + `turn/end` → `{turn:1,...,response:'done'}` | response previews only settled turns; an open turn (or one that never logs `turn/end`) keeps `response: ''` |
| `B12` | draftless turn end | no change, no push | `state.draft === ''` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:124` | a turn whose assistant messages carried no text, then `turn/end` | a turn whose steps emit no text is navigable with `response: ''` |
| `B13` | identical / orphan response | `turns` array identity kept, draft cleared, no push | `last === undefined \|\| last.response === state.draft` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:126` | `{turns:[{turn:1,...,response:'done'}], draft:'done'}` + `turn/end` → same `turns` reference (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:181`) | the `last === undefined` half silently drops a draft when no entry exists to receive it |
| `B14` | preview clipped | callers see at most `limit-1` characters plus a trailing `…` (prompt ≤ 50, response ≤ 120); an oversized block is read as a bounded slice, so a 500 KB message still yields a 50/120-char preview | `normalized.length > limit - 1` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:57` | `text: 'giant ' + 'g'.repeat(500_000)` → prompt `giant g…`, length 50 (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:105`) | budgets `PROMPT_PREVIEW_LIMIT=50`/`RESPONSE_PREVIEW_LIMIT=120` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:29`, `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:31`) must move with the schema `.max()` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:64`–`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:65`); the early break `text.length >= limit * 2` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:41`) and per-block clip (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:48`) mark `unread`, so a truncated multi-block read also ends with `…` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:58`) |
| `B15` | persisted row rejected | a checkpoint row whose turns are not strictly increasing by turn is discarded: `viewCheckpoint` leaves the key absent, and a cold restore refolds (or throws when `baseSeq > 0`) — callers see not-yet-available, never a corrupt outline | `entry.turn <= previous` | `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:69` | checkpoint row `{"turns":[{"turn":2,...},{"turn":1,...}]}` → key absent / restore rejected (`vendor/dsh-harness/packages/session/session-turn-outline/tests/projection.spec.ts:245`) | `cross: dsh-session-projection` parses with this `stateSchema` at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:676` (catch → key absent) and `vendor/dsh-harness/packages/session/session-projection/src/index.ts:738` (throw); `stateVersion: 2` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:87`) discards rows of another version (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:728`) |

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx)"])
  P1{"inject = ['sessionProjections']<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/index.ts:20"}
  E1 --> P1
  P1 -- "declared" --> B01["B01 unit registered on ctx.sessionProjections<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/index.ts:29"]
  P1 -- "not provided" --> N1(["fiber pending; no turnOutline key"])
  F0(["fold apply(state, event)"]) --> P2{"event.type"}
  P2 -- "case 'turn/start': {" --> P3{"last !== undefined && event.data.turn <= last.turn<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:100"}
  P3 -- "yes" --> B04["B04 retried boundary ignored<br/>last !== undefined && event.data.turn <= last.turn<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:100"]
  P3 -- "no" --> B03["B03 entry appended<br/>case 'turn/start': {<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:95"]
  P2 -- "case 'user/message': {" --> P4{"event.data.source.kind !== 'user'<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:110"}
  P4 -- "yes" --> B06["B06 non-human source ignored<br/>event.data.source.kind !== 'user'<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:110"]
  P4 -- "no" --> P5{"last === undefined || last.prompt !== ''<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:112"}
  P5 -- "yes" --> B07["B07 steering or pre-turn prompt ignored<br/>last === undefined || last.prompt !== ''<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:112"]
  P5 -- "no" --> P6{"prompt === ''<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:114"}
  P6 -- "yes" --> B08["B08 empty prompt preview stays empty<br/>prompt === ''<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:114"]
  P6 -- "no" --> B05["B05 prompt preview filled<br/>case 'user/message': {<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:106"]
  P2 -- "case 'assistant/message': {" --> P7{"draft === '' || draft === state.draft<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:120"}
  P7 -- "yes" --> B10["B10 no-text or repeated draft ignored<br/>draft === '' || draft === state.draft<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:120"]
  P7 -- "no" --> B09["B09 draft buffered, turns identity kept<br/>case 'assistant/message': {<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:117"]
  P2 -- "case 'turn/end': {" --> P8{"state.draft === ''<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:124"}
  P8 -- "yes" --> B12["B12 draftless turn end ignored<br/>state.draft === ''<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:124"]
  P8 -- "no" --> P9{"last === undefined || last.response === state.draft<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:126"}
  P9 -- "yes" --> B13["B13 identical or orphan response, draft cleared<br/>last === undefined || last.response === state.draft<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:126"]
  P9 -- "no" --> B11["B11 response committed<br/>case 'turn/end': {<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:123"]
  P2 -- "default:" --> B02["B02 uninteresting event returns same state<br/>default:<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:129"]
```

```mermaid
flowchart TD
  E2(["preview(content, limit)"])
  P10{"normalized.length > limit - 1<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:57"}
  E2 --> P10
  P10 -- "yes" --> B14["B14 preview clipped to limit-1 chars plus ellipsis<br/>normalized.length > limit - 1<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:57"]
  P10 -- "no" --> N2(["normalized preview kept whole"])
  E3(["sessionProjections.viewCheckpoint / restore"])
  P11{"entry.turn <= previous<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:69"}
  E3 --> P11
  P11 -- "yes" --> B15["B15 persisted row rejected<br/>entry.turn <= previous<br/>vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:69"]
  P11 -- "no" --> N3(["row usable after stateVersion match"])
```

## Invariants and traps

- The entry `seq` is the `turn/start` seq, not the prompt's: the append writes `seq: event.seq` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:102`). Switching the anchor to `user/message` breaks the "page back through seq loads the whole turn" promise for every consumer.
- Draft-only applies must keep the `turns` array's identity (`return { turns: state.turns, draft }`, `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:121`); the raw-view `Object.is` gate at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:925` is what holds the change feed to at most three pushes per turn. Cloning `turns` on each assistant message makes the feed push per message.
- Entries must be strictly increasing by turn (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:69`); the fold's guard at `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:100` is the only thing that prevents a push-time `viewSchema` parse failure at `vendor/dsh-harness/packages/session/session-projection/src/index.ts:954`.
- The preview budgets `PROMPT_PREVIEW_LIMIT = 50` and `RESPONSE_PREVIEW_LIMIT = 120` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:29`, `vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:31`) are coupled to the schema `.max()` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:64`–`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:65`); raising a budget without the schema makes a legitimately folded preview fail validation, which surfaces as a throw to the carrier, not a clipped string.
- `stateVersion: 2` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:87`) must be bumped whenever `TurnOutlineState`'s persisted shape changes: a mismatched `ver` row is discarded and the key refolds from `init` (`vendor/dsh-harness/packages/session/session-projection/src/index.ts:728`), so bumping is the only way to avoid mis-seeding a cell from an old draft field.
- `summary: false` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:136`) keeps this whole-log value out of session summary payloads; turning it on inflates every list-row response by the entire outline.
- Not enforced: previews are recomputed for every text-bearing message, and the per-block read bound is `limit * 2` (`vendor/dsh-harness/packages/session/session-turn-outline/src/projection.ts:48`); the loop still walks blocks until the budget is crossed, so cost is bounded by the budget, not by the payload.

## Verify

```
pnpm vitest run packages/session/session-turn-outline/tests/loader-composition.spec.ts   # cheapest: shipped YAML shape + no default export
pnpm vitest run packages/session/session-turn-outline/tests/projection.spec.ts          # fold, previews, feed pushes, restore rejection
pnpm vitest run packages/session/session-turn-outline                                   # both specs, from the repo root
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/` is four flat modules and `locale/` holds only translation JSON.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/session/session-turn-outline`
<!-- study:end -->
