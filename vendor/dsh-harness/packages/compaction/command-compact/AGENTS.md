# command-compact

<!-- study:begin -->
## Scope

The `/compact` slash command: a human-command plugin that turns one argument-free invocation into a synchronous, idle-only compaction through the backend-independent `compactNow` seam, and converts every expected compaction failure into a fixed, human-readable `CommandResult`. Callers get a registered command descriptor, one of a small closed set of result texts (plus `sourceEventSeq` correlation on success), and a teardown that lets in-flight handlers settle. It owns no compaction logic, no persistence, and no model-visible text.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Exported plugin `apply` | `- name: '@deepseek-ai/dsh-command-compact'` in `cordis.yml`, with `commands` and `compaction` composed | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:85` |
| Human command `/compact` | `/compact` from any composed human-command adapter (Web client chat input) | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:87` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | argument rejection | `{ kind: 'error', text: 'Usage: /compact (no arguments)' }`; the backend is never called | `invocation.rawInput.trim().length > 0` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:63` | `/compact now` | whitespace-only input passes the check and runs as plain `/compact` |
| `B02` | no compactable history | `{ kind: 'success', text: 'No compactable history yet.' }`; no event written beyond the command pair | `result === null` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:68` | backend finds no safe useful range and resolves `null` | cross: `dsh-compaction` owns the no-op rule |
| `B03` | successful compaction | `{ kind: 'success', text: 'Compacted {n} history items (~{t} tokens).', sourceEventSeq: result.summarySeq }` | `return {` (unguarded arm; no predicate on this return) | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:69` | `compactNow` resolves `shadowedSeqs` of length 3, `shadowedTokenCount` 42, `summarySeq` 2 → `Compacted 3 history items (~42 tokens).` | default for `/compact`; cross: `dsh-compaction` produces the accounting |
| `B04` | cancelled by the invoking UI | `{ kind: 'error', text: 'Compaction cancelled.' }` | `invocation.signal.aborted` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:75` | the adapter aborts the signal while the backend is summarizing | precedence: checked before the error type, so an aborted request never shows the backend's own code |
| `B05` | unexpected failure propagates | the handler rejects; the adapter logs `command/done` kind `error` with the error's `message` and rethrows to its caller | `throw error` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:77` | backend throws `new TypeError('bug')` → `commands.execute` rejects with that error | not converted to a friendly text; cross: `dsh-commands` owns the settle-on-throw path |
| `B06` | busy | `{ kind: 'error', text: 'Compaction is unavailable because this process has an active compaction, or the agent is not idle.' }` | `case 'busy':` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:26` | `/compact` sent while a compaction marker is live or the agent is mid-turn | cross: `dsh-compaction` classifies `ManualCompactionErrorCode` |
| `B07` | cancelled code | `{ kind: 'error', text: 'Compaction cancelled.' }` | `case 'cancelled':` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:31` | backend rejects `ManualCompactionError('cancelled')` without the signal being aborted | same text as `B04`, different trigger |
| `B08` | changed history | `{ kind: 'error', text: 'The history selected for compaction changed before it could be replaced. The attempt is recorded in the session log.' }` | `case 'changed':` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:33` | another writer mutates the selected span between selection and replacement | |
| `B09` | useless summary | `{ kind: 'error', text: 'Compaction could not produce a useful summary. The attempt is recorded in the session log.' }` | `case 'summary':` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:38` | summarizer returns empty or non-shrinking output | |
| `B10` | unclean commit | `{ kind: 'error', text: 'Compaction did not finish cleanly; some session history may have changed. Inspect the current session state before retrying.' }` | `case 'commit':` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:43` | surface replacement fails after the `compaction/start` marker | |
| `B11` | save failure | `{ kind: 'error', text: 'Compaction finished, but the session could not be saved.' }` | `case 'persistence':` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:48` | session flush fails after a successful summary | |
| `B12` | closed-union backstop | none — the function throws `TypeError` if a code ever reaches it, i.e. no caller-observable outcome today | `default: return assertNever(error.code)` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:54` | no input can take it; a new `ManualCompactionErrorCode` member breaks `typecheck` first | `unreachable`; a removal candidate rather than a behaviour |
| `B13` | command registration | `/compact` appears in `commands.list()` with `definitionId` `@deepseek-ai/dsh-command-compact` and description `Compact older conversation history`; disposal removes it | `export const inject = ['commands', 'compaction']` | `vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:101` | a `cordis.yml` composing `commands`, a compaction backend and this plugin | default for `apply`; missing either injection means the plugin never applies, so no command exists |

## Selection paths

```mermaid
flowchart TD
  APPLY["apply(ctx) with commands + compaction composed<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:85"]
  APPLY -- "registration effect" --> B13["B13 /compact registered"]
  APPLY -- "human submits /compact" --> INVOKE["CommandInvocation<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:87"]
  INVOKE --> P1{"invocation.rawInput.trim().length > 0<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:63"}
  P1 -- "true" --> B01["B01 Usage: /compact (no arguments)"]
  P1 -- "false" --> CALL["await ctx.compaction.compactNow(invocation.agent, invocation.signal, invocation.commandId)<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:67"]
  CALL -- "resolves" --> P2{"result === null<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:68"}
  P2 -- "true" --> B02["B02 No compactable history yet."]
  P2 -- "false" --> B03["B03 Compacted N history items (~T tokens)."]
  CALL -- "throws" --> P3{"invocation.signal.aborted<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:75"}
  P3 -- "true" --> B04["B04 Compaction cancelled."]
  P3 -- "false" --> P4{"error instanceof ManualCompactionError<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:76"}
  P4 -- "false" --> B05["B05 error rethrown to the adapter"]
  P4 -- "true" --> P5{"switch (error.code)<br/>vendor/dsh-harness/packages/compaction/command-compact/src/index.ts:25"}
  P5 -- "case 'busy':" --> B06["B06 busy message"]
  P5 -- "case 'cancelled':" --> B07["B07 Compaction cancelled."]
  P5 -- "case 'changed':" --> B08["B08 changed-history message"]
  P5 -- "case 'summary':" --> B09["B09 useless-summary message"]
  P5 -- "case 'commit':" --> B10["B10 unclean-commit message"]
  P5 -- "case 'persistence':" --> B11["B11 save-failure message"]
  P5 -- "default:" --> B12["B12 assertNever TypeError (unreachable)"]
