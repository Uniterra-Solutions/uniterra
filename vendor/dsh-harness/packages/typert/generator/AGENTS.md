# typert generator

<!-- study:begin -->
## Scope

This directory turns a TypeScript workspace into published Typert artifacts: it discovers the packages whose public
exports carry Cordis services/events or `@typert` roots, builds one compiler-independent model per independent
program face (`host`, `client`), and emits `lib/typert.<face>.{js,d.ts}` (plus `lib/typert.remote-client.*` for a
Host face that has Remote methods) together with the Zod and tool-schema projections that go inside them. Its
callers are two: the repository build (a tsdown plugin on the `./tsdown` subpath, or a bundle-free pass through
`writeWorkspaceArtifacts`) and static consumers that read the `FaceModel` without emitting. The same model feeds the
Cordis documentation catalog, whose type-link and inherited-entry taxonomy is passed in by the caller rather than
owned here (`vendor/dsh-harness/packages/typert/generator/src/cordis-catalog.ts:112`).

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| exported fn `WorkspaceTypertGenerator.generate()` / `.generateContributors()` | `new WorkspaceTypertGenerator(root, options).generate(packages?, faces?)` | `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:77` |
| tsdown plugin `typertPlugin()` (composes `decoratorPlugin()`) | `typertPlugin({ mode: 'workspace', faces: ['host'] })` in a `tsdown.config.ts` | `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:97` |
| exported fn `FaceModelEmitter.emit()` | `new FaceModelEmitter(face).emit('@deepseek-ai/dsh-shell')` | `vendor/dsh-harness/packages/typert/generator/src/emitter.ts:106` |
| exported fn `writePackageArtifacts()` / `writeWorkspaceArtifacts()` | `writeWorkspaceArtifacts(root, artifacts)` | `vendor/dsh-harness/packages/typert/generator/src/artifact-files.ts:29` |
| exported fn `projectToolSchema()` | `projectToolSchema(renderer, invocation.input[0].type, true, false)` | `vendor/dsh-harness/packages/typert/generator/src/tool-schema.ts:34` |
| exported fn `findWorkspaceRoot()` | `findWorkspaceRoot(packageOutDir)` | `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:187` |
| exported class `CordisCatalogProjector.project()` | `new CordisCatalogProjector(face, sourceDeclarations, policy).project()` | `vendor/dsh-harness/packages/typert/generator/src/cordis-catalog.ts:158` |

