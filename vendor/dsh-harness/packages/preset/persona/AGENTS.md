# @deepseek-ai/dsh-persona

<!-- study:begin -->
## Scope

One agent's identity as a composable row. Mounted inside an agent preset, `apply` registers the prompt registry's own persona-slot names in the mounting scope, so that agent's system prompt carries this composition's prefix and suffix while the deployment-wide persona stays with every other agent. It also carries the two switches a preset author needs beyond text — `complete` reduces the prompt to the rendered prefix alone, and `includeRuntimeContext: false` suppresses optional runtime context for that scope — and re-exports the slot-name constants (`vendor/dsh-harness/packages/preset/persona/src/index.ts:21`) so an importer can address the same slot. The row renders nothing itself: ordering, shadowing, interpolation, and complete-prompt enforcement belong to `@deepseek-ai/dsh-system-prompt`. It is deliberately scope-only, because that registry already registers the deployment persona unconditionally at its own construction.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin row `@deepseek-ai/dsh-persona` (function plugin, named `name`/`inject`/`Config`/`apply`) | preset `plugins:` entry `{ id: persona, name: '@deepseek-ai/dsh-persona', config: { prefix: ... } }`, mounted into the agent's scope by `mountPreset` | `vendor/dsh-harness/packages/preset/persona/src/index.ts:62` |
| exported `Config` schema | the fiber validates and default-fills the row's config before `apply`; `ctx.plugin(Persona, config)` and a deployment `cordis.yml` row both take this path | `vendor/dsh-harness/packages/preset/persona/src/index.ts:49` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | scoped persona, defaults (default path) | that agent's prompt carries the prefix at order 0 and an empty suffix that renders away, so both deployment persona texts are replaced for that agent only; every other agent keeps the deployment text | `suffix: z.string().default(''),`, `complete: z.boolean().default(false),`, `includeRuntimeContext: z.boolean().default(true),` (`vendor/dsh-harness/packages/preset/persona/src/index.ts:51`-`:53`) | `vendor/dsh-harness/packages/preset/persona/src/index.ts:52` | the shipped standard preset: `prefix: You are a coding agent powered by the {{model}} model.` (`vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:14`) | default; shadowing is the registry's scope merge — cross: `@deepseek-ai/dsh-system-prompt` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:638`); `vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:65` |
| `B02` | complete persona | the model's system prompt is exactly the rendered prefix: harness identity, suffix, tool guidance, and any `system-prompt/assemble` listener addition are gone | `...(config.complete ? { complete: true } : {}),` | `vendor/dsh-harness/packages/preset/persona/src/index.ts:67` | `{ prefix: 'Only this.', suffix: '{{unknown}}', complete: true }` → `assembly.sections` is `[{ name: 'deployment:persona-prefix', text: 'Only this.' }]` (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:139`) | the registry restores the captured section after the waterfall (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:693`); two active complete sections in one scope chain reject every assembly at `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:661` |
| `B03` | optional runtime context suppressed | that scope's assembly has no optional runtime-context entries; required ones (working directory, subagent identity) survive, and the global assembly is untouched | `if (!(config.includeRuntimeContext ?? true)) ctx.systemPrompt.suppressRuntimeContext()` | `vendor/dsh-harness/packages/preset/persona/src/index.ts:74` | `includeRuntimeContext: false` with a global `policy` context → `assemble({ scope })` yields `contexts: []`, `assemble()` still yields the policy (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:143`-`:164`) | cross: the filter is `!runtimeContextSuppressed \|\| entry.required === true` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:679`); the suppressor is a scoped effect, restored on fiber disposal; the services that own the facts are not disabled |
| `B04` | custom suffix | the prompt ends with the configured suffix after first-party guidance at order 10200, replacing the deployment suffix; an omitted suffix does not inherit the deployment one | `text: config.suffix ?? '',` | `vendor/dsh-harness/packages/preset/persona/src/index.ts:72` | `{ prefix: 'Preset.', suffix: 'Workspace {{cwd}}.' }` renders as `Workspace /local.` after `Use tools.` (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:29`-`:32`) | order comes from `getSectionOrder('DEPLOYMENT_PERSONA_SUFFIX')` (`vendor/dsh-harness/packages/preset/persona/src/index.ts:71`); set-but-empty and omitted are the same path |
| `B05` | unscoped mount rejects | the plugin does not mount: `ctx.plugin(Persona, ...)` on an unscoped context rejects saying `"deployment:persona-prefix" is already registered` and pointing at `agent.ctx`; no persona section is registered | `if (data.has(name)) throw this.duplicateError(name)` | `vendor/dsh-harness/packages/core/scope/src/store.ts:45` | `new Context()` + `SystemPrompt` with a deployment persona, then `ctx.plugin(Persona, { prefix: 'composition identity' })` → rejection (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:58`-`:63`) | delegated — local call sites `vendor/dsh-harness/packages/preset/persona/src/index.ts:63` and `:69`; the unscoped wording is chosen when `scope === undefined` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:414`); a preset mount always has a scope because `mountPreset` refuses without one (`vendor/dsh-harness/packages/preset/agent-preset-registry/src/mount.ts:205`) |
| `B06` | missing prefix fails mount | the row fails to start with a config `ValidationError` naming `prefix` (`missing required value`); no prefix or suffix section is registered and the preset does not compose | `prefix: z.string().required(),` | `vendor/dsh-harness/packages/preset/persona/src/index.ts:50` | preset config `{ suffix: 'Workspace.' }` with no `prefix` | validation runs in the fiber before `apply` (`vendor/dsh-harness/vendor/cordis/src/fiber.ts:53`); `required` accepts `''`, so an empty prefix mounts — see traps |
| `B07` | unresolved template variable fails render | the model step fails before a request is sent: `renderPrompt` throws `unknown prompt variable "{{cwd}}" in section "deployment:persona-prefix"`; a malformed `{{...}}` group throws too | `if (!Object.hasOwn(variables, name)) {` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:372` | preset `prefix: 'Your workspace is {{cwd}}.'` with no `cwd` provider → mount succeeds, rendering throws | delegated — the text is registered verbatim at `vendor/dsh-harness/packages/preset/persona/src/index.ts:66` and `:72`, and `assemble()` keeps it uninterpolated (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:119`-`:123`); this row never sets `interpolate: false`, so literal braces are not available |
| `B08` | suffix registered but dropped | the suffix never reaches the model: the prompt stays the prefix alone, with no error and no warning, so the config reads as accepted | `sections: completeSection === undefined ? transformed.sections : [completeSection],` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:693` | `{ prefix: 'Only this.', suffix: 'Workspace.', complete: true }` → prompt `Only this.` | precedence: `complete` wins over `suffix`; the suffix is still registered (`vendor/dsh-harness/packages/preset/persona/src/index.ts:69`) because `apply` never consults `complete` for it |

## Selection paths

```mermaid
flowchart TD
  E1(["preset plugin row name: '@deepseek-ai/dsh-persona'<br/>vendor/dsh-harness/packages/preset/persona/src/index.ts:62"])
  P1{"prefix: z.string().required(),<br/>vendor/dsh-harness/packages/preset/persona/src/index.ts:50"}
  P6{"if (data.has(name)) throw this.duplicateError(name)<br/>vendor/dsh-harness/packages/core/scope/src/store.ts:45"}
  P5{"if (!(config.includeRuntimeContext ?? true)) ctx.systemPrompt.suppressRuntimeContext()<br/>vendor/dsh-harness/packages/preset/persona/src/index.ts:74"}
  P2{"...(config.complete ? { complete: true } : {}),<br/>vendor/dsh-harness/packages/preset/persona/src/index.ts:67"}
  P4{"text: config.suffix ?? '',<br/>vendor/dsh-harness/packages/preset/persona/src/index.ts:72"}
  B01["B01 scoped persona, defaults"]
  B02["B02 complete persona"]
  B03["B03 optional runtime context suppressed"]
  B04["B04 custom suffix"]
  B05["B05 unscoped mount rejects"]
  B06["B06 missing prefix fails mount"]
  B08["B08 suffix registered but dropped"]
  E2(["renderPrompt(assembly)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:297"])
  P7{"if (!Object.hasOwn(variables, name)) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:372"}
  B07["B07 unresolved template variable fails render"]
  R1["prompt rendered with the persona text"]

  E1 --> P1
  P1 -- "missing" --> B06
  P1 -- "present" --> P6
  P6 -- "name already in this layer" --> B05
  P6 -- "name free" --> P5
  P5 -- "config false" --> B03
  P5 -- "true or unset (default)" --> P2
  P2 -- "complete true, suffix omitted" --> B02
  P2 -- "complete true, suffix configured" --> B08
  P2 -- "false (default)" --> P4
  P4 -- "empty or omitted" --> B01
  P4 -- "non-empty" --> B04
  E2 --> P7
  P7 -- "unknown variable" --> B07
  P7 -- "every variable resolved" --> R1
```

## Invariants and traps

- The row must reuse the registry's slot names and orders, or it registers a sibling section instead of shadowing: names come from `PERSONA_PREFIX_SECTION` / `PERSONA_SUFFIX_SECTION` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:197`, `:200`), orders from `getSectionOrder` (`vendor/dsh-harness/packages/preset/persona/src/index.ts:65`, `:71`).
- Both registrations are `ctx.effect` calls (`vendor/dsh-harness/packages/preset/persona/src/index.ts:63`, `:69`), so disposing the fiber removes them and the deployment persona reappears for that scope (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:100`-`:110`); only the registry's disposer path exists, so dropping it keeps the shadow alive.
- `prefix: ''` mounts and still occupies the slot: the deployment persona is shadowed away, not restored (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:88`-`:98`), because `z.string().required()` accepts the empty string (`vendor/dsh-harness/packages/preset/persona/src/index.ts:50`) and the empty section is dropped only at render (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:300`). An empty prefix is an identity wipe, not a fallback.
- The `?? true` and `?? ''` fallbacks duplicate the schema defaults (`vendor/dsh-harness/packages/preset/persona/src/index.ts:72`, `:74`), so a direct `Persona.apply()` that bypasses schema parsing still keeps runtime context (`vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts:166`-`:178`); `complete` has no such fallback and only works from a falsy/omitted value (`vendor/dsh-harness/packages/preset/persona/src/index.ts:67`).
- Registered persona text is never interpolated at mount: `{{...}}` resolution is strict and happens only at render (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:372`), so a bad template is a runtime failure on the first model step, not a load failure.
- `complete` is singular per scope chain, not per row: a second active complete section makes every assembly in that chain reject (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:661`), and nothing at mount checks for it — not enforced here.
- Whether the row is inside a scope is not checked at config time; the only guard is the registration collision (`vendor/dsh-harness/packages/core/scope/src/store.ts:45`) — not enforced by this package.

## Verify

```
# from vendor/dsh-harness/
pnpm vitest run packages/preset/persona
pnpm run typecheck
```

One suite, `vendor/dsh-harness/packages/preset/persona/tests/persona.spec.ts`, covers shadowing, defaults, empty/omitted text, disposal, the unscoped rejection, complete mode, and suppression.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/packages/preset/persona/locale/*.json` are message catalogs, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/preset/persona`
<!-- study:end -->
