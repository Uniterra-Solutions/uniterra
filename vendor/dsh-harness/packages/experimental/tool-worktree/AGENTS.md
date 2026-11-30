# tool-worktree

<!-- study:begin -->
## Scope

This package mounts exactly one model-facing tool, `create_worktree`, into a Cordis profile: it declares the two-option schema, validates and forwards the call, and republishes the runtime's record as both a canonical value and a JSON text block. Everything the caller actually notices about creation — the branch, the checkout path, the pinned commit, the source-vs-new Session directory, and every Git failure — is produced by the sibling `worktrees` service; this unit owns only the catalog entry, the argument surface, one local rejection (no calling agent), and the Host card. A profile that mounts the tool without the `worktrees` service gets no tool and no error (see traps).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin | Loader row `@deepseek-ai/dsh-experimental-tool-worktree` (bundle: `cordis.patch.yml`) | `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:16` |
| `create_worktree` tool | `create_worktree({ name?, from? })` from a native tool call or a PTC program | `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:17` |
| Host pending card | `presentCall(args)` → `{ card: 'generic', title: 'create_worktree', rawInput: args }` | `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:41` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | plugin mounted | `create_worktree` appears in `ctx.tools.schemas()` with two optional string options; model and PTC callers can invoke it; disposing the fiber removes it again | `export const inject = ['tools', 'worktrees']` — both services present, so `apply` runs | `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:10` | a profile composes both rows of `vendor/dsh-harness/packages/experimental/tool-worktree/cordis.patch.yml:2-5` | cross: `dsh-tools` owns `tools`, `dsh-experimental-worktree` owns `worktrees` |
| `B02` | default call | success: value `{ path, branch, baseCommit, repositoryRoot }`, one `{ type: 'text' }` block of `JSON.stringify(value)`, and the calling Session's cwd becomes the new checkout | both options omitted, so the branch default applies: `const branch = request.name ?? generatedWorktreeName(this.config.namePrefix, agent.session.id)` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:244`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:244` | `create_worktree({})` → branch `dsh-<8hex>-<4hex>`, `baseCommit` = source HEAD | default; delegates to `vendor/dsh-harness/packages/experimental/worktree`; checkout pool defaults to `.agents/worktrees` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:91`), name prefix to `dsh-` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:92`) |
| `B03` | named checkout | response `branch` and the basename of `path` are exactly the supplied name; a name already used, absolute, or starting with `-` fails the call | the left arm of the name default is taken, then `if (!relativePath(branch) \|\| branch.startsWith('-')) throw new Error('worktree name must be a relative Git branch name')` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:245`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:245` | `create_worktree({ name: 'new-checkout' })` → `path` `<repo>/.agents/worktrees/new-checkout`, `branch` `new-checkout` (`vendor/dsh-harness/packages/experimental/tool-worktree/tests/loader-composition.spec.ts:93-95`) | delegates to `vendor/dsh-harness/packages/experimental/worktree`; an existing branch or directory fails inside Git, not here |
| `B04` | explicit base | `baseCommit` is the resolved object name of the supplied local commit, branch, or tag; no fetch is performed | the left arm of `const revision = request.from ?? 'HEAD'` is taken (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:246`) | `vendor/dsh-harness/packages/experimental/worktree/src/index.ts:246` | `create_worktree({ from: 'v0.2.2-rc.5' })` pins `baseCommit` to that tag's commit | delegates to `vendor/dsh-harness/packages/experimental/worktree`; the schema description promises no fetch; the tool call boundary is at `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:22` |
| `B05` | no calling agent | hard failure: `isError: true`, text `create_worktree requires a calling agent`; no checkout, no cwd change | `exec.agent === undefined` | `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:38` | an executor call that supplies no agent (`vendor/dsh-harness/packages/experimental/tool-worktree/tests/loader-composition.spec.ts:100-104`) | the only failure this file raises itself; every other error text is the runtime's |

## Selection paths

```mermaid
flowchart TD
  E1(["loader row @deepseek-ai/dsh-experimental-tool-worktree"])
  P1{"export const inject = ['tools', 'worktrees']<br/>vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:10"}
  B01["B01 plugin mounted"]
  E2(["create_worktree({ name?, from? })"])
  P2{"exec.agent === undefined<br/>vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:38"}
  B05["B05 no calling agent"]
  P3{"request.name ?? generatedWorktreeName(...)<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:244"}
  B03["B03 named checkout"]
  P4{"request.from ?? 'HEAD'<br/>vendor/dsh-harness/packages/experimental/worktree/src/index.ts:246"}
  B04["B04 explicit base"]
  B02["B02 default call"]
  E1 --> P1
  P1 -- "both services present" --> B01
  B01 --> E2
  E2 --> P2
  P2 -- "yes" --> B05
  P2 -- "no" --> P3
  P3 -- "name supplied" --> B03
  P3 -- "name omitted" --> P4
  B03 --> P4
  P4 -- "from supplied" --> B04
  P4 -- "from omitted" --> B02
```

## Invariants and traps

- The registration is a Cordis effect: `ctx.tools.register(defineTool({` (`vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:17`) returns the disposer from the registry (`vendor/dsh-harness/packages/core/tools/src/index.ts:128`); after fiber disposal `ctx.tools.schemas()` no longer contains `create_worktree` (`vendor/dsh-harness/packages/experimental/tool-worktree/tests/loader-composition.spec.ts:107-108`). No state of this unit survives disposal.
- `inject` is a requirement, not a check: mounting this bundle row without the `worktree` row registers nothing and raises nothing, so the caller observes a catalog missing `create_worktree` rather than a load error — the gating is Cordis's, not enforced here (`vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:10`).
- The success envelope is fixed: four properties, each `required: true`, with `additionalProperties: false` (`vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:27-32`), and `render` is `(_args, value) => [{ type: 'text', text: JSON.stringify(value) }]` (`vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:35`), so the model-visible text is byte-identical to the canonical value. The test pins both (`vendor/dsh-harness/packages/experimental/tool-worktree/tests/loader-composition.spec.ts:95-96`).
- The options are passed through untranslated (`return ctx.worktrees.create(exec.agent, args, exec.signal)`, `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:39`): an option added to the runtime but not to `parameters` (`vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:20-23`) never reaches it, and `exec.signal` is the only cancellation channel from the executor.
- `from` carries no `minLength`, so `from: ''` validates here and fails downstream with `worktree from must name a local commit, branch, or tag` (`vendor/dsh-harness/packages/experimental/worktree/src/index.ts:247`). Adding a length rule to this schema would change the model-visible error for an empty string.
- The pending card is display-only and replay-safe: `presentCall` is invoked through `defineTool`, which soft-validates and returns `undefined` for obsolete logged arguments (`vendor/dsh-harness/packages/core/tools/src/schema.ts:616`), so the presenter at `vendor/dsh-harness/packages/experimental/tool-worktree/src/index.ts:41` never throws and old calls degrade to a generic card.
- One `name` feeds both branch and checkout directory (the destination is `<pool>/<branch>`), so two Sessions reusing a name contend for one directory; exclusivity is allocated downstream and nothing here pre-checks for it — not enforced in this unit.

## Verify

```
pnpm exec vitest run packages/experimental/tool-worktree/tests/loader-composition.spec.ts
pnpm run typecheck
```

The single spec boots a real `cordis.yml` through the Loader with Git, session, sandbox, working-directory, and worktree services, then asserts the canonical value, the JSON text, the cwd change, the no-agent failure, the generic card, and unregistration on disposal.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. The behaviour it calls lives in the sibling unit `vendor/dsh-harness/packages/experimental/worktree/`, which owns the creation, naming, archive, and removal rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/tool-worktree`
<!-- study:end -->