```

## Invariants and traps

- Cancellation outranks classification: `invocation.signal.aborted` at `src/index.ts:75` is tested before `error instanceof ManualCompactionError` at line 76. An aborted `/compact` reports `Compaction cancelled.` even if the backend rejected with `busy` or `changed`; code-specific texts only appear on non-aborted requests.
- Teardown order is load-bearing: the drain `yield async () => { await Promise.allSettled(active) }` is registered at `src/index.ts:100` *before* `ctx.commands.register` at line 101, so LIFO disposal unregisters `/compact` first and drains already-started handlers second. Moving the register before the drain lets a new invocation enter during teardown; the assertion that disposal stays pending until close/flush settles is `vendor/dsh-harness/packages/compaction/command-compact/tests/command-compact.spec.ts:241`.
- The self-observation promise must swallow rejections: `void operation.then(retire, retire)` at `src/index.ts:93` retires the promise on both settlement paths. A `.then(retire)` alone would create an unhandled mirror of the handler's expected rejection.
- Success `sourceEventSeq` must be a non-negative safe integer or the registry rejects the result at runtime (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:237`); the value here is `result.summarySeq` at `src/index.ts:72`, which is why the type is `SessionSeq`.
- Every invocation is logged by the registry, not here: `command/run` before the handler and `command/done` after settlement (`vendor/dsh-harness/packages/interaction/commands/src/index.ts:373` and `:380`). This package only returns a `CommandResult`; it must not append session events itself.
- All five/six user-visible strings are hardcoded English in `src/index.ts:29-51`. `locale/*.json` carries only `meta.title` (`locale/en.json`), so editing locale files cannot change the messages a user sees — not enforced, a documentation gap.
- The backend call forwards `invocation.commandId` as `compactNow`'s `sourceCommandId` (`src/index.ts:67`), which is what puts `sourceCommandId` on `compaction/*` events; dropping that third argument keeps `/compact` working but breaks correlation with the summary event.

## Verify

```
pnpm vitest run packages/compaction/command-compact
pnpm run typecheck
```

`tests/command-compact.spec.ts` covers registration, argument rejection, accounting, the six code mappings, cancellation, unexpected failures and teardown drain; `tests/loader-composition.spec.ts` boots a real `cordis.yml` through the Loader and asserts the full `command/run` → `compaction/*` → `command/done` sequence.

## Nested package roots

None — this directory is a leaf; `tests/` and `locale/` own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/compaction/command-compact`
<!-- study:end -->
