# @deepseek-ai/dsh-shell

<!-- study:begin -->
## Scope

This directory is the Service Definition role of the `ctx.shell` capability seam: it publishes the abstract `ShellExecutor` class that a provider subclasses and loads as a plugin, the request/spec/result vocabulary those providers and the `bash`/`pwsh` tools exchange, and `parseExitStatus`, the one runtime helper that turns a rendered shell-tool result back into a body plus an exit code or signal. It runs no command itself — `resolve` and `execute` are abstract, so every observable default, cap, spawn and kill belongs to a provider (`bash-local`, `bash-sandbox`, `pwsh-local`, `pwsh-sandbox`), and job identity/ownership belongs to `ctx.jobs`. What callers get here is a stable type surface, a registration side effect on `ctx.shell`, one boolean read (`sandboxMode`), and one pure string parser.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Service registration (plugin) | `ctx.plugin(SomeShellExecutorSubclass)` registers `ctx.shell` | `vendor/dsh-harness/packages/shell/shell/src/index.ts:66` |
| Exported getter `sandboxMode` | `ctx.shell.sandboxMode` → `SandboxMode \| undefined` | `vendor/dsh-harness/packages/shell/shell/src/index.ts:74` |
| Exported method `resolve` (abstract) | `ctx.shell.resolve({ command: 'ls' })` → `ShellExecSpec` | `vendor/dsh-harness/packages/shell/shell/src/index.ts:84` |
| Exported method `execute` (abstract) | `ctx.shell.execute(spec)` → `Promise<ShellExecution>` | `vendor/dsh-harness/packages/shell/shell/src/index.ts:93` |
| Exported function `parseExitStatus` | `parseExitStatus(renderedResult)` → `{ body } & ({ exitCode } \| { signal })` | `vendor/dsh-harness/packages/shell/shell/src/render.ts:37` |
| Re-exported constant `DSH_ENV_PREFIX` | `import { DSH_ENV_PREFIX } from '@deepseek-ai/dsh-shell'` | `vendor/dsh-harness/packages/shell/shell/src/types.ts:13` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | signal marker recovered | parse result is `{ body, signal }`: the final signal marker is stripped from `body` and reported as a signal name | `if (signal?.[1] !== undefined)` + regex `/\n\[killed by signal: ([^\]\n]+)\]$/` | `vendor/dsh-harness/packages/shell/shell/src/render.ts:39` | `parseExitStatus('gone\n[killed by signal: SIGKILL]')` → `{ body: 'gone', signal: 'SIGKILL' }` | checked before the exit marker (line 40 is only reached when this misses) |
| `B02` | exit-code marker recovered | parse result is `{ body, exitCode }`: the final `[exit code: N]` marker is stripped and its digits become a number | `if (exit?.[1] !== undefined)` + regex `/\n\[exit code: (\d+)\]$/` | `vendor/dsh-harness/packages/shell/shell/src/render.ts:41` | `parseExitStatus('oops\n[exit code: 3]')` → `{ body: 'oops', exitCode: 3 }` | non-exit markers (`[timed out …]`, denial, `[stderr]`) stay in `body` because no pill shows them |
| `B03` | no marker → clean exit 0 (default) | parse result is `{ body: text, exitCode: 0 }` with the whole text kept verbatim | `return { body: text, exitCode: 0 }` — neither anchored marker matched | `vendor/dsh-harness/packages/shell/shell/src/render.ts:42` | `parseExitStatus('hi\n\n')` and `parseExitStatus('[exit code: 5]')` both → `{ body, exitCode: 0 }` (no leading `\n`, so not a marker) | default path; also absorbs `[exit code: null]` (see traps) |
| `B04` | base seam reports no sandbox | `ctx.shell.sandboxMode` is `undefined`, so `dsh-tool-bash`/`dsh-tool-pwsh` advertise no escalation fields and require no `ctx.sandboxPolicy` | `return undefined` — the base getter, not overridden | `vendor/dsh-harness/packages/shell/shell/src/index.ts:75` | a `bash-local` composition: `ctx.shell.sandboxMode === undefined` → `sandbox_permissions` absent from the tool schema | default; `cross:` `bash-sandbox` (`vendor/dsh-harness/packages/shell/bash-sandbox/src/index.ts:76`) and `pwsh-sandbox` (`vendor/dsh-harness/packages/shell/pwsh-sandbox/src/index.ts:83`) override it, and `tool-bash` reads it at `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:223` |
| `B05` | second executor rejected at load | loading a second `ShellExecutor` subclass throws, so the composition fails to start instead of two providers silently sharing `ctx.shell` | `if (this.store[key])` (cordis `provide`, called from `super(ctx, 'shell')`) | `vendor/dsh-harness/vendor/cordis/src/reflect.ts:303` | `ctx.plugin(StubExecutor)` then `ctx.plugin(SecondExecutor)` rejects with `service "shell" has been registered` | `cross:` predicate lives in Cordis; local call site is `vendor/dsh-harness/packages/shell/shell/src/index.ts:66`; asserted by `vendor/dsh-harness/packages/shell/shell/tests/service.spec.ts:83` |

Excluded (implementation or provider-owned, not rows here): `resolve`/`execute` declare no predicate in this directory — they are abstract, so their defaulting and capping are provider rows (`vendor/dsh-harness/packages/shell/shell/src/index.ts:84`, `:93`); `readOutput` incrementality, `kill()` idempotence, `done` never rejecting, and `result()` rejection classes are provider obligations documented at `vendor/dsh-harness/packages/shell/shell/src/types.ts:188-237`; the `env` → `dshEnv` merge order is typed but not computed here; `SHELL_SETTINGS_NAMESPACE` is claimed by the README but not exported (see traps).

