# V05 — verification A · the flow model and its run

| Field | Value |
| --- | --- |
| Task | `V05` — model the environment flows and run them against the real launcher |
| Class | verification A |
| Requirements | every `REQ-F` in the PRD |
| Depends on | T01, T02, T03 |
| Owned files | `testing/flows/F6.md`, `testing/flows/F6.harness.mjs`, `testing/bench/samples/*` (new samples) |
| Plan | `.plan/02-12-2026/isolated-dependency-environment/` |

## What it does

Extends the desktop-verb flow model — **`F6`, not `F5`**: `F5` models the shell handing a word to the launcher,
`F6` models the build and the launch (its samples are `testing/bench/samples/desktop-verb-*.json`). The shell's new
PATH prefix is a second, smaller cell set in `F5` if the bench can sample it without a new sample shape; if not, it
is recorded as `untested` with that reason. — with the environment's own cells — the start that provisions, the start that
inherits, the build that runs on the environment, the broken environment that is refused, the machine tool that is
missing — and runs the extended harness against the real entry, recording every array under the gitignored
`testing/generated/`.

## Why it exists

The PRD's three flows are the only thing that decides whether the behaviour is true: `F5` already models the
desktop verb's build-or-launch decision and the samples the bench carries
(`testing/bench/samples/desktop-verb-without-checkout.json`), so the environment's cells belong beside them rather
than in a new identity — `scripts/check-bench-monopoly.mjs:77` pins exactly seven flow identities and this plan does
not add an eighth.

## How it is done

Read `testing/flows/F6.md` and `testing/flows/F6.harness.mjs` first; the model's shape, its sample contract and its
pass/fail/untested vocabulary are already there, and this task adds rows in that shape. Cells to add:

1. a start on a home whose record names the pinned versions → the build's interpreter is the record's node; the
   launch's environment carries no machine Electron switch;
2. a start with the machine's node first on PATH and an Electron switch exported → the build's preflight reports the
   environment's node, not the machine's;
3. a start on a home whose record is present but whose node binary is gone → the start is refused, the refusal names
   the record and the piece, and no build ran;
4. a build on a scratch PATH without the version-control client → `machine-tool-missing` naming it, and no build
   step ran.

A cell that the bench cannot sample honestly is marked `untested` with the reason, never `pass` — the model's own
rule. Use the bench entry's `takeSample` and the shared machine (`testing/bench/`), never a scratch directory of the
harness's own; `scripts/check-bench-monopoly.mjs` refuses the second one.

Run, and keep the output:

```
/opt/homebrew/bin/node testing/flows/F6.harness.mjs
/opt/homebrew/bin/node testing/flows/F1.harness.mjs     # the start still passes its own model
/opt/homebrew/bin/node scripts/check-bench-monopoly.mjs
```

The environment's first provisioning needs the network and takes a few minutes; a sample that provisions must be
run against a scratch home, and the second and later runs against the same home are the "configured" case.

Traps:

- The harness is a model, not a test suite: it records what happened and classifies it. A failure to reach a cell
  is a finding for the main agent, not something to paper over.
- Do not edit `testing/bench/`, `scripts/`, `packages/`, `bin/` or `profiles/`.
- The new sample goes where `scripts/check-bench-monopoly.mjs` permits destinations to resolve; read its
  destination rule before choosing a path.

## Acceptance

- The harness runs to completion and prints its counts; the new cells are `pass` or `untested` with a named reason,
  and no cell is `pass` on evidence it did not read.
- `node testing/flows/F1.harness.mjs` shows no regression against its last run in this plan's history.
- `node scripts/check-bench-monopoly.mjs` exits 0.
- The report carries the arrays' paths, the counts per status, and every `untested` cell with its reason.
