# @deepseek-ai/dsh-time-context

<!-- study:begin -->
## Scope

This package gives the model a clock. Mounting it as a Cordis plugin adds one durable, source-attributed
`user`-role message to a step's request whenever the step is eligible: the sampled time in a display zone, the
browser-zone instruction for the request, and the elapsed time since the preceding model-visible event. Callers
are the compositions that declare the plugin (`standard`, `cordis`, `ptc`; the shipped Web composition carries
no Host row, see `vendor/dsh-harness/packages/context/time-context/README.md:28`) plus importers of the exported
browser-zone and timestamp helpers. Everything the package decides is either "does a reading get appended" or
"what the appended text says".

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin (`name`/`inject`/`Config`/`apply`) | `ctx.plugin(@deepseek-ai/dsh-time-context, { timeZone?, refreshIntervalMs? })` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:133` |
| `agent/pre-step` waterfall listener | emitted by the agent loop before each step; installed `{ prepend: true }` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:199` |
| `deriveBrowserTimeZoneContext` (exported) | `deriveBrowserTimeZoneContext(messages, enteredTimeZones?)` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:61` |
| `renderBrowserTimeZoneContext` (exported) | `renderBrowserTimeZoneContext(context)` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:81` |
| `reportedBrowserTimeZone` (exported) | `reportedBrowserTimeZone(message)` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:18` |
| `createTimestampFormatter` / `formatTimestamp` (exported) | `formatTimestamp(now, createTimestampFormatter(timeZone), timeZone)` | `vendor/dsh-harness/packages/context/time-context/src/timestamp.ts:31` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | reading appended (default) | one extra `user` message in the request with `source: { kind: 'time-context', form: 'snapshot', sections: [{ name: 'time-context' }] }`, durable in the session log | none of `decision.kind === 'reject' \|\| signal.aborted` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:206`), `lastInjection != null` and `now >= lastInjection` and `now - lastInjection < refreshIntervalMs` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:211-213`), or `!Number.isSafeInteger(refreshIntervalMs) \|\| refreshIntervalMs < 0` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:117`) holds | `vendor/dsh-harness/packages/context/time-context/src/index.ts:236` | first eligible step of a session with `refreshIntervalMs: 0` | default path; message shape pinned by `vendor/dsh-harness/packages/context/time-context/tests/time-context.e2e.ts:62` |
| `B02` | throttled step | no reading appended; the model re-sees the previous reading | `lastInjection != null` and `now >= lastInjection` and `now - lastInjection < refreshIntervalMs` + config `refreshIntervalMs=600000` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:135`) | `vendor/dsh-harness/packages/context/time-context/src/index.ts:213` | two turns 5 minutes apart with default config: 2 `step/start`, 1 reading | `refreshIntervalMs: 0` disables the guard (`vendor/dsh-harness/packages/context/time-context/src/index.ts:209`); `lastInjectionTime` is written by the fold at `vendor/dsh-harness/packages/context/time-context/src/index.ts:188` |
| `B03` | rejected or aborted step | downstream decision returned unchanged, history does not grow | `decision.kind === 'reject' \|\| signal.aborted` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:206` | a guard plugin rejects the step, or the turn is cancelled | runs after `await next()` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:205`), so rejection wins over injection |
| `B04` | first-step baseline | elapsed clause reads "Elapsed since the preceding model-visible message: …" and measures from `lastMessageTime` | `step === 1` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:216` | turn 2, step 1, 61 s after the user message | wording at `vendor/dsh-harness/packages/context/time-context/src/index.ts:108`; later steps read `lastTurnInjectionTime` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:217-218`) and say "step context" |
| `B05` | unavailable baseline | elapsed clause reads "…: unavailable." | `previous === undefined` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:107` | projection mounted cold on a session whose first step has no committed message | three reachable cases: first step, turn boundary, exhausted event lookup (`vendor/dsh-harness/packages/context/time-context/tests/time-context.spec.ts:198`) |
| `B06` | load rejected on bad config | `apply` rejects with `TypeError`, the plugin never registers; the Loader reports the failure | `!Number.isSafeInteger(refreshIntervalMs) \|\| refreshIntervalMs < 0` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:117` | `refreshIntervalMs: -1` | an unresolvable `timeZone` rejects the same way with a different message (`vendor/dsh-harness/packages/context/time-context/src/index.ts:140-144`) |
| `B07` | open-turn state reset | projection state becomes `lastTurnInjectionTime: null`, `browserTurn: <turn>`, `browserTimeZones: []` — a new turn inherits neither the previous turn's zones nor its baseline | `event.type === 'turn/start'` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:170` | turn 1 in `Asia/Shanghai`, turn 2 in `America/New_York` → the set holds only the new zone | durable: projection row `timeContext`, `stateVersion: 3` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:160`) |
| `B08` | open-turn zone recorded | the zone joins `browserTimeZones` in encounter order, so a second distinct zone makes the next reading `mixed` | `state.browserTurn !== null && timeZone !== undefined && !state.browserTimeZones.includes(timeZone)` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:182` | user message with `clientTimeZone: 'Asia/Shanghai'`, then a steering message with `'America/New_York'` | dedupes; stores the raw value, validation is request-time (`vendor/dsh-harness/packages/context/time-context/tests/time-context.spec.ts:485`) |
| `B09` | zones from this step | browser context derived from `decision.messages` only, i.e. the messages this step would send | `state.browserTurn === turn` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:219` | second step of the open turn | |
| `B10` | zones from a turn-boundary scan | committed `user/message` zones of that turn are prepended to the proposed messages, so an earlier steering message can make the request `mixed` | `event?.type === 'turn/start' && event.data.turn === turn` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:90` | a step for turn 1 after turn 2 already opened | the scan returns proposed-only when no record matches (`vendor/dsh-harness/packages/context/time-context/src/index.ts:95`) |
| `B11` | mixed-zone instruction | text "Browser time zone for this request: mixed [\"A\",\"B\"]. Ask the user to clarify otherwise-unqualified dates and times." | `case 'mixed':` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:86` | steering message from another zone | zones are sorted and deduped before this point (`vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:69`) |
| `B12` | missing-zone instruction | text "Browser time zone for this request: unavailable. Ask the user to clarify otherwise-unqualified dates and times." | `case 'missing':` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:89` | headless turn: no `user-rpc` source with `clientTimeZone` | |
| `B13` | interpret-in-zone instruction | text "Browser time zone for this request: &lt;zone&gt;. Interpret otherwise-unqualified dates and times in this zone." | `case 'resolved':` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:83` | one distinct `Asia/Shanghai` zone in the open turn | |
| `B14` | reported zone rejected | request preparation throws, the step fails, no reading is appended | `case 'unsupported':` | `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:39` | `clientTimeZone: '+08:00'` → "must be canonical UTC or IANA Area/Location" | accepted-but-noncanonical throws at `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:34`; fires only when an injection is due (see traps) |
| `B15` | display zone selected | the trailing `[Zone]` and numeric offset of the timestamp follow the browser zone when resolved, otherwise the configured or process zone | `browser.kind === 'resolved' ? browser.timeZone : fallbackTimeZone` | `vendor/dsh-harness/packages/context/time-context/src/index.ts:222` | Web request in `Asia/Shanghai` stamps `+08:00[Asia/Shanghai]`; a headless run stamps the process zone | fallback formatter created once at load (`vendor/dsh-harness/packages/context/time-context/src/index.ts:146`) |

Excluded, because the caller cannot tell: the per-zone formatter cache
(`vendor/dsh-harness/packages/context/time-context/src/index.ts:150`) is caching; the `assertNever` default arms
(`vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:49`,
`vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:93`) are type-exhaustiveness only; the
`lastMessageTime` fold writes (`vendor/dsh-harness/packages/context/time-context/src/index.ts:178`,
`vendor/dsh-harness/packages/context/time-context/src/index.ts:193`) change no text beyond `B04`/`B05`; zero-unit
omission in `formatDuration` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:77-80`) is part of
those rows' wording.

