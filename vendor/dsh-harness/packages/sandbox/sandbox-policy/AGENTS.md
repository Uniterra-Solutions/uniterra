# sandbox-policy

<!-- study:begin -->
## Scope

This package is the one policy home every sandbox-enforcing capability consults: it turns deployment config plus one live Session into a complete `SandboxExecutionPolicy` (mode, absolute workspace root, extra writable directories, session id), and it contributes the same policy as the `sandbox:policy` runtime-context text each model request sees. It also owns the only write path for a session's mode switch (one log-only `sandbox/mode` event) and the `sandboxMode` projection unit that folds it back. It enforces nothing itself — the resolved policy is a data value handed to filesystem, bash, and terminal backends.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin load (constructor + init) | `ctx.plugin(SandboxPolicyService, { mode, workspaceRoot, additionalWritableRoots })` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:157` |
| Service `resolve` | `ctx.sandboxPolicy.resolve({ session, mode })` per capability call | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:208` |
| Service `registerWritableRoot` | `ctx.sandboxPolicy.registerWritableRoot(session, directory)` → disposer | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:244` |
| Service `overrideOf` | `ctx.sandboxPolicy.overrideOf(session)` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:268` |
| Exported function `setSandboxMode` | `setSandboxMode(session, mode)` (UI switch, delegation seed) | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/session-mode.ts:53` |
| Exported constant `SANDBOX_MODES` | option advertisement / untrusted-string validation | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/session-mode.ts:42` |
| Projection unit `sandboxMode` | folded from each `sandbox/mode` event in the session log | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:174` |
| systemPrompt context `sandbox:policy` | every `systemPrompt.assemble({ agent })` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:183` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config mode default | `defaultMode` (and every resolved mode with no session override) is `read-only` | `.default('read-only')` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:138` | `ctx.plugin(SandboxPolicyService, {})` | default; consumed directly as `ctx.sandboxPolicy.defaultMode` by `terminal-bash`, `fs-ssh`, `bash-sandbox` |
| `B02` | workspace root fallback | `workspaceRoot` is the process cwd, resolved absolute, when config supplies none | `config.workspaceRoot ?? process.cwd()` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:164` | load with no `workspaceRoot`; agentless `resolve()` returns `process.cwd()` | default for this field |
| `B03` | invalid deployment root | plugin load rejects with `sandbox-policy: workspace root must be an absolute execution-world path…`; `ctx.get('sandboxPolicy')` stays `undefined` | `!isExecutionWorldPath(workspaceRoot)` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:165` | `workspaceRoot: 'relative/workspace'` or `'/x\0y'` | predicate is `isAbsolute(path) && !path.includes('\0')` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:40`) |
| `B04` | invalid extra writable root | throws `sandbox-policy: writable directories must be absolute execution-world paths without NUL bytes`; at load the service never mounts, at `registerWritableRoot` no grant is installed | `!isAbsolute(root) \|\| root.includes('\0')` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:53` | `additionalWritableRoots: ['relative/extra']`; `registerWritableRoot(s, '/memory\0invalid')` | local call sites `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:169` (config) and `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:245` (registration) |
| `B05` | grants deduped and frozen | resolved `additionalWritableRoots` collapses duplicates and is `Object.isFrozen`; later mutation of the configured array is invisible | `Object.freeze([...new Set(roots)])` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:57` | configured `['/a','/a']` → resolved `['/a']` | empty/absent input instead yields no key at all (`roots === undefined \|\| roots.length === 0`, `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:51`) and no prompt sentence (`B14`) |
| `B06` | approved explicit mode wins | resolved `mode` is the grant's mode for that one call, workspace root still the session's | `request.mode ??` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:215` | `resolve({ session, mode: 'danger-full-access' })` while the session logged `read-only` | highest precedence; an escalation grant must not be reordered below the fold |
| `B07` | session override recorded in log | resolved `mode` is the last `sandbox/mode` mode of that session, and `overrideOf` returns it | `return this.sandboxModeProjectionHandle.stateOf(session) ?? undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:269` | `setSandboxMode(s, 'read-only')` then `resolve({ session: s })` → `read-only` | the fold itself: `event.type === 'sandbox/mode' ? event.data.mode : state` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:179`); `init: () => null` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:178`) means "no override" |
| `B08` | deployment default mode | resolved `mode` is `defaultMode`; `sessionId` omitted only when the call names no session | `?? this.defaultMode` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:215` | `resolve({})` with config `mode: 'workspace-write'` and no session → `{ mode: 'workspace-write', workspaceRoot: '<fallback>' }` | default path of `resolve` |
| `B09` | session cwd is the workspace boundary | resolved `workspaceRoot` is the session's immutable cwd, in execution-world spelling (never canonicalized here) | `return cwd` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:229` | session created with `cwd: '/projects/../projects/current'` → that exact string | `workspaceRoot` field at `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:216`; consumers canonicalize on their own host |
| `B10` | session without cwd | resolved `workspaceRoot` is the configured fallback root | `if (cwd === undefined) return this.workspaceRoot` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:225` | `resolve({ session: Session.create(SessionId('x')) })` (header has no `cwd`) → configured root | also the path for agentless calls |
| `B11` | invalid session cwd | throws `SandboxInvalidRootError` / code `SANDBOX_INVALID_ROOT`, message `…the Session working directory must be an absolute execution-world path without NUL bytes` | `!isExecutionWorldPath(cwd)` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:226` | session `cwd: '/invalid\0session'` on `resolve` | error class owned by `@deepseek-ai/dsh-sandbox` (`vendor/dsh-harness/packages/sandbox/sandbox/src/roots.ts:23`), thrown at `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:227` |
| `B12` | live session registration extends grants | resolved list is configured roots first, then that Session's registered directories; other Sessions and agentless calls see configured only | `session === undefined ? undefined : this.writableRootRegistrations.get(session)` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:210` | `registerWritableRoot(first, '/memory')` with configured `['/shared']` → `['/shared','/memory']` for `first`, `['/shared']` for `second` | merge at `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:213`; runtime-only (`WeakMap`, `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:154`), so a resumed Session gets none; disposal removes only its own key (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:256`) |
| `B13` | read-only policy text | model context says the file sandbox cannot modify files, plus the "do not refuse, try the tool" instruction | `case 'read-only':` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:64` | session whose resolved mode is `read-only` | contributed only when an agent is present; without one the context text is `''` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:189`) |
| `B14` | workspace-write policy text | model context names the exact session workspace, and appends `Additional writable directories: [...]` plus the Windows file-tools-only sentence only when grants exist | `additional === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:67` | `workspace-write` session at `/projects/current` with no extra roots | base sentence `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:70`; the extra sentence must stay inside `workspace-write` — `read-only` grants nothing |
| `B15` | danger-full-access policy text | model context says the file sandbox does not restrict file modifications | `case 'danger-full-access':` | `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:73` | `setSandboxMode(s, 'danger-full-access')` then the next assembly | `switch (policy.mode)` is `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:62`; its `default` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:75`) is a v8-ignored exhaustiveness guard and is unreachable |

Excluded, because the caller cannot tell which way it went: lazy creation of the per-Session grant map (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:248`) and its empty-map cleanup (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:256`) — only internal map size changes, no resolved value differs beyond `B12`; the `default`/`never` arm of `renderPolicyContext` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:75`) — typed closed union, `unreachable`; `registerWritableRoot`'s `Symbol()` key (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:252`) — only matters to the disposer identity already covered by `B12`.

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(SandboxPolicyService, config)"])
  P1{".default('read-only')<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:138"}
  P2{"config.workspaceRoot ?? process.cwd()<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:164"}
  P3{"!isExecutionWorldPath(workspaceRoot)<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:165"}
  P4{"!isAbsolute(root) || root.includes('\0')<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:53"}
  B01["B01 config mode default read-only"]
  B02["B02 workspace root falls back to process.cwd()"]
  B03["B03 invalid deployment root rejects the load"]
  B04["B04 invalid extra root throws, no grant"]
  B05["B05 grants deduped and frozen"]
  N1["configured extras kept as spelled"]
  E1 --> P1
  P1 -- "omitted" --> B01
  E1 --> P2
  P2 -- "undefined" --> B02
  E1 --> P3
  P3 -- "relative or NUL" --> B03
  E1 --> P4
  P4 -- "invalid" --> B04
  P4 -- "absolute, NUL-free" --> B05
  P4 -- "empty or absent" --> N1
