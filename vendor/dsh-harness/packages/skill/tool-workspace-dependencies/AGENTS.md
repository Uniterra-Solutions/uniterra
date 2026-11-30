# tool-workspace-dependencies

<!-- study:begin -->
## Scope

This package answers one model question — "where are the bundled Python, Node.js and pnpm?" — with absolute paths and the distribution versions recorded in the payload's `runtime.json`, and it does so from a payload that is either used where it lies or copied under the Harness home on first use. Callers get a flat `WorkspaceDependencies` object (`python`, `pythonPackages`, `pythonDistributions`, plus `node`, `nodePackages`, `pnpm` when the payload ships them); nothing is added to `PATH`, no package is installed, and the user's environment is unchanged. Repo build scripts import the same exported helpers (`parsePrimaryRuntime`, `workspaceDependencyPaths`, `copyPrimaryRuntime`) to validate and assemble carrier payloads.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` | `cordis.yml` entry `- name: '@deepseek-ai/dsh-tool-workspace-dependencies'` with `config: {source, root?}` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:285` |
| Tool `load_workspace_dependencies` | model tool call with empty parameters `{}` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:294` |
| exported `parsePrimaryRuntime(value)` | build scripts: `parsePrimaryRuntime(JSON.parse(readFileSync(...)))` (`vendor/dsh-harness/apps/desktop/scripts/prepare-primary-runtime.ts:27`) | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:82` |
| exported `readPrimaryRuntime(root)` | `apps/desktop/scripts/prepare-runtime.ts:68` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:130` |
| exported `primaryRuntimePythonAliases(root, manifest)` | `apps/desktop/scripts/macos-runtime.ts:30` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:142` |
| exported `copyPrimaryRuntime(source, destination, manifest)` | `scripts/primary-runtime/prepare.ts:245` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:170` |
| exported `workspaceDependencyPaths(root, manifest)` | `scripts/primary-runtime/prepare.ts:237` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:183` |
| exported `resolvePrimaryRuntime(source)` | tool in-place path, `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:313` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:234` |
| exported `installPrimaryRuntime(source, root)` | tool installed path, `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:313` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:248` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | in-place payload | result paths point into `source`; nothing is written and `root` is never created | `config.root === undefined` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:313` | `config: {source: /opt/dsh/primary-runtime}` → `python` = `/opt/dsh/primary-runtime/dependencies/python/bin/python3` | the default when `root` is omitted; aliases are validated (`src/index.ts:236`) but not materialized |
| `B02` | installed payload | first call copies the payload under `root` (creating `dirname(root)`) before answering; later calls answer from disk | `config.root === undefined ? resolvePrimaryRuntime(config.source) : installPrimaryRuntime(config.source, config.root)` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:313` | `config: {source: ..., root: ~/.dsh/runtimes/dsh-primary-runtime}` → a full tree appears under `root` | second ternary arm; staging dir + swap at `src/index.ts:261-273` |
| `B03` | installed tree reused | no copy and no change: an existing tree is re-validated and returned, so files a user added under `site-packages` survive | `JSON.stringify(await readPrimaryRuntime(root)) === JSON.stringify(manifest)` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:255` | call the tool twice with an unchanged `runtime.json`; a `user-package.py` written between calls is still there | comparison is of the *normalized* manifests, so a legacy and a flat manifest describing the same payload reuse one tree |
| `B04` | interrupted swap recovered | a leftover `root.previous` is renamed back to `root` and becomes the tree callers see | `!rootExists && previousExists` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:254` | process dies between `rename(root, previous)` and `rename(staging, root)`; next tool call restores the old tree | `root.previous` is derived at `src/index.ts:251` |
| `B05` | linked installation path refused | throws `primary runtime: installation path is a filesystem link: <path>`; the link target is untouched | `(await lstat(path)).isSymbolicLink()` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:215` | `root` is a symlink to a directory outside the Harness home | `exists` is called on `root`, `root.previous` and `root/runtime.json` (`src/index.ts:252-255`) |
| `B06` | wrong payload entry kind | throws `primary runtime: expected <file\|directory> at <path>`; in installed mode no `runtime.json` appears under `root` | `!(kind === 'file' ? entry.isFile() : entry.isDirectory())` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:207` | the declared `python` path is a directory, or `pythonPackages` is a regular file | same check in both modes; absent optional fields are skipped at `src/index.ts:205` |
| `B07` | incompatible target | throws `primary runtime: incompatible platform or architecture`; payload never copied | `manifest.platform !== process.platform \|\| manifest.arch !== process.arch` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:225` | a `darwin`/`arm64` payload mounted on `linux`/`x64` | cross: `process.platform` / `process.arch`; the manifest's own allowed values are `PLATFORMS` (`src/index.ts:61`) and `x64`/`arm64` (`src/index.ts:94`) |
| `B08` | legacy components normalized | a pre-hash `components` manifest is accepted and returned in flat form, `runtime.json` is not rewritten, and a missing distribution map becomes `pythonDistributions: {}` | `const legacy = value.components !== undefined` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:84` | `{"desktopVersion":"1.0.0","platform":"darwin","arch":"arm64","components":{"python":"3.12.14","node":"24.21.0","numpy":"2.3.5","pandas":"3.0.1"}}` → `pythonDistributions: {}` | the version checks read `versions` (`src/index.ts:85`), so a legacy manifest must carry `python`/`node`/`pnpm` under `components` (`src/index.ts:95-97`); a numpy/pandas disagreement throws at `src/index.ts:110`; normalized manifests then take the same later rows as flat ones (`src/index.ts:115-122`) |
| `B09` | mixed legacy and flat rejected | throws `primary runtime: invalid metadata` | `legacy && ['python', 'node', 'pnpm'].some(key => value[key] !== undefined)` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:86` | `{"components":{"python":"3.12.14"},"python":"3.12.14", ...}` | the only branch that reads both layout generations at once |
| `B10` | pnpm without node rejected | throws `primary runtime: invalid metadata` instead of returning a `pnpm` path that cannot run | `(pnpm !== undefined && (!isVersion(pnpm) \|\| node === undefined))` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:97` | `{"python":"3.12.14","pnpm":"11.7.0","pythonPackages":{}}` with no `node` key | README states "A pnpm entry requires Node.js" (`README.md:45`); the tool description tells the model to run pnpm through the returned Node executable |
| `B11` | duplicate distribution names rejected | throws `primary runtime: invalid metadata` | `if (distributions.size !== entries.length)` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:104` | `{"python-docx":"1.2.0","python_docx":"1.2.0"}` — both normalize to `python-docx` at `src/index.ts:103` | names are case-folded and `[-_.]+` collapsed to `-` |
| `B12` | platform path layout | Windows gets `dependencies/python/python.exe` and `Lib/site-packages`; POSIX gets `dependencies/python/bin/python3` and `lib/pythonX.Y/site-packages` | `const windows = manifest.platform === 'win32'` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:185` | manifest `platform: "win32"` → `pythonPackages` ends `/dependencies/python/Lib/site-packages` | the POSIX `bin/python3` is the alias that `copyPrimaryRuntime` keeps as a relative link; joins at `src/index.ts:192-195` |
| `B13` | optional runtimes omitted | the result has no `node`, `pnpm` or `nodePackages` keys at all, and entry validation skips them | `const node = manifest.node === undefined ? {} : {` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:186` | `{"python":"3.12.14","pythonPackages":{}}` → only `python`, `pythonPackages`, `pythonDistributions` | pnpm spread at `src/index.ts:190`, skip at `src/index.ts:205`, output schema marks them non-required (`src/index.ts:303-306`) |
| `B14` | non-absolute config rejected | plugin activation throws `workspace dependencies: source and root must be absolute paths`; the tool is never registered | `!isAbsolute(config.source) \|\| (config.root !== undefined && !isAbsolute(config.root))` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:286` | `config: {source: ./primary-runtime}` in `cordis.yml` | runs before `ctx.tools.register` (`src/index.ts:294`); schema rejects empty strings at `src/index.ts:27-30` |
| `B15` | failed preparation not memoized | the failing call returns a tool error; the next call retries the whole preparation and can succeed | `preparation = undefined` | `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:315` | delete `runtime.json`, call (error), restore the file, call again → success, and the tool is installed | only a *successful* result is cached (`preparation ??=` at `src/index.ts:313`) for the plugin's lifetime |

