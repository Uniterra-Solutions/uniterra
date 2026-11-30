# @deepseek-ai/dsh-experimental-ralph-bundle

<!-- study:begin -->
## Scope

A profile layer, not a program: the package has no runtime module (`src/index.ts` is empty) and ships one Cordis patch that inserts a group holding the experimental Ralph tool (`ralph-loop`) and the workflow engine it runs on. Callers get a switchable capability — enabling the bundle adds the tool to every Agent in every preset, disabling it removes the layer and the tool; the loop's behaviour itself (rounds, handoffs, results) belongs to `@deepseek-ai/dsh-tool-ralph`, and the engine to `@deepseek-ai/dsh-workflow-ptc`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Profile bundle selection | name in `dsh.profile.bundles`, or Plugins → Add plugin → `@deepseek-ai/dsh-experimental-ralph-bundle` → Install → Enable now | `vendor/dsh-harness/packages/experimental/ralph-bundle/package.json:41` |
| Plugin listing | Plugins panel reads `dsh.bundle.listedByDefault` from the manifest | `vendor/dsh-harness/packages/experimental/ralph-bundle/package.json:42` |
| Package module import | `import '@deepseek-ai/dsh-experimental-ralph-bundle'` | `vendor/dsh-harness/packages/experimental/ralph-bundle/src/index.ts:2` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | hidden by default | the card stays out of the default Plugin lists; the bundle is reachable only by name in Add plugin or as an installed profile dependency, and reappears in the list once installed or enabled | `"listedByDefault": false` | `vendor/dsh-harness/packages/experimental/ralph-bundle/package.json:42` | fresh Web profile → no Ralph entry in the default list; after Install + Enable the card is shown | display-only: the launcher ignores the field (`vendor/dsh-harness/packages/boot/plugin-manager/src/index.ts:564`); the `true`/absent side is not taken by this manifest |
| `B02` | not selected → inert | nothing is inserted: no `optional-ralph` group, no `ralph-loop` tool, agent tool lists and their cached request prefixes unchanged | the bundle name is absent from `dsh.profile.bundles`, so the patch is never read | `vendor/dsh-harness/packages/experimental/ralph-bundle/package.json:41` | profile `package.json` without the bundle name in `dsh.profile.bundles` | default path of profile selection |
| `B03` | `optional-ralph` group row | one group row appears, addressable by id in the plugin manager with its two child rows; profile patches can override or disable the whole Ralph layer by this id; the tool joins the global tool layer, so every Agent in every preset including minimal sees `ralph-loop` at its next request and live Sessions lose their cached prefix once | `id: optional-ralph` | `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:2` | `dsh.profile.bundles: ["@deepseek-ai/dsh-experimental-ralph-bundle"]` | cross: the profile composer owns patch ordering and errors (`vendor/dsh-harness/packages/experimental/ralph-bundle/README.md:40`) |
| `B04` | isolated workflow engine | Ralph's tool runs on a private `workflowEngine` instance: another workflow tool enabled in the same profile gets its own engine, so run state, concurrency budget and agent accounting are not shared with Ralph, and disabling Ralph's engine row leaves those tools untouched | `workflowEngine: true` | `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:6` | profile enabling both this bundle and `@deepseek-ai/dsh-tool-workflow` | cross: `@deepseek-ai/dsh-workflow` owns engine semantics; isolation is group-scoped |
| `B05` | tool row registration | the `tool-ralph` row registers the model-facing `ralph-loop` tool carrying this layer's config; overriding the row's config changes what every Agent gets on its next request, disabling the row removes the tool everywhere | `id: tool-ralph` | `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:12` | later profile patch targeting `tool-ralph` with a lower `maxRounds` | cross: `tool-ralph` declares `inject` on `workflowEngine` (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:18`); disabling `optional-ralph-workflow` alone leaves this row without its engine |
| `B06` | round ceiling | one Ralph call is capped at 64 rounds instead of the package default 256: a call asking for more fails before any child starts with `Ralph maxRounds 100 exceeds the deployment ceiling 64`, and a call without `maxRounds` stops at round 64 with status `budget-limited` | `maxRounds: 64` | `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:16` | `ralph-loop {objective: "port the parser", maxRounds: 100}` | cross: `@deepseek-ai/dsh-tool-ralph` owns the clamp (`vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:212`, budget-limit result at `:174`) |
| `B07` | import registers nothing | importing the package main yields an empty module namespace: no tool, service, or listener is registered, so an importer expecting self-registration gets nothing and must select the bundle through the profile | `export {}` | `vendor/dsh-harness/packages/experimental/ralph-bundle/src/index.ts:2` | `import * as ralph from '@deepseek-ai/dsh-experimental-ralph-bundle'` → `{}` | the patch is the only registration path; documented at `vendor/dsh-harness/packages/experimental/ralph-bundle/README.md:40` |

Excluded, because the caller cannot tell which way they went: `provider: spawn` (`cordis.patch.yml:11`) and `subagentProvider: spawn` (`cordis.patch.yml:15`) reproduce the owning packages' defaults (`workflow-ptc/src/index.ts:107`, `tool-ralph/src/index.ts:34`) and only pin the deployment choice; `group: true` (`cordis.patch.yml:4`) selects Cordis group semantics with no Ralph-specific observable; `./locale/*.json`, `icon.svg` and `docs/` are display metadata read by the plugin manager, not decisions.

## Selection paths

```mermaid
flowchart TD
  E1(["profile lists the bundle in dsh.profile.bundles"])
  E2(["import the package main"])
  E3(["Plugins list / Add plugin"])
  P0{"#quot;patch#quot;: #quot;./cordis.patch.yml#quot;<br/>vendor/dsh-harness/packages/experimental/ralph-bundle/package.json:41"}
  P1{"id: optional-ralph<br/>vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:2"}
  P2{"workflowEngine: true<br/>vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:6"}
  P3{"id: tool-ralph<br/>vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:12"}
  P4{"maxRounds: 64<br/>vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:16"}
  P5{"#quot;listedByDefault#quot;: false<br/>vendor/dsh-harness/packages/experimental/ralph-bundle/package.json:42"}
  B02["B02 not selected, nothing inserted"]
  B03["B03 optional-ralph group row"]
  B04["B04 isolated workflow engine"]
  B05["B05 tool row registration"]
  B06["B06 round ceiling 64"]
  B07["B07 import registers nothing"]
  B01["B01 hidden by default"]
  E1 --> P0
  P0 -- "no" --> B02
  P0 -- "yes" --> P1
  P1 -- "yes" --> B03
  B03 --> P2
  P2 -- "yes" --> B04
  B03 --> P3
  P3 -- "yes" --> B05
  B05 --> P4
  P4 -- "yes" --> B06
  E2 --> B07
  E3 --> P5
  P5 -- "yes" --> B01
```

## Invariants and traps

- The patch has one unconditional `- insert:` row set and no per-row guards, so enabling the bundle always inserts the engine and the tool together; there is no configuration that registers the tool without its engine — `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:1`.
- Disabling only `optional-ralph-workflow` leaves `tool-ralph` with an unsatisfied `workflowEngine` inject, so the tool silently never activates instead of failing loudly — `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:8` against `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:18`.
- The row ids `optional-ralph`, `optional-ralph-workflow` and `tool-ralph` are a public override surface; renaming one orphans every profile patch that targets it, and an override alone does not select the bundle — `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:2`, `:8`, `:12`.
- `isolate.workflowEngine` is group-scoped: a future Ralph row placed outside this group silently uses the profile's engine instead of the private one — `vendor/dsh-harness/packages/experimental/ralph-bundle/cordis.patch.yml:5`.
- `maxRounds: 64` is a ceiling, not a hint: a model cannot ask for more rounds, so the way to raise it is a config patch on `tool-ralph`, never a prompt change — `vendor/dsh-harness/packages/experimental/tool-ralph/src/index.ts:212`.
- The package main must stay empty; adding a registration there would register the tool on every import and break the function-plugin export rules — `vendor/dsh-harness/packages/experimental/ralph-bundle/src/index.ts:2` (rule: `vendor/dsh-harness/packages/AGENTS.md`).
- The bundle ships switched off in Web and Desktop and its listing field is display-only, so hiding the card is not an enforcement of "off" — not enforced; `vendor/dsh-harness/packages/experimental/ralph-bundle/README.md:12`.

## Verify

```
pnpm run typecheck                                   # no tests of its own; the package emits only an empty module
pnpm run test -- packages/boot/plugin-manager        # listedByDefault filtering and bundle row rendering
pnpm dsh --profile headless "list your tools"        # optional-ralph absent until the bundle is enabled
```

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.` The two rows it inserts are owned by sibling packages, not nested ones: `vendor/dsh-harness/packages/experimental/tool-ralph/` (the `ralph-loop` tool) and `vendor/dsh-harness/packages/workflow/workflow-ptc/` (the workflow engine behind `provider: spawn`).

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/experimental/ralph-bundle`
<!-- study:end -->
