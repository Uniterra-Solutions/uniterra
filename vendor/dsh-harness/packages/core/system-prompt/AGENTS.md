# @deepseek-ai/dsh-system-prompt

<!-- study:begin -->
## Scope

This package owns the registry every prompt contribution lands in (`ctx.systemPrompt`) and the one pipeline that turns those contributions into a model step's inputs: an ordered system prompt, an ordered set of sourced runtime-context snapshots, a variable table, and the canonical tool-schema list. A caller gets back an assembly whose sections are resolved but not yet interpolated, so `renderPrompt`/`renderContextSnapshot` are the only places `{{variable}}` references can fail; the package also owns the fixed opener, the deployment persona slots, tool ordering, and the per-agent scoping that lets one agent shadow a global contribution without touching other agents. It does not own any prompt text beyond the identity opener and the configured persona: first-party sections, tool schemas, and context providers all arrive through registrations.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service method `SystemPrompt.assemble` | `await ctx.systemPrompt.assemble({ scope: agentKey })` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:621` |
| registration method `SystemPrompt.section` | `ctx.systemPrompt.section({ name: 'tool:bash', order: 1000, text })` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:485` |
| registration method `SystemPrompt.context` | `ctx.systemPrompt.context({ name: 'cwd', order: 100, text })` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:520` |
| registration method `SystemPrompt.tools` | `ctx.systemPrompt.tools(context => ({ schemas }))` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:552` |
| registration method `SystemPrompt.variable` | `ctx.systemPrompt.variable('model', () => 'deepseek-chat')` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:568` |
| method `SystemPrompt.suppressRuntimeContext` | `agent.ctx.systemPrompt.suppressRuntimeContext()` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:537` |
| method `SystemPrompt.refreshContext` | `ctx.systemPrompt.refreshContext(assembly, { scope: key })` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:589` |
| waterfall event `system-prompt/assemble` | `ctx.on('system-prompt/assemble', (assembly, context, next) => next())` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:31` |
| rendering fn `renderPrompt` | `renderPrompt(assembly)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:297` |
| rendering fn `renderContextSnapshot` | `renderContextSnapshot(assembly)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:309` |
| rendering fn `renderContextSections` | `renderContextSections(assembly)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:337` |
| plugin config `SystemPrompt.Config` | cordis.yml `config: { includeRuntimeContext: false, toolOrder: ['bash', '<unlisted-tools>'] }` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:437` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | plain assembly | the returned assembly is the waterfall's sections, contexts, and variables plus provider-owned `tools`; nothing is added, replaced, or filtered | `completeSection === undefined && !runtimeContextSuppressed` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:688` | `assemble({ scope: agentKey })` with one global section, no `complete`, no suppressor | default; `tools` comes from `orderTools` (`B06`/`B07`) and is attached after the waterfall (`:692`) |
| `B02` | complete section restored | `assembly.sections` is exactly `[{ name, text }]` of the one effective complete section, so waterfall edits to section text never reach the model; contexts and variables still come from the waterfall | `sections: completeSection === undefined` (the `: [completeSection]` arm of the same statement) | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:693` | preset registers `{ name: 'preset:whole', order: 0, text, complete: true }` → `sections.length === 1` | the copy is taken before the waterfall (`:672`), so a listener cannot mutate it; suppression still filters contexts afterwards (`:694`) |
| `B03` | multiple complete sections rejected | `assemble()` rejects with `multiple complete prompt sections are active: "a", "b"`; no prompt and no tool list is returned | `completeSections.length > 1` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:661` | a global complete preset plus an agent-scoped complete preset in the same scope chain | counted after merge, so a scoped shadow does not hide a global `complete` (`:659`) |
| `B04` | runtime context suppressed | `assembly.contexts` (and therefore the snapshot text) omits every optional contribution; entries with `required: true` stay, so working-directory/sandbox facts survive | `!runtimeContextSuppressed \|\| entry.required === true` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:679` | `scope.ctx.systemPrompt.suppressRuntimeContext()` then `assemble({ scope: key })` → `contexts` empty but the required entry present | `includeRuntimeContext: false` registers the same suppressor in the global layer at construction (`:474`); `refreshContext` re-applies it with `if (suppressed && provider?.required !== true) continue` (`:598`) and restores missing required entries (`:601`); `cross:` the owning service decides `required` |
| `B05` | harness identity follows config | `true` puts the fixed section `harness:identity` (`You are an AI agent powered by DeepSeek Harness.`, order −1000) at the head of the prompt; `false` removes it, leaving the persona prefix as the opener | `config.includeHarnessIdentity ?? true` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:456` | `{ includeHarnessIdentity: false }` → prompt starts with `personaPrefix` | default `true` (`:438`); the section is a normal registration, so a scoped section named `harness:identity` shadows it (`B15`) |
| `B06` | lexicographic tool order | the model sees tool schemas sorted by code-unit name, identical on every machine and independent of plugin load order | `toolOrder === undefined` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:238` | config with no `toolOrder` and providers exposing `bash`, `todo_write`, `read` → `bash, read, todo_write` | default for `toolOrder`; `compareToolNames` is code-unit, not locale (`:250`) |
| `B07` | configured tool order | listed tools appear at their listed positions and all unlisted tools are inserted at the `<unlisted-tools>` marker, sorted among themselves | `name === TOOL_ORDER_REST ? rest : tools.filter(tool => tool.name === name)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:246` | `toolOrder: ['todo_write', '<unlisted-tools>', 'bash']` → `todo_write`, then `read`, then `bash` | a listed name that is hidden by a scope restriction is a normal absence, not an error (`:244` filters over visible `tools`) |
| `B08` | unregistered tool name rejected | `assemble()` rejects with `toolOrder lists unregistered tool "basj"; known tools: bash, read`; every model step fails until config or registration is fixed | `unknown.length > 0` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:240` | `toolOrder: ['basj', '<unlisted-tools>']` with `bash` and `read` registered | known-but-restricted names pass because validation uses `knownNames` (pre-restriction, `:239`); surfaces at assembly, not boot |
| `B09` | invalid toolOrder fails at load | the plugin never mounts: load rejects with `toolOrder must contain the "<unlisted-tools>" rest entry …` or `toolOrder lists "x" more than once` | `!seen.has(TOOL_ORDER_REST)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:222` | `toolOrder: ['bash']` (no rest entry) | the duplicate arm is the earlier `if (seen.has(name))` (`:219`); `undefined` returns early (`:216`), which is why the schema keeps `undefined` instead of `[]` (`:443`) |
| `B10` | reserved tool name rejected | `assemble()` rejects with `tool provider returned reserved tool name "<unlisted-tools>" …`, even when `toolOrder` is unset | `reserved !== undefined` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:235` | a provider returning a schema named `<unlisted-tools>` | checked before the `toolOrder === undefined` arm, so it is the first failure in `orderTools` |
| `B11` | interpolated render, empties dropped | the prompt is the non-empty sections interpolated and joined with one blank line; all-empty renders `''`; empty contexts produce `''` rather than a lone header | `text.length > 0` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:300` | default `personaPrefix: ''` plus one section → identity + that section, no stray blank paragraphs | same drop for contexts at `:343`; the empty snapshot short-circuits at `if (body.length === 0) return ''` (`:323`) |
| `B12` | unresolved variable fails render | `renderPrompt`/`renderContextSnapshot` throws naming the variable and the owning section/context; no prompt is sent | `!Object.hasOwn(variables, name)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:372` | section text `Your working directory is {{cwd}}.` with no `cwd` provider → `unknown prompt variable "{{cwd}}" in section "…"; registered variables: provider, model` | a registered name whose provider returned `undefined` throws the other message at `if (value === undefined)` (`:377`); `Object.hasOwn` keeps prototypes out |
| `B13` | malformed reference fails render | throws `malformed prompt variable reference … (references are complete simple {{name}} groups)`; a lone `{{` with no later `}}` is kept as literal prose instead | `text.indexOf('}}', open + 2) >= 0` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:359` | `{{ name }}` and `{{1st}}` fail the name test (`:368`); `see {{ this` stays literal (`:362`) | `{{}}` yields an empty name and takes the malformed arm (`:366`); the same guard runs for contexts (`:341`) |
| `B14` | literal contribution | `{{…}}` in a section or context marked `interpolate: false` reaches the model verbatim, with no lookup and no failure | `section.interpolate === false` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:299` | generated tool docs containing `{{name}}` with `interpolate: false` → braces survive | the context twin is `context.interpolate === false` (`:341`); whole-contribution only, there is no inline escape |
| `B15` | scoped contribution shadows global | the requesting scope's same-named section, context, or variable replaces the global one for that agent only; other agents and the global view keep the original | `this.layers.merge(scope, layer => layer.sections)` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:638` | global `tool:bash` section, then `agent.ctx.systemPrompt.section({ name: 'tool:bash', … })` → that agent's prompt uses the scoped text | `cross:` `@deepseek-ai/dsh-scope` owns nearest-wins order (`vendor/dsh-harness/packages/core/scope/src/store.ts:208`); variables follow the same rule by chain order (`:632`); the deployed persona is replaced by registering `PERSONA_PREFIX_SECTION` (`:197`) in the scope |

Excluded, because the outcome is not a branch a caller routes on: the registration-time guards — non-finite `order` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:486`, `:521`), duplicate names via `NamedEntries` (`:414`–`:422`), invalid variable names (`:569`) — throw synchronously from the registry call and are recorded under Invariants; the `system-prompt/change` emit (`:448`) is an unconditional payload-free notification on every registration and disposal, so no predicate selects it.

## Selection paths

```mermaid
flowchart TD
  E1(["await ctx.systemPrompt.assemble(context)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:621"])
  P1{"if (completeSections.length > 1) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:661"}
  P2{"if (completeSection === undefined && !runtimeContextSuppressed)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:688"}
  P3{"sections: completeSection === undefined<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:693"}
  B01["B01 plain assembly"]
  B02["B02 complete section restored"]
  B03["B03 multiple complete sections rejected"]
  B04["B04 runtime context suppressed"]

  E2(["assemble() tool collection<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:675"])
  P4{"if (reserved !== undefined) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:235"}
  P5{"if (toolOrder === undefined)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:238"}
  P6{"if (unknown.length > 0) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:240"}
  B06["B06 lexicographic tool order"]
  B07["B07 configured tool order"]
  B08["B08 unregistered tool name rejected"]
  B10["B10 reserved tool name rejected"]

  E3(["ctx.systemPrompt.section(...)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:485"])
  P7{"const scope = context.scope<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:622"}
  B15["B15 scoped contribution shadows global"]

  E4(["ctx.systemPrompt.suppressRuntimeContext()<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:537"])
  P8{"if (!(config.includeRuntimeContext ?? true)) this.suppressRuntimeContext()<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:474"}

  E5(["renderPrompt(assembly)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:297"])
  P9{"section.interpolate === false<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:299"}
  P10{"if (group === null) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:357"}
  P11{"text.indexOf('}}', open + 2) >= 0<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:359"}
  P12{"if (!VARIABLE_NAME.test(name)) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:368"}
  P13{"if (!Object.hasOwn(variables, name)) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:372"}
  P14{"if (value === undefined) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:377"}
  B11["B11 interpolated render, empties dropped"]
  B12["B12 unresolved variable fails render"]
  B13["B13 malformed reference fails render"]
  B14["B14 literal contribution"]

  E6(["new Context().plugin(SystemPrompt, config)<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:452"])
  P15{"if (!seen.has(TOOL_ORDER_REST)) {<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:222"}
  P16{"config.includeHarnessIdentity ?? true<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:456"}
  B05["B05 harness identity follows config"]
  B09["B09 invalid toolOrder fails at load"]

  E1 --> P1
  P1 -- "yes" --> B03
  P1 -- "no" --> P2
  P2 -- "yes" --> B01
  P2 -- "no" --> P3
  P3 -- "no" --> B02
  P3 -- "yes" --> B04
  E2 --> P4
  P4 -- "yes" --> B10
  P4 -- "no" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> P6
  P6 -- "yes" --> B08
  P6 -- "no" --> B07
  E3 --> P7
  P7 -- "scope set" --> B15
  E4 --> B04
  P8 -- "config false" --> B04
  E5 --> P9
  P9 -- "yes" --> B14
  P9 -- "no" --> P10
  P10 -- "yes" --> P11
  P11 -- "yes" --> B13
  P11 -- "no" --> B11
  P10 -- "no" --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> P13
  P13 -- "yes" --> B12
  P13 -- "no" --> P14
  P14 -- "yes" --> B12
  P14 -- "no" --> B11
  E6 --> P15
  P15 -- "yes" --> B09
  P15 -- "no" --> P16
  P16 -- "true / false" --> B05
```

## Invariants and traps

- Ordering is `order` then code-unit name, never locale: `comparePromptSections` returns `a.order - b.order || compareNames(a.name, b.name)` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:256`), so equal orders are deterministic across machines and a locale-sensitive sort would change the model-visible prompt.
- A complete section is captured *before* the waterfall (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:672`) and restored *after* it (`:693`): the `system-prompt/assemble` waterfall is authoritative for text only when no effective section is complete.
- Tool declarations are collected, cloned, and ordered before the waterfall (`structuredClone(parameters)`, `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:652`), and the waterfall receives no tool array (`:684`): a listener cannot add, drop, or reorder tools, and a provider's parameter object cannot leak mutations between assemblies.
- Interpolation is single-pass — substituted values are not rescanned (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:380`) — so a variable whose value contains `{{x}}` arrives literally; there is no recursive expansion to rely on.
- A suppress runtime-context suppressor cannot be undone: `includeRuntimeContext: false` registers one in the global layer at construction (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:474`) and no inverse API exists, so the deployment-wide switch is one-way for that `Context`.
- `refreshContext` walks the accepted contexts first and deletes each from the required map as it goes (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:597`), so a required provider already present is refreshed in place and never duplicated; anything left in the map is inserted at the first accepted entry whose provider carries a greater `order` (`:601`).
- Registration is an effect whose disposer is the Cordis effect disposer (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:489`), and every registration and disposal emits `system-prompt/change` (`:448`); the returned disposer is the only per-registration removal path, so dropping it leaves the entry in place until the owning context is disposed.
- The persona slot names are exported constants (`PERSONA_PREFIX_SECTION` at `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:197`, `PERSONA_SUFFIX_SECTION` at `:200`) — a composition must reuse the constant, because a different name duplicates the section instead of shadowing it.
- Traps: `toolOrder` misconfiguration surfaces on the first `assemble()` rather than at boot (shape-only validation at `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:222`); `interpolate: false` is whole-contribution only, with no inline escape (`README.md` §Known Limitations); nothing in this package registers `cwd`, so `{{cwd}}` in a persona template fails assembly before any model request (`README.md` §Contribute a prompt variable).
- The empty render is a legitimate result, not a failure: `renderPrompt` returns `''` when every section is empty or dropped (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:300`), and the agent loop — not this package — is what clears stale system nodes.

## Verify

```
# from vendor/dsh-harness/
pnpm vitest run packages/core/system-prompt
pnpm run typecheck
```

The three suites split the surface: `tests/system-prompt.spec.ts` (assembly, complete sections, interpolation failures), `tests/scoped.spec.ts` (shadowing, suppression, `refreshContext`), `tests/tool-order.spec.ts` (ordering, rest entry, reserved name).

## Nested package roots

None — this directory is a leaf; `src/` holds one file (`index.ts`) and the suites live at package level under `tests/`. Scoping storage and dispatch belong to `vendor/dsh-harness/packages/core/scope/`, which owns its own rows.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/core/system-prompt`
<!-- study:end -->