## Selection paths

```mermaid
flowchart TD
  E0(["cordis.yml: {name: '@deepseek-ai/dsh-tool-workspace-dependencies', config}"]) --> PCFG{"!isAbsolute(config.source) || (config.root !== undefined && !isAbsolute(config.root))<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:286"}
  PCFG -- "yes" --> B14["B14 non-absolute config rejected"]
  PCFG -- "no" --> E1(["load_workspace_dependencies {}"])
  E1 --> PMODE{"config.root === undefined<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:313"}
  PMODE -- "yes, in place" --> PCOMPAT{"manifest.platform !== process.platform || manifest.arch !== process.arch<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:225"}
  PCOMPAT -- "yes" --> B07["B07 incompatible target"]
  PCOMPAT -- "no" --> PFIX{"!(kind === 'file' ? entry.isFile() : entry.isDirectory())<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:207"}
  PFIX -- "yes" --> B06["B06 wrong payload entry kind"]
  PFIX -- "no" --> B01["B01 in-place paths returned"]
  PMODE -- "no, install under root" --> PREC{"!rootExists && previousExists<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:254"}
  PREC -- "yes" --> B04["B04 interrupted swap recovered"]
  PREC -- "no" --> PREUSE{"JSON.stringify(await readPrimaryRuntime(root)) === JSON.stringify(manifest)<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:255"}
  PREUSE -- "yes" --> B03["B03 installed tree reused"]
  PREUSE -- "no" --> PLINK{"(await lstat(path)).isSymbolicLink()<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:215"}
  PLINK -- "yes" --> B05["B05 linked installation path refused"]
  PLINK -- "no" --> PCOMPAT2{"manifest.platform !== process.platform || manifest.arch !== process.arch<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:225"}
  PCOMPAT2 -- "yes" --> B07
  PCOMPAT2 -- "no" --> PINST{"!(kind === 'file' ? entry.isFile() : entry.isDirectory())<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:207"}
  PINST -- "yes" --> B06
  PINST -- "no" --> B02["B02 payload copied under root"]
  E2(["load_workspace_dependencies {} re-invoked after a failure"]) --> PRST{"preparation = undefined<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:315"}
  PRST -- "the catch reset it" --> B15["B15 preparation retried, then memoized"]
  PRST -- "still set" --> PCACHE["cached result returned, no filesystem work"]
```

