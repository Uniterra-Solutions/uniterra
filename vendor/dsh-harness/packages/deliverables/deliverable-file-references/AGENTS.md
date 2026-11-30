# deliverable-file-references

<!-- study:begin -->
## Scope

Mounting this plugin adds exactly one fixed paragraph to the assembled system prompt: guidance telling the model how to link files and when to deliver results through `present` and file cards. Callers get no tools, no configuration fields, no GUI, and no transport; they get model-visible text placed at a centrally owned slot (order 9000) for as long as the plugin fiber is mounted. Deleting the composition row is the whole off switch, and every host that does not mount it sees no guidance at all.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply(ctx)` | `- id: deliverable-file-references` + `name: '@deepseek-ai/dsh-deliverable-file-references'` in a `cordis.yml` row | `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:24` |
| Web composition row | `- id: deliverable-file-references` | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:378` |
| SDK composition row | `- id: deliverable-file-references` | `vendor/dsh-harness/packages/bundle/sdk-app/cordis.patch.yml:86` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | paragraph registered | `systemPrompt.assemble()` returns a section named `ui:deliverable-file-references` whose `text` is the fixed paragraph; the model reads it after all tool guidance | `ctx.systemPrompt.section({` | `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:25` | Web `fresh-round-trip` session: `vendor/dsh-harness/snapshots/web/fresh-round-trip/system-prompt.expected.md:37` | default; the paragraph disappears the moment `apply` returns without a mount |
| `B02` | deferred, no service | plugin never reaches `apply`; no section is ever registered, so every assembly lacks the paragraph and the loader reports the plugin waiting on a service | `export const inject = ['systemPrompt']` | `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:9` | a test composition that mounts this plugin without `SystemPrompt` | cross: `dsh-system-prompt` provides the injected service |
| `B03` | placement at 9000 | section sorts after every `TOOL_*` order (max `TOOL_COMPUTER_USE` 3100) and before `STRUCTURED_OUTPUT` 9900; ties break by name | `DELIVERABLE_FILE_REFERENCES: 9000,` read at `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:27` | `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:167` | any assembly: index of `ui:deliverable-file-references` in `sections` sits just before structured-output guidance | cross: `dsh-system-prompt` owns the number; ties break by `comparePromptSections` (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:255`) |
| `B04` | unloaded / disabled | next `assemble()` has no `ui:deliverable-file-references` section (`some(...)` is `false`) and `system-prompt/change` fires on disposal | `await mounted.dispose()` | `vendor/dsh-harness/packages/deliverables/deliverable-file-references/tests/prompt.spec.ts:38` | deleting the `- id: deliverable-file-references` row from a custom composition | state machine: `section()` returns the fiber-scoped effect disposer (`vendor/dsh-harness/packages/core/system-prompt/src/index.ts:489`) |

## Selection paths

```mermaid
flowchart TD
  E1(["- id: deliverable-file-references<br/>vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:378"])
  P1{"export const inject = ['systemPrompt']<br/>vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:9"}
  P2{"DELIVERABLE_FILE_REFERENCES: 9000,<br/>vendor/dsh-harness/packages/core/system-prompt/src/index.ts:167"}
  E2(["await mounted.dispose()<br/>vendor/dsh-harness/packages/deliverables/deliverable-file-references/tests/prompt.spec.ts:38"])
  B01["B01 paragraph registered"]
  B02["B02 deferred, no service"]
  B03["B03 placement at 9000"]
  B04["B04 unloaded / disabled"]
  E1 --> P1
  P1 -- "absent" --> B02
  P1 -- "present" --> P2
  P2 --> B03
  P2 --> B01
  E2 --> B04
```

## Invariants and traps

- The plugin is a function plugin: named `name` / `inject` / `apply`, no default export. Adding a default export makes the Loader discard the namespace and the `inject` declaration stops applying — `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:6`
- The paragraph is a module constant, not a `text(context)` function, so it is byte-identical across sessions, turns, and scopes — no per-turn values, no interpolation — `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:12`
- The text is pinned verbatim three ways: the inline snapshot (`vendor/dsh-harness/packages/deliverables/deliverable-file-references/tests/prompt.spec.ts:25`), the web/sdk `system-prompt.expected.md` sidecars (`vendor/dsh-harness/packages/deliverables/deliverable-file-references/tests/prompt.spec.ts:28`–`vendor/dsh-harness/packages/deliverables/deliverable-file-references/tests/prompt.spec.ts:36`), and the shipped-composition e2e (`vendor/dsh-harness/apps/web/tests/shipped-composition.e2e.ts:617`). Any wording edit re-records all of them; a partial edit fails as a snapshot diff.
- Registration is an effect, not a mutation: the section exists only while the fiber lives, and Cordis removes it on unload — `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:489`
- Registering the same section name twice in one layer throws rather than merging; scoped (agent-preset) registrations shadow the global one instead — `vendor/dsh-harness/packages/core/system-prompt/src/index.ts:478` (JSDoc) — not enforced from this package.
- The guidance names `present` and file cards unconditionally; this package does not mount `dsh-tool-present` and cannot tell whether the host has it. A composition that drops the `present` row leaves the model instructed to use a tool it cannot call — `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:15` — not enforced.
- The order number must come from `getSectionOrder`; hardcoding 9000 here would silently fork the placement table — `vendor/dsh-harness/packages/deliverables/deliverable-file-references/src/index.ts:27`
- `locale/*.json` carries only package metadata (title, description) for docs surfaces; nothing in this package reads it at runtime — `vendor/dsh-harness/packages/deliverables/deliverable-file-references/locale/en.json:3`

## Verify

```
pnpm vitest run packages/deliverables/deliverable-file-references/tests/prompt.spec.ts
pnpm run test:snapshot -t fresh-round-trip
pnpm run test:e2e -- apps/web/tests/shipped-composition.e2e.ts
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/deliverables/deliverable-file-references`
<!-- study:end -->
