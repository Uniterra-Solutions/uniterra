# AUDIT — antiformalism run

> Copy this file to the run's own directory (outside the audited tree, or under a path the repo already
> ignores). One file per run. Sections are filled in the order they are listed, and a section left empty is
> left empty rather than padded.

| Field | Value |
| --- | --- |
| repo | `<project_root>` |
| commit audited | `<sha>` |
| in-scope paths | `<git ls-files minus excluded trees>` |
| excluded, with reason | `<vendor/, dist/, generated/>` |
| dispatches | `<unit> → <reader>`, one per row of §1 |
| author collisions | `<unit> — the reader wrote parts of it: audit not performed>` |

## 1. Partition

Every in-scope path appears in exactly one cell. The union of the column equals the in-scope set — check by
set comparison against `git ls-files`, not by eye.

| unit | paths | sampled? | reader |
| --- | --- | --- | --- |
| `<unit>` | `<path>, <path>` | no | `<subagent>` |

## 2. Findings

One block per unit. An empty unit keeps its heading and says so, because "read, nothing" and "not read" are
different facts and only one of them is a gap.

### `<unit>`

| site | quote | claim | red | decision | truth_indep | survives | mechanism | falsifier | disposition |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

## 3. Drops

Recorded at reproduction, before the register. Same reason three times is a defect in the brief; write it
down so the next run's brief can change.

| site | what the file actually says | why dropped |
| --- | --- | --- |

## 4. Dispositions and commits

One commit per class, so a wrong class reverts as a unit. The message names the question the item failed.

| class | items | commit | revert note |
| --- | --- | --- | --- |
| delete | `site` | `<sha>` | `git revert <sha>` removes only this class |
| rewrite | `site` | `<sha>` | |
| demote | `site` | `<sha>` | |
| keep + run | `site` | `<sha>` | the recorded red is at `<path>` |

## 5. Handoff

- **Rules, not leftovers** — findings whose cause is one sentence repeated in several places. These go to
  `pdd-report` as an anti-pattern, with the sites as evidence; the audit does not write the report.
- **Load-bearing checks confirmed** — items where the falsifier was plausible and the red was recorded. Naming
  them is the point of the exercise: the run's value is not only what it deleted.

## 6. Not performed

| unit | reason |
| --- | --- |

## Closing

Three things, and only three: what the regime was pretending to decide, what now decides it, and what would
have to be true for the run to have been unnecessary. Nothing else belongs here — a fourth paragraph would be
the report restating the register.