## Selection paths

```mermaid
flowchart TD
  L0(["apply(ctx, config)<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:133"]) --> D0{"!Number.isSafeInteger(refreshIntervalMs) || refreshIntervalMs < 0<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:117"}
  D0 -- "yes" --> B06["B06 load rejected, plugin never registers"]
  D0 -- "no" --> S0(["session projection 'timeContext' fold<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:158"])
  S0 --> D12{"event.type === 'turn/start'<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:170"}
  D12 -- "yes" --> B07["B07 new turn: baseline and zone set cleared"]
  D12 -- "no" --> D13{"state.browserTurn !== null && timeZone !== undefined && !state.browserTimeZones.includes(timeZone)<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:182"}
  D13 -- "yes" --> B08["B08 zone joins the open turn's set"]
  E1(["agent/pre-step (turn, step, signal)<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:199"]) --> D1{"decision.kind === 'reject' || signal.aborted<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:206"}
  D1 -- "yes" --> B03["B03 rejected or aborted step: nothing appended"]
  D1 -- "no" --> D2{"lastInjection != null && now - lastInjection < refreshIntervalMs<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:213"}
  D2 -- "yes" --> B02["B02 throttled: no new reading"]
  D2 -- "no" --> D3{"step === 1<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:216"}
  D3 -- "yes" --> D4{"previous === undefined<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:107"}
  D4 -- "yes" --> B05["B05 elapsed: unavailable"]
  D4 -- "no" --> B04["B04 elapsed since the model-visible message"]
  D3 -- "no" --> B01["B01 default: append one time-context user message"]
  B05 --> B01
  B04 --> B01
```