## Selection paths

```mermaid
flowchart TD
  E1(["ctx.plugin(a ShellExecutor subclass)"]) --> P1{"if (this.store[key])<br/>vendor/dsh-harness/vendor/cordis/src/reflect.ts:303"}
  P1 -- "yes" --> B05["B05 second executor throws at load"]
  P1 -- "no" --> E2(["read ctx.shell.sandboxMode"])
  E2 --> P2{"return undefined<br/>vendor/dsh-harness/packages/shell/shell/src/index.ts:75"}
  P2 -- "base class (default)" --> B04["B04 no sandbox mode"]
  P2 -- "provider override" --> T2(["caller advertises escalation and needs ctx.sandboxPolicy"])
  E3(["parseExitStatus(renderedResult)"]) --> P3{"if (signal?.[1] !== undefined)<br/>vendor/dsh-harness/packages/shell/shell/src/render.ts:39"}
  P3 -- "yes" --> B01["B01 signal recovered"]
  P3 -- "no" --> P4{"if (exit?.[1] !== undefined)<br/>vendor/dsh-harness/packages/shell/shell/src/render.ts:41"}
  P4 -- "yes" --> B02["B02 exit code recovered"]
  P4 -- "no" --> B03["B03 clean exit 0 (default)"]
```

## Invariants and traps

- The exit marker must be the **last** line: both regexes are anchored with `$` and require a leading `\n`, so a marker-like final line that is not preceded by a newline is ordinary output, and a marker followed by anything is not parsed at all — enforced at `vendor/dsh-harness/packages/shell/shell/src/render.ts:38` and `:40`, relied on by the renderer ordering at `vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:44`.
- Signal wins over exit: the signal regex is tried first and returns immediately, so a text ending in a signal marker never reaches the exit branch — enforced by the `return` at `vendor/dsh-harness/packages/shell/shell/src/render.ts:39`.
- Only the consumed marker is removed; `[timed out after …]`, sandbox-denial and `[stderr]` markers deliberately remain in `body` — enforced at `vendor/dsh-harness/packages/shell/shell/src/render.ts:24-27`, pinned by `vendor/dsh-harness/packages/shell/shell/tests/render.spec.ts:32`.
- `[exit code: null]` is emitted for a preparation-expiry result (`exitCode: null` from `vendor/dsh-harness/packages/shell/bash-local/src/index.ts:272`, rendered by `vendor/dsh-harness/packages/shell/tool-bash/src/render.ts:59`), but `(\d+)` does not match `null`, so the Host presenter (`vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:144`) gets `exitCode: 0` with the marker left in `body`, while the Web card parser accepts `(-?\d+\|null)` at `vendor/dsh-harness/packages/client/ui-tool/src/client/tool/models/terminal-card-model.ts:296` — two surfaces, one string, no shared parse. Not enforced.
- `resolve` is the only place defaults and caps may be applied; `execute` takes a fully-resolved spec and must not re-default — stated at `vendor/dsh-harness/packages/shell/shell/src/index.ts:79-93` and `vendor/dsh-harness/packages/shell/shell/src/types.ts:106-137`. Adding a `?? default` inside an `execute` breaks the request/spec split the repo treats as its template. Not enforced by code in this directory.
- Optional `stdin`/`env` are carried through verbatim and `dshEnv` merges after `env`, with ambient `DSH_*` discarded first, so a caller's `env` entry can never displace a managed fact — specified at `vendor/dsh-harness/packages/shell/shell/src/types.ts:78-101`; implemented by providers. Not enforced here.
- A background caller that never invokes `result()` never observes its rejection; `done` never rejects and spawn failure surfaces as `killed` plus a note on stderr — specified at `vendor/dsh-harness/packages/shell/shell/src/types.ts:227-237`. Not enforced here.
- `sandboxMode` is a boolean capability read by consumers, not a per-call override: `undefined` silently removes escalation fields from the model-visible tool schema, and a provider that returns a mode without `ctx.sandboxPolicy` in the composition throws at tool load — read at `vendor/dsh-harness/packages/shell/tool-bash/src/index.ts:223-228`. A sandboxing provider that forgets the override degrades quietly.
- `contradicts: "`SHELL_SETTINGS_NAMESPACE` is exported here rather than by a provider"` — `vendor/dsh-harness/packages/shell/shell/README.md:96` (also the source map claim at `:90`) documents a settings-namespace export that `vendor/dsh-harness/packages/shell/shell/src/index.ts:12-28` does not have; no `SHELL_SETTINGS_NAMESPACE` symbol exists anywhere under `packages/` or `apps/` at this snapshot.
- Type-only module: `src/types.ts` must stay free of runtime code (repo rule), so any new runtime predicate belongs in `src/render.ts` or a provider, not there.

## Verify

```
pnpm exec vitest run packages/shell/shell/tests/render.spec.ts packages/shell/shell/tests/service.spec.ts
pnpm run typecheck
```

`render.spec.ts` pins the parser's edges (marker-like output, body slicing, signal precedence); `service.spec.ts` pins registration, the `sandboxMode` default and the duplicate-service throw. Consumer presenter suites that round-trip through `parseExitStatus` live at `vendor/dsh-harness/packages/shell/tool-bash/tests/` and `vendor/dsh-harness/packages/shell/tool-pwsh/tests/`.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The executor providers are siblings, not children: `vendor/dsh-harness/packages/shell/bash-local/`, `vendor/dsh-harness/packages/shell/bash-sandbox/`, `vendor/dsh-harness/packages/shell/pwsh-local/` and `vendor/dsh-harness/packages/shell/pwsh-sandbox/` each own their own `resolve`/`execute` branches and are separate round-N candidates.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/shell/shell`
<!-- study:end -->
