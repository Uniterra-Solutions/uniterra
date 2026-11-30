# agent-preset

<!-- study:begin -->
## Scope

A Cordis plugin that declares one Agent preset: it takes a `config` row (`id`, optional display fields, child plugin entries), submits it to the `agentPresets` registry, and hands the registry's disposer back to Cordis. A profile that loads this row gets a selectable preset whose child plugin tree is mounted and audited by the sibling registry package; a failing child row leaves a listed, diagnosable preset instead of an unloadable declaration. The package also ships the `skills/dsh-doc` directory, which a profile's `skill-filesystem` mounts as the single `dsh-doc` skill.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin class `AgentPreset` (default export) | a Loader row `- name: '@deepseek-ai/dsh-agent-preset'` with `config: { id, plugins }` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:12` |
| Exported `Config` type (`PresetDefinition`) | `import type { Config } from '@deepseek-ai/dsh-agent-preset'` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:9` |
| Shipped skill root `skills/` | `skill-filesystem` row with `customSkillDirs` resolving to this package's `skills` directory | `vendor/dsh-harness/packages/preset/agent-preset/package.json:28` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | registered and mounted (default) | the preset appears in `agentPresets.list()` with its child plugins activated; the returned disposer removes it on teardown | `yield await this.ctx.agentPresets.register(this.config)` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:28` | `- id: preset-standard` / `config: { id: standard, order: 1, plugins: [...] }` (`vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:5`) | default; activation is awaited inside `[Service.init]`, so the declaring row does not finish loading before the children mount |
| `B02` | `id` absent | declaration fails to load with a Config validation error; no preset is recorded | `id: z.string().required(),` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:17` | `config: { plugins: [] }` | schema presence check only; the empty-string case is `B03` |
| `B03` | `id` empty or whitespace | declaration load fails with `Preset id must not be empty` | `!definition.id.trim()` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:99` | `config: { id: '   ', plugins: [] }` | cross: `agent-preset-registry`; local call `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:28`; thrown before the definition is recorded |
| `B04` | duplicate `id` | declaration load fails with `Duplicate agent preset: <id>`; the earlier declaration keeps the row | `this.definitions.has(definition.id)` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:100` | a second `config: { id: standard, plugins: [] }` beside `preset-standard` | cross: `agent-preset-registry`; local call `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:28`; keyed on `config.id`, not on the Loader row `id` |
| `B05` | `plugins` absent or not an array | declaration fails to load with a Config validation error | `plugins: z.array(z.any()).required(),` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:22` | `config: { id: bare }` | deliberate: `z.array(z.any())` leaves row structure to the registry (`src/index.ts:21`) |
| `B06` | structurally invalid child row | registration resolves and the preset is listed with a `broken` diagnostic; it is not usable and no declaration error is raised | `problem !== undefined` | `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:124` | `plugins: [{}]` (a row with no `name`) | cross: `agent-preset-registry`; local call `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:28`; the registry catches, records `broken`, and warns (`:134`); mount failures land in the same field |
| `B07` | display fields omitted | registration succeeds; the listed row omits `name`/`description`, `order` falls back to `Infinity` in the roster sort | `name: z.string(),` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:18` | `config: { id: bare, plugins: [] }` with no `name` | `description` (`:19`) and `order` (`:20`) are optional the same way; absent fields are spread conditionally (`agent-preset-registry/src/index.ts:198`) and sorted last (`:204`) |
| `B08` | `agentPresets` service missing | the row stays inert: no preset is registered and no declaration error names the missing service; it activates once the service appears | `static inject = ['agentPresets']` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:13` | a composition that omits `- id: agent-preset-registry` | Cordis inject gating; the registry must be declared before or beside the preset row |
| `B09` | child `!!js` expressions deferred | child entries keep their expression objects instead of being evaluated at declaration, so each expression is evaluated when that child plugin activates | `static readonly [EntryGroup.key] = true` | `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:15` | `disabled: !!js process.platform === 'win32'` on the `tool-bash` child (`vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:26`) | removing the marker breaks every preset that branches on `process.platform` at declaration time |
| `B10` | shipped `dsh-doc` skill | a profile mounting `skills/` lists exactly one skill, `dsh-doc`, whose content is `SKILL.md` without frontmatter; its references and templates resolve under the reported base directory | `name: dsh-doc` | `vendor/dsh-harness/packages/preset/agent-preset/skills/dsh-doc/SKILL.md:2` | `customSkillDirs` entry resolving to this package's `skills` (`vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:130`) | cross: `skill-filesystem` owns discovery/rendering; the package only ships the directory (`package.json:28`) |

