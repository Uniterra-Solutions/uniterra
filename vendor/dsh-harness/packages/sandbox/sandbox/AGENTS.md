# @deepseek-ai/dsh-sandbox

<!-- study:begin -->
## Scope

This package owns the sandbox seam's *shared vocabulary*: the per-call file-effect policy types and the fail-closed `SandboxUnavailableError`/`SandboxPreparationError` classes that providers throw, the strictly-wider escalation ladder and the approval choreography every confined tool family delegates to, the writable-root derivation that both the Seatbelt/bwrap/Landlock dialects and the in-process filesystem fence reuse, and the runner-failure/denial classifiers over a child's stderr. A caller mounts a concrete provider (a sibling package) behind `ctx.sandbox`, then gets from this package: the mode names, the argv wrapper contract, the denial/hint strings the model reads, the error codes it routes on, and the allow-list that decides whether a write inside the workspace is permitted.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `approveEscalation` (B01–B07) | `approveEscalation({requestedMode, justification, effectiveMode, subject}, {approver, agent, callId, toolName, signal})` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:209` |
| exported fn `validateEscalationArgs` (B08) | `validateEscalationArgs(args.sandbox_permissions, justification)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:88` |
| exported fn `workspaceWritableRoots` (B09, B10, B11) | `workspaceWritableRoots(policy)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:87` |
| exported fn `writableRoots` (B09 notes, B10 notes) | `writableRoots(policy)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:103` |
| exported fn `canonicalPath` (B11 notes) | `canonicalPath(path)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:62` |
| exported fn `classifyRunnerFailure` (B12, B13) | `classifyRunnerFailure(exitCode, stderr, rules)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:65` |
| exported fn `matchesSignature` (B13 notes) | `matchesSignature(exitCode, stderr, signatures)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:96` |
| exported fn `isRunnerSpawnFailure` (B14) | `isRunnerSpawnFailure(error, runnerProgram, workdir)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:33` |
| abstract `SandboxProvider.confine` (no local branch — abstract, every provider owns its own) | `ctx.sandbox.confine(argv, policy, signal)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:225` |
| error `SandboxUnavailableError` (B15) | `new SandboxUnavailableError(mode, detail?)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:148` |

## Branches

The table is capped at 15 rows, so the text builders (`sandboxDenialMarker`, `escalationHintMarker`, `sandboxPermissionsDescription`, `escalationDisplayReason`) are excluded: they return a fixed string with no decision inside them (the only conditional, the eight-locale map at `vendor/dsh-harness/packages/sandbox/sandbox/src/locales.ts:49`, always fills all eight keys). Coverage of `writableRoots`, `canonicalPath` and `matchesSignature` is folded into the notes of the rows they share a predicate with.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | repeat the effective mode | returns the same mode, no approval prompt, no audit request | `mode === effectiveMode` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:211` | `requestedMode: 'workspace-write'` under effective `workspace-write` | a repeat is not an escalation; the ladder is never consulted |
| `B02` | non-wider target | throws `SANDBOX_ESCALATION_INVALID_ARGUMENT` before anything runs | `!(WIDER_MODES[effectiveMode] ?? []).includes(mode as SandboxMode)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:215` | `requestedMode: 'read-only'` under effective `workspace-write`, or any target under `danger-full-access` | `WIDER_MODES` has no `danger-full-access` key (`vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:64`), so nothing escalates out of it |
| `B03` | no approval route | throws `SANDBOX_ESCALATION_UNAVAILABLE`, command never runs | `approval.approver === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:221` | a composition without `ctx.approval` | second guard `approval.agent === undefined` (`vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:227`) throws the same code with an agent-specific message |
| `B04` | one-shot grant (the default path) | the approval prompt is raised with the verbatim justification, and an `allowed-once` answer returns the wider mode for this call only | `case 'allowed-once': return mode as SandboxMode` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:246` | tool-bash `sandbox_permissions: 'danger-full-access'` + justification, user approves | request assembled at `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:235`; the audit reason carries the target mode (`:239`) |
| `B05` | user rejected | throws `SANDBOX_ESCALATION_REJECTED`; the operation stays denied and the model is told to stop | `case 'rejected':` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:247` | user clicks decline on the prompt | message names the subject noun (`command` vs `operation`) |
| `B06` | cancelled | rethrows the call's own abort reason when the tool call was aborted, else throws `SANDBOX_ESCALATION_CANCELLED` | `case 'cancelled':` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:252` | prompt dismissed while the turn is still live → `CANCELLED`; turn interrupted → `AbortError` | precedence: `approval.signal?.throwIfAborted()` (`:254`) runs before the throw so the registry records an aborted call |
| `B07` | no approval channel | throws `SANDBOX_ESCALATION_UNAVAILABLE` | `case 'unavailable':` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:256` | approval service composed but no interactive client attached | `default: return assertNever(outcome, 'EscalationOutcome')` (`:261`) makes a new outcome a compile failure |
| `B08` | malformed escalation arguments | throws `SANDBOX_ESCALATION_INVALID_ARGUMENT`; otherwise returns `void` and the caller proceeds (default) | `sandboxPermissions !== undefined && justification === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:89` | `sandbox_permissions: 'workspace-write'` with no `justification` | mirrored case `justification !== undefined && sandboxPermissions === undefined` (`:92`) and blank reason `justification.trim().length === 0` (`:95`) throw the same code |
| `B09` | no writable roots | returns `[]`; a `read-only` fence therefore permits only required sinks | `policy.mode !== 'workspace-write'` | `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:88` | `read-only` policy passed to the fs fence | `writableRoots` repeats the guard at `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:104` |
| `B10` | workspace-write allow-list (the default path) | returns canonical, deduplicated `[workspaceRoot, ...additionalWritableRoots]`; backends bind exactly these | absence of the `policy.mode !== 'workspace-write'` guard | `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:90` | `{mode:'workspace-write', workspaceRoot:'/repo', additionalWritableRoots:['/data']}` → `['/repo','/data']` | `writableRoots` appends `canonicalPath('/tmp')` and `canonicalPath(tmpdir())` (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:105`); this extra root set is what Windows process confinement ignores |
| `B11` | symlinked or missing extra root | throws `SandboxInvalidRootError` (`SANDBOX_INVALID_ROOT`), so the call fails instead of silently granting less | `relative(path, physical) !== ''` | `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:46` | `additionalWritableRoots: ['/tmp']` on darwin (resolves to `/private/tmp`) | same class for a non-directory `if (!directory) throw` (`:45`) and for an unreadable path (`:42`); the `workspaceRoot` itself is only canonicalized, never rejected — `canonicalPath` returns the spelling as-is when `realpathSync.native` throws (`} catch {`, `vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:69`) |
| `B12` | no runner-failure evidence (the default path) | returns `undefined`; the consumer treats the failure as the command's own, never as a broken sandbox | `exitCode === null \|\| exitCode === 0` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:70` | command exits `1` with ordinary stderr | exit status alone never proves runner failure, so `0`/signal termination stop classification here |
| `B13` | fatal runner diagnostic | returns `{detail: <the matching stderr line>}`; the consumer raises `SANDBOX_UNAVAILABLE` with ` Runner failure: <detail>` | `fatalSignatures.some(signature => lowered.includes(signature))` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:83` | bwrap dies with `bwrap: setting up uid map: Permission denied` | order matters: exact-line `informationalLines` exclusion first (`:82`) and the `allowedExitCodes` gate first (`:73`); `matchesSignature` is the same test without the informational exclusion (`vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:97`, `:99`) |
| `B14` | spawn failure not attributed to the runner (the default path) | returns `false`; the spawn error surfaces as the command's failure, not as missing confinement | `runnerProgram === undefined \|\| !isUsableWorkdir(workdir)` | `vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:38` | `ENOENT` because the caller's cwd was deleted | attribution also requires `path !== runnerProgram` to be false (`:45`) and `syscall === 'spawn'` or `spawn <runnerProgram>` (`:46`); only `EACCES`/`ENOENT` qualify (`:6`) |
| `B15` | fail-closed error text | `undefined` detail yields the base message naming bubblewrap/Landlock/sandbox-exec/ACL; a supplied detail appends ` Runner failure: <detail>` | `detail === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:156` | `new SandboxUnavailableError('workspace-write', 'bwrap: execvp: No such file')` | the message is model-visible and pinned; `SANDBOX_UNAVAILABLE` is the code consumers route on (`vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:141`) |

## Selection paths

```mermaid
flowchart TD
  E1(["approveEscalation()<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:209"])
  P1{"mode === effectiveMode<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:211"}
  B01["B01 repeat the effective mode"]
  P2{"!(WIDER_MODES[effectiveMode] ?? []).includes(mode as SandboxMode)<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:215"}
  B02["B02 non-wider target"]
  P3{"approval.approver === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:221"}
  B03["B03 no approval route"]
  OUT{"switch (outcome)<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:243"}
  B04["B04 one-shot grant"]
  B05["B05 user rejected"]
  B06["B06 cancelled"]
  B07["B07 no approval channel"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> OUT
  OUT -- "case allowed-once" --> B04
  OUT -- "case rejected" --> B05
  OUT -- "case cancelled" --> B06
  OUT -- "case unavailable" --> B07
```

```mermaid
flowchart TD
  V0(["validateEscalationArgs()<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:88"])
  V1{"sandboxPermissions !== undefined && justification === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:89"}
  B08["B08 malformed escalation arguments"]
  VOK["returns void: the caller proceeds"]
  V0 --> V1
  V1 -- "yes" --> B08
  V1 -- "no" --> VOK

  R0(["workspaceWritableRoots()<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:87"])
  R1{"policy.mode !== 'workspace-write'<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:88"}
  B09["B09 no writable roots"]
  R2{"relative(path, physical) !== ''<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:46"}
  B11["B11 symlinked or missing extra root"]
  B10["B10 workspace-write allow-list"]
  R0 --> R1
  R1 -- "yes" --> B09
  R1 -- "no" --> R2
  R2 -- "yes" --> B11
  R2 -- "no" --> B10

  C0(["classifyRunnerFailure()<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:65"])
  C1{"exitCode === null || exitCode === 0<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:70"}
  B12["B12 no runner-failure evidence"]
  C2{"fatalSignatures.some(signature => lowered.includes(signature))<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:83"}
  B13["B13 fatal runner diagnostic"]
  C3["undefined: no fatal evidence"]
  C0 --> C1
  C1 -- "yes" --> B12
  C1 -- "no" --> C2
  C2 -- "yes" --> B13
  C2 -- "no" --> C3

  S0(["isRunnerSpawnFailure()<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:33"])
  S1{"runnerProgram === undefined || !isUsableWorkdir(workdir)<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:38"}
  B14["B14 spawn failure not attributed to the runner"]
  S2["true: path and syscall identify the runner"]
  S0 --> S1
  S1 -- "yes" --> B14
  S1 -- "no" --> S2

  X0(["new SandboxUnavailableError(mode, detail?)<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:148"])
  X1{"detail === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:156"}
  B15["B15 fail-closed error text"]
  X2["runner failure appended to the message"]
  X0 --> X1
  X1 -- "yes" --> B15
  X1 -- "no" --> X2
```

## Invariants and traps

- **Escalation is decided at execution, never by the schema.** The advertised enum is the whole closed target vocabulary (`ESCALATION_TARGETS`, `vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:77`) and the strictly-wider check runs against the call's effective mode (`:215`). Narrowing the advertised enum to "wider than the composition default" strands a session whose effective mode sits below it.
- **Repeat-before-widen ordering.** `mode === effectiveMode` is checked before the ladder (`vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:211`); reordering it would turn an idempotent retry into an approval prompt.
- **Abort beats the cancellation code.** `approval.signal?.throwIfAborted()` must stay immediately before the `CANCELLED` throw (`vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:254`), otherwise an interrupted call is reported as a user decision.
- **Justifications are verbatim everywhere.** The model's sentence reaches the audit reason unsanitized (`vendor/dsh-harness/packages/sandbox/sandbox/src/escalation.ts:239`) and every one of the eight locale strings (`vendor/dsh-harness/packages/sandbox/sandbox/src/locales.ts:49`); translating it breaks the audit trail.
- **Canonicalize, then dedupe.** Roots are `realpathSync.native`d before the `Set` (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:68`, `:90`), because a lexical realpath collapses `..` differently than the enforcement layers do.
- **Extra roots are revalidated per call**, not once at configuration (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:36`); the workspace root itself is not validated, so a nonexistent workspace silently grants nothing.
- **Informational lines are excluded by exact full-line, case-insensitive equality** before fatal matching (`vendor/dsh-harness/packages/sandbox/sandbox/src/diagnostics.ts:74`, `:82`); substring-matching them would swallow real fatal lines.
- **Runner failure and denial are different findings.** `runnerFailureRules` are checked before `denialSignatures` (`vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:129`); denial signatures are per-backend dialect, never a union (`vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:125`), and the two lists ride the same wrapped argv (`:132`).
- **Fail closed is the provider's obligation, not this package's.** `confine` must return enforcing argv or reject (`vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:225`) — not enforced here; each backend implements it.
- **One service name, one provider per context.** `super(ctx, 'sandbox')` (`vendor/dsh-harness/packages/sandbox/sandbox/src/index.ts:210`); two backends in one context collide, and callers choose policy per call, not backend.

## Verify

```
# from vendor/dsh-harness — no build needed for the source-plane specs
pnpm vitest run packages/sandbox/sandbox/tests
pnpm run typecheck
```

`tests/escalation.spec.ts`, `tests/roots.spec.ts`, `tests/diagnostics.spec.ts`, and `tests/vocabulary.spec.ts` pin the rows above; the escalation spec asserts the ordering and the verbatim texts because both tool families delegate here.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

Boundary note for the round planner: the abstract `confine` is implemented by sibling (not nested) packages `vendor/dsh-harness/packages/sandbox/sandbox-local/`, `vendor/dsh-harness/packages/sandbox/sandbox-policy/`, and `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/`, each of which owns its own entry-point rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/sandbox/sandbox`
<!-- study:end -->