```mermaid
flowchart TD
  Z0(["selected messages for the step<br/>vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:61"]) --> D5{"state.browserTurn === turn<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:219"}
  D5 -- "yes" --> B09["B09 zones from this step's messages"]
  D5 -- "no" --> D6{"event?.type === 'turn/start' && event.data.turn === turn<br/>vendor/dsh-harness/packages/context/time-context/src/index.ts:90"}
  D6 -- "yes, or no record" --> B10["B10 zones from the turn-boundary scan"]
  B09 --> V0{"switch (resolved.reason)<br/>vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:38"}
  B10 --> V0
  V0 -- "accepted" --> K0{"switch (context.kind)<br/>vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:82"}
  V0 -- "unsupported" --> B14["B14 reported zone rejected"]
  K0 -- "resolved" --> B13["B13 interpret in this zone"]
  K0 -- "mixed" --> B11["B11 ask the user to clarify (mixed)"]
  K0 -- "missing" --> B12["B12 ask the user to clarify (unavailable)"]
  B13 --> B15["B15 display zone: browser zone else fallback"]
  B11 --> B15
  B12 --> B15
```

## Invariants and traps

- The reading is composed from state captured **before** it is appended: `stateOf(agent.session)` at
  `vendor/dsh-harness/packages/context/time-context/src/index.ts:208`, the message created at
  `vendor/dsh-harness/packages/context/time-context/src/index.ts:236`. Reading the projection after the append
  would make the new injection its own throttle baseline.
- The listener runs `await next()` first (`vendor/dsh-harness/packages/context/time-context/src/index.ts:205`) and
  returns the downstream decision untouched on reject/abort
  (`vendor/dsh-harness/packages/context/time-context/src/index.ts:206`), so a rejected step never grows the log.
- Browser zones are validated at request time, not at record time: an invalid `clientTimeZone` is stored raw in
  `browserTimeZones` (`vendor/dsh-harness/packages/context/time-context/src/index.ts:182`) and only throws when a
  reading is actually due — throttled and rejected steps never validate
  (`vendor/dsh-harness/packages/context/time-context/tests/time-context.spec.ts:485`). A malformed zone therefore
  fails the request that first needs it, not the message that carried it.
- A resolved browser zone overrides the configured `timeZone`; the fallback is used only for `mixed`/`missing`
  (`vendor/dsh-harness/packages/context/time-context/src/index.ts:222`). The fallback formatter is created once at
  load (`vendor/dsh-harness/packages/context/time-context/src/index.ts:146`) and cached per zone
  (`vendor/dsh-harness/packages/context/time-context/src/index.ts:150`) for the plugin instance's lifetime.
- `source.kind` must stay equal to the plugin's exported `name` (`'time-context'`): the projection identifies its
  own injections by it (`vendor/dsh-harness/packages/context/time-context/src/index.ts:177`), the throttle reads
  the time it recorded (`vendor/dsh-harness/packages/context/time-context/src/index.ts:188`), and
  `MessageSourceMap` is declared against it (`vendor/dsh-harness/packages/context/time-context/src/index.ts:16`).
  A rename orphans every persisted row and every consumer attribution.
- The projection row is versioned: `stateVersion: 3` with the zod schema at
  `vendor/dsh-harness/packages/context/time-context/src/index.ts:160` and
  `vendor/dsh-harness/packages/context/time-context/src/index.ts:35`. Changing a field without bumping the version
  leaves persisted `timeContext` rows the new schema cannot interpret.
- The timestamp text is durable model-visible output: `hourCycle: 'h23'` and `timeZoneName: 'longOffset'`
  (`vendor/dsh-harness/packages/context/time-context/src/timestamp.ts:19-20`) plus the `GMT`→`GMT+00:00` rewrite
  (`vendor/dsh-harness/packages/context/time-context/src/timestamp.ts:35`) make UTC render as `+00:00`. Changing
  any of it changes the meaning of every reading in every replay.
- The injected message must keep `form: 'snapshot'` and a named `sections` entry
  (`vendor/dsh-harness/packages/context/time-context/src/index.ts:238`); the e2e asserts the reading never leaks
  into `request/header` (`vendor/dsh-harness/packages/context/time-context/tests/time-context.e2e.ts:78`).
- `mixed` zone order is lexicographic because the set is sorted at
  `vendor/dsh-harness/packages/context/time-context/src/request-zone.ts:69`; snapshot assertions depend on it.
- The listener is installed with `prepend: true` and awaits the projection registration
  (`vendor/dsh-harness/packages/context/time-context/src/index.ts:203`); `ctx.fiber.assertActive()` at
  `vendor/dsh-harness/packages/context/time-context/src/index.ts:204` makes a disposed owner throw instead of
  injecting into a dead request — not enforced by a type.

## Verify

```
cd vendor/dsh-harness && pnpm vitest run packages/context/time-context/tests
cd vendor/dsh-harness && pnpm run test:e2e -- -t "time-context headless smoke"
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` `locale/*.json` localizes `README.md`
only, and `tests/` is fixture support, not a surface.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/context/time-context`
<!-- study:end -->