## Selection paths

```mermaid
flowchart TD
  E1(["Cordis Loader applies a @deepseek-ai/dsh-agent-preset row"])
  P9{"static readonly [EntryGroup.key] = true<br/>vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:15"}
  B09["B09 child !!js expressions deferred"]
  P0{"static inject = ['agentPresets']<br/>src/index.ts:13"}
  B08["B08 declaration inert"]
  P1{"id: z.string().required(),<br/>src/index.ts:17"}
  B02["B02 load fails: id absent"]
  B07["B07 display fields unset (still registers)"]
  P2{"plugins: z.array(z.any()).required(),<br/>src/index.ts:22"}
  B05["B05 load fails: plugins absent"]
  P3{"!definition.id.trim()<br/>agent-preset-registry/src/index.ts:99"}
  B03["B03 load fails: empty id"]
  P4{"this.definitions.has(definition.id)<br/>agent-preset-registry/src/index.ts:100"}
  B04["B04 load fails: duplicate id"]
  P5{"problem !== undefined<br/>agent-preset-registry/src/index.ts:124"}
  B06["B06 listed with broken diagnostic"]
  B01["B01 default: registered and mounted"]
  S1(["skill-filesystem mounts skills/"])
  P10{"name: dsh-doc<br/>skills/dsh-doc/SKILL.md:2"}
  B10["B10 one skill dsh-doc exposed"]

  E1 --> P9
  P9 -- "child row carries !!js" --> B09
  P9 -- "literal child config" --> P0
  P0 -- "service never provided" --> B08
  P0 -- "service present" --> P1
  P1 -- "id absent" --> B02
  P1 -- "id present" --> P2
  P1 -- "name absent, id present" --> B07
  P2 -- "plugins absent or not an array" --> B05
  P2 -- "plugins array" --> P3
  P3 -- "id empty or whitespace" --> B03
  P3 -- "id non-empty" --> P4
  P4 -- "id already registered" --> B04
  P4 -- "free id" --> P5
  P5 -- "invalid child row" --> B06
  P5 -- "no problem" --> B01
  S1 --> P10
  P10 -- "frontmatter name matches dsh-doc" --> B10
```

## Invariants and traps

- `[Service.init]` awaits `register()` before yielding the disposer, and the registry awaits activation before returning, so the declaring row's load does not complete until the child tree is mounted or the failure is recorded — `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:28`, `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:115`.
- The registry inserts the definition before activating it, so validation failures thrown before insertion (`B03`, `B04`) fail the declaration while activation failures (`B06`) leave a listed, broken row — `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:99`-`102`, `:134`.
- The yielded disposer is the only removal path and the declaring plugin owns it; disposal retires the generation only when no Agent holds it, so a live Agent keeps its composition after the declaration is edited or removed — `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:28`, `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:107`, `:165`.
- The Loader row `id` and `config.id` are different keys: `id` addresses Loader edits, `config.id` is the session-visible preset identity and the duplicate key — `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:16`, `vendor/dsh-harness/packages/preset/agent-preset-registry/src/index.ts:100`.
- `plugins` is typed `z.array(z.any())` on purpose; adding element validation here would duplicate the registry's `entryListProblem`, and the two would drift — `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:21`.
- The `EntryGroup` marker must stay `true`; without it `!!js` in child config is evaluated during declaration, before the child's own Config is known — `vendor/dsh-harness/packages/preset/agent-preset/src/index.ts:15`.

## Verify

```
pnpm vitest run packages/preset/agent-preset/tests/skills.spec.ts
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf. The sibling `vendor/dsh-harness/packages/preset/agent-preset-registry/` owns activation, revision retention, roster listing and default selection; its branches are cited above as `cross:` only.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e925731 HEAD -- vendor/dsh-harness/packages/preset/agent-preset`
<!-- study:end -->