```mermaid
flowchart TD
  E3(["readPrimaryRuntime(root) / parsePrimaryRuntime(value)"]) --> PMIX{"legacy && ['python', 'node', 'pnpm'].some(key => value[key] !== undefined)<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:86"}
  PMIX -- "yes" --> B09["B09 mixed legacy and flat rejected"]
  PMIX -- "no" --> PNODE{"(pnpm !== undefined && (!isVersion(pnpm) || node === undefined))<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:97"}
  PNODE -- "yes" --> B10["B10 pnpm without node rejected"]
  PNODE -- "no" --> PDUP{"distributions.size !== entries.length<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:104"}
  PDUP -- "yes" --> B11["B11 duplicate distribution names rejected"]
  PDUP -- "no" --> PLEG{"value.components !== undefined<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:84"}
  PLEG -- "yes" --> B08["B08 legacy components normalized"]
  PLEG -- "no" --> PWIN{"const windows = manifest.platform === 'win32'<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:185"}
  PWIN -- "yes" --> B12["B12 Windows .exe / Lib layout"]
  PWIN -- "no" --> POPT{"const node = manifest.node === undefined ? {} : {<br/>vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:186"}
  POPT -- "yes" --> B13["B13 node / pnpm fields omitted"]
  POPT -- "no" --> PFULL["all six fields returned"]
```

## Invariants and traps

- Aliases are the only links that survive installation. `cp` dereferences everything (`dereference: true`, `vendor/dsh-harness/packages/skill/tool-workspace-dependencies/src/index.ts:173`) except the exact alias paths excluded at `src/index.ts:172`, which are then re-linked relative at `src/index.ts:174` — an installed tree must be relocatable.
- An alias target must be the literal sibling filename, not merely a valid interpreter: `if (await readlink(join(root, path)) !== interpreter` (`src/index.ts:154`). Any other link target throws `primary runtime: invalid Python alias`.
- Regular `python`/`python3` command files are tolerated: `if (!entry.isSymbolicLink()) continue` (`src/index.ts:153`) — wheels and carriers that cannot preserve links keep supported files instead of aliases.
- POSIX-only: `if (manifest.platform === 'win32') return aliases` (`src/index.ts:144`) means an installed Windows payload never gains `python3` links; `python.exe` is a regular file.
- Replacement is atomic with rollback: `rm(previous)` → `rename(root, previous)` → `rename(staging, root)`, and a failed final rename restores the old tree (`if (replacing) await rename(previous, root)`, `src/index.ts:270`); the `finally` removes staging (`src/index.ts:275`), so a failed update leaves the release that was already there.
- Entry validation follows links (`stat` at `src/index.ts:206`), while the installation-path guard does not (`lstat` at `src/index.ts:215`). A payload whose interpreter is a link passes validation but `root` itself must be a real directory.
- The install decision is equivalent-normalized: the comparison at `src/index.ts:255` re-parses the installed `runtime.json`, so `desktopVersion`, `payloadDigest` or distribution-map differences force a recopy while formatting/legacy differences do not.
- Disposal waits for in-flight preparation: `ctx.effect(() => async () => { await preparation?.catch(() => undefined) })` (`src/index.ts:290-293`) keeps the tool unregistered only after the filesystem work settles, and swallows preparation failure there.
- Output is `JSON.stringify(value, undefined, 2)` (`src/index.ts:310`); `pythonDistributions` is required in the schema but `node`/`pnpm`/`nodePackages` are not (`src/index.ts:302-307`).
- File modes and executability are never repaired: an in-place payload must already be executable from its carrier — not enforced; the README records it as a known limitation (`README.md:119`).

## Verify

```
pnpm vitest run packages/skill/tool-workspace-dependencies/tests
pnpm run test:snapshot -- -t workspace-dependencies
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/index.ts` is the whole implementation and `tests/` the only other tree.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/skill/tool-workspace-dependencies`
<!-- study:end -->