`WorkspaceAnalyzer` and `analyzeInBatches()` are the lower-level surface behind the first row
(`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:360`); `checkDiagnostics` and `rejectBuildOutputs`
are its behaviour switches (`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:371`,
`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:385`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | every contributor emitted | one artifact per contributor face; `js`/`dts` returned in the result and, through a writer, on disk | `const selected = new Set(packages ?? contributors)` | `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:79` | `new WorkspaceTypertGenerator(root).generate()` | default. Passing `packages` narrows emission only — analysis still covers every contributor, so declaration merges and output bytes are unchanged (`vendor/dsh-harness/packages/typert/generator/src/workspace.ts:92`) |
| `B02` | publication contract rejection | `TypertAnalysisError` naming the required subpath (`./typert`, `./client/typert`, `./remote`) and the exact `types`/`default` pair; no artifact for that package is returned | `if (!sameExport(actual, expected)) {` | `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:130` | a manifest whose `./typert` maps to `./lib/typert.js` instead of `./lib/typert.host.js` | the `files` list is checked in the same pass (`vendor/dsh-harness/packages/typert/generator/src/workspace.ts:136`); a Host artifact without Remote methods that still publishes `./remote` is rejected at `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:158` |
| `B03` | contributors-only pass with no opt-in | returns `[]` and constructs no analyzer, so nothing is parsed or written | `return packages.length === 0 ? [] : this.generate(packages, faces)` | `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:113` | a workspace where no `package.json` has `./typert`, `./client/typert` or `./remote` | default for `generateContributors()`: emit only opt-in packages |
| `B04` | workspace-mode generation off the main thread | the first `buildStart` starts generation in a Worker Thread; the first `writeBundle` awaits it and writes every contributor at once, later bundles of the pass return without waiting | `if (pluginOptions.mode === 'workspace') void workspaceGeneration(findWorkspaceRoot(inputOptions.cwd))` | `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:119` | `typertPlugin({ mode: 'workspace' })` over a 40-package build | default is package mode (no `mode`): generation runs synchronously in that bundle's `writeBundle`. A worker crash, early exit, or malformed message fails the bundle with `TypertWorkerError` (`vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:178`) |
| `B05` | package that did not opt in | that bundle writes no Typert file; the pass continues for other packages | `if (manifest.name === undefined \|\| !hasTypertExport(manifest.exports)) return` | `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:143` | a package whose `exports` has no `./typert` | in package mode a contributing package's artifacts are filtered to that package and written at `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:152`; the default arm (opt-in package, no `mode`) writes only the bundled package |
| `B06` | Host artifact carries Remote client files | the emitted result gains a `remote` field (`js`, `dts`, `dtsMap`), which the writer turns into `lib/typert.remote-client.*` | `...(this.face.face === 'host' && packageModel.invocations.length > 0` | `vendor/dsh-harness/packages/typert/generator/src/emitter.ts:125` | a Host service with a `@typert` Remote method | default: no `remote` field, so a `./remote` consumer cannot resolve — which is why `B02` rejects a `./remote` export without methods |
| `B07` | stale Remote client removal | the three `lib/typert.remote-client.{js,d.ts,d.ts.map}` files are deleted from that package's `lib/` | `if (!emittedRemote && artifacts.some(artifact => artifact.face === 'host')) {` | `vendor/dsh-harness/packages/typert/generator/src/artifact-files.ts:43` | a Host package whose last Remote method was deleted since the previous build | default: any Remote artifact in the call keeps the files; `rmSync` is `force: true`, so a missing file is not an error |
| `B08` | tool-schema projection refused | `ToolSchemaError` with the construct named; the caller reports an absent `jsonSchema` rather than a narrower schema | `` ``default: return fail(`unsupported selected ${node.kind} type`)`` `` | `vendor/dsh-harness/packages/typert/generator/src/tool-schema.ts:75` | `Map<string, string>` or a template-literal type selected as a tool parameter | default: the construct projects into the `@deepseek-ai/dsh-tools` subset; a union whose branches overlap with no required discriminator also fails (`vendor/dsh-harness/packages/typert/generator/src/tool-schema.ts:125`) |
| `B09` | workspace root not found | `Error` — `typert-generator: cannot find workspace root above <start>`; the plugin's `writeBundle` therefore fails the bundle | `` ``if (parent === current) throw new Error(`typert-generator: cannot find workspace root above ${start}`)`` `` | `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:191` | `findWorkspaceRoot('/tmp')`, or a bundle outside the workspace | default: returns the nearest ancestor holding both `tsconfig.host.json` and `packages/` (`vendor/dsh-harness/packages/typert/generator/src/workspace.ts:189`) |
| `B10` | deprecated catalog entries dropped | the event is absent from the projected `CordisCatalogModel` and from the rendered runtime API | `if (parsed.deprecated) continue` | `vendor/dsh-harness/packages/typert/generator/src/cordis-catalog.ts:189` | `@deprecated` in an event's JSDoc | default: the entry is validated and rendered; the same predicate drops services at `vendor/dsh-harness/packages/typert/generator/src/cordis-catalog.ts:297` |

Excluded, because the caller cannot tell them apart: the registrations memo key
(`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:532`), the default-library parse cache
(`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:211`), `checkedProjects` deduplication
(`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:623`), and the `active`-set recursion guard in
`projectToolSchema` (`vendor/dsh-harness/packages/typert/generator/src/tool-schema.ts:42`) — all are internal
caching or defensive guards that do not change output.

## Selection paths

```mermaid
flowchart TD
  E1(["generate(packages?, faces?) / generateContributors(faces?)"])
  E2(["typertPlugin({ mode, faces })"])
  E3(["emit(packageName)"])
  E4(["writePackageArtifacts(packageDir, artifacts)"])
  E5(["projectToolSchema(renderer, type, closedObjects, optional)"])
  E6(["findWorkspaceRoot(start)"])
  E7(["CordisCatalogProjector.project()"])

  E1 --> C1{"return packages.length === 0 ? [] : this.generate(packages, faces)<br/>vendor/dsh-harness/packages/typert/generator/src/workspace.ts:113"}
  C1 -- "yes: nobody opts in" --> B03["B03 empty result, nothing parsed"]
  C1 -- "no" --> C2{"if (!sameExport(actual, expected)) {<br/>vendor/dsh-harness/packages/typert/generator/src/workspace.ts:130"}
  C2 -- "yes: manifest mismatch" --> B02["B02 TypertAnalysisError, no artifact"]
  C2 -- "no" --> B01["B01 artifact per contributor face"]

  E2 --> C3{"if (pluginOptions.mode === 'workspace')<br/>vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:119"}
  C3 -- "yes" --> B04["B04 worker generates, first writeBundle writes all"]
  C3 -- "no" --> C4{"if (manifest.name === undefined || !hasTypertExport(manifest.exports)) return<br/>vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:143"}
  C4 -- "yes" --> B05["B05 nothing written for this bundle"]

  E3 --> C5{"...(this.face.face === 'host' && packageModel.invocations.length > 0<br/>vendor/dsh-harness/packages/typert/generator/src/emitter.ts:125"}
  C5 -- "yes" --> B06["B06 remote js, dts and dtsMap on the artifact"]

  E4 --> C6{"if (!emittedRemote && artifacts.some(artifact => artifact.face === 'host')) {<br/>vendor/dsh-harness/packages/typert/generator/src/artifact-files.ts:43"}
  C6 -- "yes" --> B07["B07 typert.remote-client.* deleted"]

  E5 --> C7{"default: return fail(`unsupported selected ${node.kind} type`)<br/>vendor/dsh-harness/packages/typert/generator/src/tool-schema.ts:75"}
  C7 -- "reached" --> B08["B08 ToolSchemaError instead of a weaker schema"]

  E6 --> C8{"if (parent === current) throw new Error(`typert-generator: cannot find workspace root above ${start}`)<br/>vendor/dsh-harness/packages/typert/generator/src/workspace.ts:191"}
  C8 -- "yes" --> B09["B09 Error, the bundle fails"]

  E7 --> C9{"if (parsed.deprecated) continue<br/>vendor/dsh-harness/packages/typert/generator/src/cordis-catalog.ts:189"}
  C9 -- "yes" --> B10["B10 entry missing from the catalog"]
```

## Invariants and traps

- A package's artifacts and the `package.json` that publishes them must change together: `exports` and `files` are
  both read, and a mismatch fails the whole pass before any write —
  `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:130` and
  `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:136`.
- `writePackageArtifacts` writes file by file, so a failed write leaves that package's `lib/` partially replaced; a
  workspace pass stops at the first failing package and later packages keep their previous files —
  `vendor/dsh-harness/packages/typert/generator/src/artifact-files.ts:34`.
- Stale-Remote cleanup is keyed on the `host` face only, so passing only client artifacts into
  `writePackageArtifacts` never deletes Remote files —
  `vendor/dsh-harness/packages/typert/generator/src/artifact-files.ts:43`.
- In workspace mode the first `writeBundle` adds the root to `emittedWorkspaces` **before** awaiting the worker, so
  a second bundle of the same root returns without waiting and cannot report the failure —
  `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:131`.
- `findWorkspaceRoot` needs both `tsconfig.host.json` and `packages/` in the same directory, so a package's own face
  leaf config never satisfies it — `vendor/dsh-harness/packages/typert/generator/src/workspace.ts:189`.
- The decorator transform fires only when the module id is TypeScript **and** `DECORATOR_SYNTAX` matches, and that
  regex is anchored to a leading `@` line; a decorator written after a non-decorator statement passes through
  untranspiled — `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:72`.
- The tsdown path disables the per-package diagnostic pass unconditionally (`TSC_OWNED_DIAGNOSTICS`), so a plugin
  build cannot substitute for `tsc -b` — `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:40`.
- `CordisCatalogPolicy` values (linked type pages, exemptions, inherited entries, `runtimeDeclarationMaxChars`) are
  caller-owned; this package must not acquire a copy of the repository's documentation taxonomy —
  `vendor/dsh-harness/packages/typert/generator/src/cordis-catalog.ts:112`.
- Worker result parsing is a wire boundary and validates every field before use; an unexpected message shape is a
  failure, never a partial success — `vendor/dsh-harness/packages/typert/generator/src/tsdown-plugin.ts:216`.
- Byte-identical re-runs depend on discovery order, not filesystem order: contributors are sorted by package name
  before emission (`vendor/dsh-harness/packages/typert/generator/src/analyzer.ts:476`) and each runtime type list is
  sorted by declaration name (`vendor/dsh-harness/packages/typert/generator/src/emitter.ts:184`).

## Verify

```
pnpm vitest run packages/typert/generator/tests/tsdown-plugin.spec.ts
pnpm vitest run packages/typert/generator/tests
tsx scripts/generate-typert.ts
pnpm run verify-cordis-catalog
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. (`tests/fixtures/` holds fake packages that
exist only to exercise the analyzer.)

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/typert/generator`
<!-- study:end -->
