# T06 — study · the new member, the changed files, the changelog

| Field | Value |
| --- | --- |
| Task | `T06` — bring the product's study and the changelog up to the tree |
| Class | study / documentation |
| Requirements | — (the repository's own rule: a member's file is written before the member is edited, and kept true after) |
| Depends on | T01, T02, T03, V04, V05 |
| Owned files | `packages/uniterra-runtime/AGENTS.md` (new), `packages/uniterra/AGENTS.md`, `AGENTS.md`, `bin/AGENTS.md`, `scripts/AGENTS.md`, `CHANGELOG.md` |
| Plan | `.plan/02-12-2026/isolated-dependency-environment/` |

## What it does

Writes the new member's study file, updates the three study files whose members changed, and records the change in
the changelog. No production file is touched.

## Why it exists

Root `AGENTS.md` is the workspace's instruction to every agent: it names the bundles, the product study's table and
the architecture gates. A fourth bundle with no row, a shell that gained a way to choose the kernel's node with no
branch row, and a fourth gate named as three are all instructions that would mislead the next agent. The repository
treats the study as part of the change, not as an optional extra.

## How it is done

- **`packages/uniterra-runtime/AGENTS.md`** — the same sections as its siblings
  (`packages/uniterra-startup-check/AGENTS.md` is the closest model): scope, entry points, a branch table with every
  row citing `file:line` and quoting its predicate verbatim, a mermaid selection graph whose nodes are the row ids,
  invariants and traps, a verify block, and provenance naming this plan and the commit. Branches to row, at least:
  the record absent / matching / for another version / broken; the lock free / held / stale; the archive verified /
  refused; the package manager present / refused; the start provisioned / inherited / refused; the scrub's
  lists. Every quoted predicate must be the source's own text.
- **`AGENTS.md`** — the layout table's `packages/*` row and the product table gain the new member (eight files, and
  the branch count becomes whatever the new file's table holds); "the three architecture gates" becomes four, with
  the new command; the plugins sentence counts four bundles.
- **`bin/AGENTS.md`** — one row for the environment prefix (its predicate is the executability test, its site the
  new line) and one invariant: the shell puts the home's own node first and learns nothing else about the
  environment. Re-map every `bin/uniterra:` citation the added lines moved, by the diff's hunks.
- **`packages/uniterra/AGENTS.md`** — every `packages/uniterra/src/desktop.js:` and `index.js:` citation re-mapped
  by the diff's hunks (189→228 and 60→63 lines), the deleted `buildEnvironment` / `launchCommand` rows replaced by
  the service rows, and the new refusals (`environment-not-configured`, `machine-tool-missing`) rowed.
- **`scripts/AGENTS.md`** — one row for the install step's environment judgement (with its refusal class), one entry
  point for the new gate, and a re-map of every `scripts/install-uniterra.mjs:` and
  `scripts/check-shell-handover.mjs:` citation the change moved, by the diff's hunks.
- **`CHANGELOG.md`** — a new `## [Unreleased]` section above `0.19.1`, `### Added` for the environment bundle and
  `### Fixed` for the build no longer running on the machine's node and the launch no longer inheriting the
  machine's Electron switch. The release that names a version is a later, separate act; the manifest's pins are not
  bumped here.

Traps:

- The re-map is done from `git diff -U0` hunks, never by eye and never by a similarity heuristic: the previous
  change to these files corrupted two study files that way. Report the per-file count of remapped citations.
- Every row's `site` and every quoted trigger must resolve and match after the edit; run the checks the study files
  themselves name.
- `docs/history/` is a closed archive — it is not touched.
- Do not edit `manifests/`, `profiles/`, `packages/*/src/`, `bin/uniterra`, `scripts/*.mjs`, `testing/`.

## Acceptance

- Every `path:line` in the four touched study files opens, and every quoted trigger appears on the line its cell
  cites; the report states the counts it checked.
- Root `AGENTS.md`'s product table's file count, per-file branch counts and gate count equal the tree.
- The mermaid block in the new study file renders (`npx`-free: use the repository's own tooling if it has one, else
  state that it was not rendered).
- `node scripts/check-shell-handover.mjs`, `node scripts/check-runtime-environment.mjs`,
  `node scripts/check-bench-monopoly.mjs` still exit 0, and `node scripts/check-vendor-audit.mjs` is unaffected
  (it audits `vendor/dsh-harness` only).