```

```mermaid
flowchart TD
  E2(["ctx.sandboxPolicy.resolve({ session, mode })"])
  P5{"request.mode ??<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:215"}
  P6{"stateOf(session) ?? undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:269"}
  P7{"cwd === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:225"}
  P8{"!isExecutionWorldPath(cwd)<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:226"}
  P9{"session === undefined ? undefined : this.writableRootRegistrations.get(session)<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:210"}
  B06["B06 approved explicit mode wins"]
  B07["B07 session's last sandbox/mode wins"]
  B08["B08 deployment default mode"]
  B09["B09 session cwd is the boundary"]
  B10["B10 session without cwd uses fallback root"]
  B11["B11 invalid session cwd raises SANDBOX_INVALID_ROOT"]
  B12["B12 live session registration extends grants"]
  N2["configured roots only"]
  E2 --> P5
  P5 -- "set" --> B06
  P5 -- "unset" --> P6
  P6 -- "logged override" --> B07
  P6 -- "null" --> B08
  E2 --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> P8
  P8 -- "relative or NUL" --> B11
  P8 -- "absolute" --> B09
  E2 --> P9
  P9 -- "live grant" --> B12
  P9 -- "no grant" --> N2
  E3(["systemPrompt.assemble({ agent }) → sandbox:policy"])
  P10{"switch (policy.mode)<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:62"}
  P11{"additional === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:67"}
  B13["B13 read-only policy text"]
  B14["B14 workspace-write text plus extra directories"]
  B15["B15 danger-full-access policy text"]
  N3["workspace-write sentence without the extra clause"]
  E3 --> P10
  P10 -- "read-only" --> B13
  P10 -- "workspace-write" --> P11
  P10 -- "danger-full-access" --> B15
  P11 -- "grants defined" --> B14
  P11 -- "undefined" --> N3
