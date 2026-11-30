# @deepseek-ai/dsh-llm-replay

<!-- study:begin -->
## Scope

Keyless model replay for snapshot tests: mount this plugin instead of a real LLM adapter and every `stream()` call is answered from a recorded Session JSONL (or a sidecar override) instead of the network. Callers get a deterministic model transcript — chunks, thrown provider errors, hangs, and per-session cursors — plus three fixture utilities (`parseSessionLog`, `parseSessionHeader`, `prepareSessionSnapshotFixtureForComparison`) that complete, validate and migrate projected Session artifacts in memory. It records nothing and performs no provider I/O.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | mount `@deepseek-ai/dsh-llm-replay` with `config.{file,overrideFile,childFiles,providers,paceMs}`; `name`/`inject` at `.../src/index.ts:1111` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1194` |
| exported `installLlmReplay(ctx, config)` | direct call from a test; returns `ReplayHandle{dispose, assertConsumed}` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1018` |
| exported `loadReplayScript(config)` | primary script only (override or derived) | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:751` |
| exported `loadSessionScripts(config)` | primary + child scripts in bind order | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:806` |
| exported `deriveReplayScript(events)` | one `ReplayEntry` per recorded model call | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:467` |
| exported `resolveScriptedEntry(entry, messages)` | `{{fromRequest:…}}` substitution | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:624` |
| exported `parseSessionLog(text)` / `parseSessionHeader(text)` | migrated events / header identity | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:214` |
| exported `prepareSessionSnapshotFixtureForComparison(text)` | current-format JSONL for expected-output comparison | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:314` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | missing fixture path | plugin load fails: `llm-replay: a fixture path is required (Config.file or $DSH_SNAPSHOT_FILE)`; nothing is registered | `file === undefined \|\| file.length === 0` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1196` | mount with `config: {}` and no `DSH_SNAPSHOT_FILE` (also an empty string) | reads `config.file ?? process.env.DSH_SNAPSHOT_FILE` at :1195 |
| `B02` | routed replay adapter | an `LlmAdapter` is registered for each configured provider id; `listModels`/`resolveModel`/`providerInfo`/`retryPolicy`/image pricing answer from the catalog with no provider I/O | `providers.length > 0` (config `providers`, default absent) | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1088` | config declares one `deepseek-official` route with two models | validates model fields first (`validateConfiguredModels`, :1199) |
| `B03` | catch-all waterfall | a single `llm/stream` listener short-circuits every provider and returns the replay iterable; no catalog, no retry policy, no model discovery | `providers` absent or `[]`, so the ternary at :1088 takes the listener arm | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1090` | single-session snapshot with no `providers` key | default path; dispose removes the listener (:1091) |
| `B04` | unrecorded live session | that call's stream throws `llm-replay: a model call arrived from an unrecorded session (#N)`; the listener itself returns normally | `script === undefined` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1037` | live run spawns a subagent the recording never had | throw is deferred into the generator (:1056) because a listener must return an iterable |
| `B05` | script exhausted | the call throws `llm-replay: script exhausted — session requested model call #N but its script has only M` | `entry === undefined` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1063` | the loop retries once more than the recording did | cursor is advanced before the check (:1054), so a rejected call consumes its slot |
| `B06` | teardown underrun | `assertConsumed()` throws one message listing unbound scripts and partially drained cursors (`... consumed M/N recorded call(s)`) | `state.cursor < state.entries.length`; the unbound half is `nextScript < scripts.length` (:1095) | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1099` | record 2 calls, scenario drives 1, then call `assertConsumed()` | omitting the call makes the underrun silent |
| `B07` | post-2xx acceptance replay | for `deepseek-official`, `ctx.get('deepseekLlmApiExtensions').prepare({ body: { messages: [] } })` then `accept()` runs before the first chunk, so acceptance watermarks and notices match the recording | `options.provider === 'deepseek-official' && providerAccepted(resolved)` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1070` | throw entry carrying prefix chunks (`accepted` defaults true when chunks exist, :1000) | `providerAccepted` is per kind: chunks/hang true, throw `entry.accepted ?? entry.chunks.length > 0` (:994) |
| `B08` | chunks replay | recorded chunks are yielded in order and the stream ends normally; each yield re-checks `signal?.aborted` first | `case 'chunks':` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:957` | an ordinary recorded Assistant stream | default kind; `paceMs > 0` spaces the yields (:960) |
| `B09` | throw replay | prefix chunks are yielded, then `LlmError.fromFailure({ message, code })` is thrown with the recorded code | `case 'throw':` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:964` | sidecar entry `{kind:'throw',chunks:[],message:'…',code:'401'}` | post-2xx failure modelled by prefix chunks or `accepted: true` |
| `B10` | hang replay | two fixed chunks then a stream that never finishes; reject with `aborted` only when the signal fires; `readyFile` is written after the chunks and before the wait | `case 'hang':` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:975` | cancel-mid-stream scenario polling for `readyFile` | write site :980; a pre-aborted signal rejects immediately (:982) |
| `B11` | whole-script override | the sidecar replaces the script entirely — the JSONL contributes no entries (and is not even parsed when it is the same path) | `Array.isArray(doc)` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:769` | `replay.override.json` = `[{kind:'throw',chunks:[],message:'boom',code:'500'}]` | `config.file === config.overrideFile` skips the fixture read (:758) |
| `B12` | patch override bounds | patches keep the derived script, swap the 0-based call at `at`, and append when `at` equals the derived length; an index past that throws with the derived call count, a repeated index throws | `patch.at > derivedLength` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:774` | `{patches:[{at:0,entry:{kind:'throw',…}}]}` on a 3-call fixture | duplicate guard :780; append happens because assignment at `length` grows the array (:784) |
| `B13` | derive from JSONL | the script is one `{'kind':'chunks'}` entry per recorded `assistant/message`/`assistant/attempt` settlement, in log order; a marked `compaction/summary` contributes its own entry | no sidecar at `overrideFile` (unset, or `existsSync` false) | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:788` | single-session scenario with only `session.v1.jsonl` | default path; summary arm at :488, derivation loop :503 |
| `B14` | unfinished stream rejected | derivation throws `ended without a finish chunk (a thrown stream); this scenario needs a replay.override.json sidecar` — the fixture is not replayable as-is | `chunks[chunks.length - 1]?.type !== 'finish'` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:471` | recorded 401 that threw before any chunk | empty chunk lists are skipped instead (:470) |
| `B15` | unresolvable placeholder | the stream fails with `fromRequest pattern "…" matched nothing in the request` (invalid pattern and unterminated placeholder fail the same way) | `last === undefined` | `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:570` | scripted `{{fromRequest:goal_[0-9a-f]{4}}}` against a request that lacks it | last match wins (:568-569); invalid pattern :566, unterminated :585 |

Excluded, because the decision is not observable to a caller: the module-load catalog guard (`.../src/index.ts:45` fails the import whenever the catalog and `SESSION_FORMAT_VERSION` disagree — covered as an invariant), `providerInfo`/`listModels`/`resolveModel` fallbacks for unregistered routes (`:853`, `:880`, `:894`, all `v8 ignore`d because LlmRuntime only asks about routes registered from this same map), and the `assertNever` arms (`:988`, `:1002`) that no parsed entry can reach.

## Selection paths

```mermaid
flowchart TD
  E1(["mount @deepseek-ai/dsh-llm-replay"])
  P1{"file === undefined || file.length === 0<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1196"}
  B01["B01 missing fixture path"]
  P2{"config.overrideFile !== undefined && existsSync(config.overrideFile)<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:767"}
  B11["B11 whole-script override"]
  P2b{"patch.at > derivedLength<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:774"}
  B12["B12 patch override bounds"]
  B13["B13 derive from JSONL"]
  P4{"chunks[chunks.length - 1]?.type !== 'finish'<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:471"}
  B14["B14 unfinished stream rejected"]
  D(["scripts loaded"])
  P3{"providers.length > 0<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1088"}
  B02["B02 routed replay adapter"]
  B03["B03 catch-all waterfall"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "Array.isArray(doc)" --> B11
  P2 -- "object: { patches }" --> P2b
  P2 -- "no sidecar at `overrideFile` (unset, or `existsSync` false)<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:788" --> B13
  P2 -- "no sidecar: derivation continues" --> P4
  P2b -- "yes" --> B12
  P2b -- "no" --> P4
  P4 -- "yes" --> B14
  P4 -- "no" --> D
  D --> P3
  P3 -- "yes" --> B02
  P3 -- "no" --> B03
```

```mermaid
flowchart TD
  E2(["stream(options) — adapter or llm/stream listener"])
  PB{"script === undefined<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1037"}
  B04["B04 unrecorded live session"]
  PE{"entry === undefined<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1063"}
  B05["B05 script exhausted"]
  PF{"last === undefined<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:570"}
  B15["B15 unresolvable placeholder"]
  PA{"options.provider === 'deepseek-official' && providerAccepted(resolved)<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1070"}
  B07["B07 post-2xx acceptance replay"]
  PK{"switch (entry.kind)<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:956"}
  B08["B08 chunks replay"]
  B09["B09 throw replay"]
  B10["B10 hang replay"]
  E3(["assertConsumed() at teardown"])
  P6{"state.cursor < state.entries.length<br/>vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1099"}
  B06["B06 teardown underrun"]
  E2 --> PB
  PB -- "yes" --> B04
  PB -- "no" --> PE
  PE -- "yes" --> B05
  PE -- "no" --> PF
  PF -- "yes" --> B15
  PF -- "no" --> PA
  PA -- "yes" --> B07
  PA -- "no" --> PK
  PK -- "case 'chunks':" --> B08
  PK -- "case 'throw':" --> B09
  PK -- "case 'hang':" --> B10
  E3 --> P6
  P6 -- "yes" --> B06
```

## Invariants and traps

- Binding is by first-call order, not by recorded id: the first *new* live session to call claims the next script, and `nextScript++` happens synchronously at invocation time, so interleaved streams still get distinct scripts and each keeps its own cursor — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1044`.
- A call without `sessionId` shares one anonymous session keyed `'\0anon\0'`, so it lands on the primary script and never advances the binding — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1032`.
- The waterfall listener must not throw: errors for an unrecorded session and an exhausted script live inside the returned async generator, never in the listener body — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1056`.
- `assertConsumed()` is the only detector of a scenario that drove fewer calls than were recorded; dropping the call silently weakens every snapshot assertion — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1093`.
- Child scripts derive from events at or after the inherited cut, so parent chunks are never replayed as child calls; children then sort by `createdAt` with the recorded id only breaking ties — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:825`.
- The primary always sorts first even when a child's timestamp is earlier: the primary is prepended before the sort, and `primary: true` breaks a `createdAt` tie — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:836`.
- A missing child fixture throws `child fixture not found: … — re-record the scenario` rather than falling back to fewer scripts — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:818`.
- Projected fixture rows (no `seq`/`time`) and complete rows cannot mix in one body, and each row must carry both envelope keys or neither; replay synthesizes dense sequences and zero timestamps only for the projected form — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:265`.
- A packed chunk row expands into one logical event per payload element, so `nextSeq` stays dense across `text-chunks`/`reasoning-chunks`/`tool-call-chunks` — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:400`.
- `paceMs` must be a non-negative integer and is a realism knob only: correctness must never depend on chunk timing, and aborting during the wait must cancel the stream like any other abort — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1020`.
- The session format catalog version must equal `SESSION_FORMAT_VERSION` at module load, so a stale catalog fails the import rather than a single mount — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:45`.
- Config validation runs in `apply` before `installLlmReplay`, so an invalid `inputModalities`/`imageRequestTokens`/`systemPromptUpdate`/`toolUpdate`/`badge` fails at load, not at the first model call — `vendor/dsh-harness/packages/test-support/llm-replay/src/index.ts:1199`.

## Verify

```
pnpm run test -- packages/test-support/llm-replay/tests/llm-replay.spec.ts
pnpm run test -- packages/test-support/llm-replay/tests/session-format-corpus.spec.ts
pnpm run test:snapshot -t <scenario-name>
```

## Nested package roots

None — this directory is a leaf; `tests/` holds package-level specs, and no deeper directory owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/test-support/llm-replay`
<!-- study:end -->
