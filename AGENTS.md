# Uniterra workspace

## What this repository is

The pnpm workspace root for the Uniterra product. It currently holds no product
packages: it vendors the DeepSeek Harness (dsh) source tree and carries a
branch-level study of every workspace member in that tree, so an agent asked to
change dsh behaviour reads the map before it reads the code.

## Layout

| Path | What it is |
| --- | --- |
| `packages/*` | Workspace members of this repository (none yet). |
| `vendor/dsh-harness/` | The complete upstream dsh monorepo at `dsh-v0.2.2-rc.5`; not a workspace member, and never edited except as recorded in `VENDOR.md`. |
| `scripts/build-vendored-dsh.mjs` | The one entry point into the vendored tree's install and build. |
| `docs/study-index.md` | The per-member index of the study: one row per member with its scope, entry-point count and branch count. |
| `CHANGELOG.md` | Release history. |

## Toolchain

Node `24.21.0` (`.nvmrc`), engines `>=24.9.0`; pnpm `11.28.5` via
`packageManager`. The vendored tree refuses to build on anything older than
Node 24.9.

## Vendored DeepSeek Harness

The pin, the exact upstream commit and archive hash, the recorded divergences,
the audit command, and the update procedure live in
`vendor/dsh-harness/VENDOR.md`. The study files are recorded there as a
divergence class, and the audit excludes exactly them.

## How to use the member files

Every member under `vendor/dsh-harness/packages/*/*/` and
`vendor/dsh-harness/apps/*/` carries its own `AGENTS.md` inside a
`<!-- study:begin -->` block: entry points, a cited branch table, the mermaid
selection paths that reach each branch, invariants, and the nested roots that
were studied separately.

- Read the member's file before editing that member. Its branch table names the
  predicate that selects the behaviour and the line that carries it.
- A trigger cell quotes the source verbatim. Re-check a citation by opening the
  `file:line` it names from this directory; every path in every study file is
  relative to this repository root.
- The `generated:` line records the commit the study read. A re-pin invalidates
  the study; refresh it as a delta rather than trusting stale rows.
- A branch that delegates to another member keeps the row at the boundary and
  names the owner in `notes`.

## Study coverage

391 study files, 6,261 branch rows. The group totals below point at
`docs/study-index.md`, which names every member file with its scope; the full
table is kept out of this file because 391 linked rows exceed the workspace
instruction budget, and a truncated index is worse than a linked one.

| group | members studied | branches |
| --- | ---: | ---: |
| `apps` | 8 | 248 |
| `packages/acp` | 1 | 54 |
| `packages/api` | 13 | 450 |
| `packages/attachment` | 2 | 67 |
| `packages/boot` | 8 | 318 |
| `packages/browser-use` | 1 | 6 |
| `packages/bundle` | 6 | 134 |
| `packages/client` | 73 | 1188 |
| `packages/compaction` | 5 | 70 |
| `packages/computer-use` | 1 | 6 |
| `packages/context` | 7 | 97 |
| `packages/core` | 10 | 160 |
| `packages/credentials` | 4 | 57 |
| `packages/deliverables` | 3 | 32 |
| `packages/document` | 2 | 30 |
| `packages/experimental` | 63 | 806 |
| `packages/extensions` | 4 | 60 |
| `packages/feedback` | 2 | 26 |
| `packages/fs` | 8 | 114 |
| `packages/goal` | 4 | 60 |
| `packages/guard` | 2 | 21 |
| `packages/host` | 9 | 124 |
| `packages/identity` | 1 | 10 |
| `packages/interaction` | 5 | 74 |
| `packages/jobs` | 3 | 39 |
| `packages/llm` | 9 | 127 |
| `packages/lsp` | 3 | 45 |
| `packages/mcp` | 3 | 45 |
| `packages/plan` | 1 | 15 |
| `packages/preset` | 3 | 33 |
| `packages/ptc-runtime` | 2 | 30 |
| `packages/sandbox` | 4 | 60 |
| `packages/schedule` | 2 | 30 |
| `packages/sdk` | 3 | 44 |
| `packages/session` | 22 | 303 |
| `packages/session-query` | 3 | 45 |
| `packages/settings` | 1 | 41 |
| `packages/shell` | 10 | 137 |
| `packages/skill` | 5 | 73 |
| `packages/spill` | 3 | 35 |
| `packages/ssh` | 5 | 53 |
| `packages/storage` | 4 | 53 |
| `packages/subagent` | 9 | 120 |
| `packages/subprocess` | 3 | 42 |
| `packages/team` | 2 | 30 |
| `packages/telemetry` | 1 | 15 |
| `packages/terminal` | 2 | 30 |
| `packages/test-support` | 9 | 128 |
| `packages/todo` | 1 | 14 |
| `packages/typert` | 4 | 55 |
| `packages/util` | 23 | 278 |
| `packages/web` | 5 | 75 |
| `packages/workflow` | 3 | 39 |
| `packages/workspace` | 1 | 15 |

## Known gaps

Large members were studied under a row cap: `apps/desktop` (~74k lines),
`apps/web` (~95k), `packages/api/session-controller` (~32k),
`packages/experimental/liveshare` (~58k), `packages/extensions/tool-cordis`
(~12k) and the other members above ~15k lines. Each of their files ends with an
explicit unknown list naming what was not inventoried. Those lists are gaps, not
claims: a second pass per entry point is the next study round.

## Study provenance

- Round 1: 379 subagents, one per workspace member (374 packages + 5 apps), each writing that member's file.
- Round 2: 12 subagents, one per nested package root the round-1 files reported.
- Reconciliation: 9 parent files corrected against round-2 evidence (28 claims), 5 child files corrected against the parent's code reading (6 claims).
- Acceptance: every file passed the mechanical checker (required sections, 7-cell rows, every site resolves under this directory, a verbatim quoted predicate per trigger, provenance naming its unit, every branch id reachable in a mermaid edge), and every mermaid block was rendered with mermaid-cli.
- Recorded commit: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` (2026-12-01), the vendored dsh pin `dsh-v0.2.2-rc.5`.