```

## Invariants and traps

- Paths are kept in execution-world spelling and are never canonicalized here: `this.workspaceRoot = workspaceRoot` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:168`) and `return cwd` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:229`). Adding a `resolve()`/`realpath`/`normalize` on the way in breaks remote and symlink-sensitive roots; the enforcing provider canonicalizes on its own host, per `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:163`.
- Mode precedence is exactly `request.mode` > session fold > `defaultMode`, one expression at `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:215`. Moving the fold above `request.mode` silently disables approved escalation grants.
- Configured extra roots are detached and frozen at construction (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:57`, `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:169`), so mutating the caller's array after load is intentionally invisible.
- `registerWritableRoot` validates the spelling before installing anything (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:245`), so a rejected call leaves no grant behind; the disposer removes only its own `Symbol` key and drops the Session entry when empty (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:254`–`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:257`).
- Session grants are runtime-only `WeakMap` state (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:154`), never restored from the log: a resumed or forked Session (new object, even with the same id) gets configured roots only. Re-register on resume.
- The mode switch is its event: `session.append('sandbox/mode', { mode })` (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/session-mode.ts:54`) is the only write path; `overrideOf` reads the projection, never a side store. Nothing else may set mode state.
- `sandbox:policy` text must stay byte-stable for unchanged policy: the workspace-write sentence carries only `JSON.stringify(policy.workspaceRoot)` and the grant list (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:70`). Adding a host temp path or platform-derived value breaks the cache-stability assertion in `vendor/dsh-harness/packages/sandbox/sandbox-policy/tests/policy.spec.ts:320`.
- The extra-directories sentence carries a Windows caveat inline (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:69`) and appears only under `workspace-write`; `read-only` grants nothing and must not advertise grants.
- Empty text, not a missing context, is what `systemPrompt.assemble()` sees without an agent: `vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:189` returns `''`.
- Policy resolution is per call — an already-resolved policy or a running process keeps its grants after disposal (`vendor/dsh-harness/packages/sandbox/sandbox-policy/src/index.ts:202` documents this); no line enforces refresh.

## Verify

```
pnpm vitest run packages/sandbox/sandbox-policy/tests/policy.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/sandbox/sandbox-policy`
<!-- study:end -->
