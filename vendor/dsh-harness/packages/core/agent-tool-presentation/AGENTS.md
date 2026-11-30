# agent-tool-presentation

<!-- study:begin -->
## Scope

A deprecated compatibility row that turns one required config field, `mode`, into a mount of exactly one child executor plugin in the mounting scope. Its callers get a decision, not an implementation: `native` makes the model see every visible tool schema, `ptc` makes the model see only `run_code` plus a generated `tools:sdk` section rendered by the child. The selector itself renders nothing, branches on nothing else, and refuses to default — an omitted `mode` fails composition load, and the executor is then owned by whichever child plugin was mounted.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin mount | preset row `- name: '@deepseek-ai/dsh-agent-tool-presentation'` with `config: { mode: native }` or `{ mode: ptc }` | `vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:52` |
| Exported config schema | `Config({ mode })` called by the Loader before `apply` | `vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:41` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | native presentation | model request carries one schema per visible tool; no `tools:sdk` section is present | `config.mode === 'native'` + config `mode` required, no default (`vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:42`) | `vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:53` | preset row `config: { mode: native }` | default of the two accepted modes; delegates to `vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:34` |
| `B02` | ptc presentation | model sees only `run_code` and a `tools:sdk` section generated from the same visible tools | `config.mode === 'native' ? NativeToolExecutor : PtcToolExecutor` — the else arm | `vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:53` | preset row `config: { mode: ptc }` in a composition that mounts `dsh-ptc-runtime-node` | delegates to `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:113`; `ptc` is the only other value the union at `:42` admits |
| `B03` | rejected config | composition fails to load; this row selects no executor, so the scope keeps whatever executor it already inherits | `mode: z.union(['native', 'ptc'] as const).required()` — `mode` absent, or a value outside the union such as `both`, throws from `Config` | `vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:42` | `Config({})`, or the row `config: { mode: both }` | the default path: nothing matches → reject, not a silent mode (`vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:67`, `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:122`) |
| `B04` | ptc awaiting runtime | no `tools:sdk` section; model keeps the inherited tool list until a `ptcRuntime` registers, then flips to `run_code` only | `export const inject = ['tools']` — this row never declares `ptcRuntime`, so the child stays deferred instead of blocking the mount | `vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:19` | preset `{ mode: ptc }` in a composition with no `dsh-ptc-runtime-node` | cross: the child's own `inject` lists the runtime (`vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:105`); `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:97-116` |

## Selection paths

```mermaid
flowchart TD
  E1(["preset row: dsh-agent-tool-presentation + config.mode"])
  E2(["Config({ mode }) schema export"])
  P0{"z.union(['native', 'ptc'] as const).required()<br/>vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:42"}
  P1{"config.mode === 'native'<br/>vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:53"}
  P2{"export const inject = ['tools']<br/>vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:19"}
  B03["B03 rejected config"]
  B01["B01 native presentation"]
  B02["B02 ptc presentation"]
  B04["B04 ptc awaiting runtime"]
  E1 --> P0
  E2 --> P0
  P0 -- "omitted / outside union" --> B03
  P0 -- "native" --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "ptcRuntime present" --> B02
  P2 -- "ptcRuntime absent" --> B04
```

## Invariants and traps

- `inject` names only `tools` (`vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:19`). Adding `ptcRuntime` here would make the row wait for (or fail without) a runtime in both modes and would delete `B04`'s "inherit until runtime arrives" behaviour — the deferral belongs to the child's injection list, not this one.
- One executor per scope is enforced by the registry, not here: `ctx.tools.setExecutor` throws `Only one tool executor may be registered in each scope` (`vendor/dsh-harness/packages/core/tools/src/index.ts:328`). This package performs no pre-check, so mounting the row beside an executor already selected in the same scope fails at mount rather than overriding. The README's "refused rather than merged" (`vendor/dsh-harness/packages/core/agent-tool-presentation/README.md:52`) is enforced there — not enforced in this unit.
- Disposal does not fall back. The chosen executor is registered as an effect of `ctx.plugin`, and unloading leaves an unavailable selection that rejects with `The selected tool executor is unavailable.` (`vendor/dsh-harness/packages/core/tools/src/executor.ts:99`, kept as a tombstone at `vendor/dsh-harness/packages/core/tools/src/index.ts:347`); disposing the row therefore requires a replacement executor in the same scope (`vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:92-94`).
- `apply` contains no `setExecutor` call: it only mounts the child (`vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:53`). The README source map claims otherwise (`vendor/dsh-harness/packages/core/agent-tool-presentation/README.md:72`), so a reader grepping this package for `setExecutor` will find nothing — the registration is the child's (`vendor/dsh-harness/packages/core/tool-executor-native/src/index.ts:34`, `vendor/dsh-harness/packages/core/tool-executor-ptc/src/index.ts:113`).
- `mode` must stay required while this package is present: a default here would mask the deployment default that a preset without this row already inherits (`vendor/dsh-harness/packages/core/agent-tool-presentation/src/index.ts:29-33`, `vendor/dsh-harness/packages/core/agent-tool-presentation/README.md:44`).
- No i18n home: `locale/*.json` carries only `meta.title` and `src/index.ts` imports no translator, so any user-visible string added here has no locale dictionary to live in.

## Verify

Run from `vendor/dsh-harness/` (read-only study — none of these were executed):

```
pnpm vitest run packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts
pnpm run typecheck
```

The spec's six behaviours map to the rows: `B03` at `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:65-68` and `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:118-123`; `B01`/`B02` at `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:75-86`; `B04` at `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:97-116`; the `inject` invariant at `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:70-73`; disposal at `vendor/dsh-harness/packages/core/agent-tool-presentation/tests/agent-tool-presentation.spec.ts:88-95`.

## Nested package roots

None — this directory is a leaf; `src/index.ts` is the only source file, and `locale/` and `tests/` own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/core/agent-tool-presentation`
<!-- study:end -->
