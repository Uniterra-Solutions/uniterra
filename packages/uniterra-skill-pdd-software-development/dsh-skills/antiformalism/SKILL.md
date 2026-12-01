---
name: antiformalism
description: "Use when a repo's checks may have outlived their propositions."
version: 1.0.0
author: Tsz Kin Lai (LaiTszKin), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [software-development, audit, verification, subagents, process]
    related_skills: [review, study, report, plan]
---

# Antiformalism — find the checks that decide nothing

A formalism is a check whose green **and** whose red are both uncorrelated with the truth of the claim it
stands for. Nothing produces them faster than an agent: a checker is a few dozen lines, while the judgement
it replaces is a reading. So a regime written by agents fills with them, and nothing in the regime notices,
because a formalism always passes its own review.

This skill dispatches readers over the whole repository to find them. The instrument is three questions.
It is not a checklist, and the reason is the subject matter: a checklist scores presence, and whatever scores
presence gets optimised for presence — which is the failure being hunted.

## What a formalism is, in three questions

| # | Question | Pass | Fail |
| --- | --- | --- | --- |
| 1 | Can you name the observation that would turn it red, and has it ever been red? | a command, a perturbation, one recorded red | "it is checked in CI", a green that nobody has seen fail |
| 2 | If it is green, which decision changes? | a specific "we may now do X" or "we must not do Y" | the only action after green is to continue |
| 3 | Would it stay green if the claim were false? | the check would go red | it asserts the wording of the claim, or its expected value came from the thing it tests |

And one question about the regime rather than the check: **would the repository keep it if the process that
produced it were deleted tomorrow?** A check that only exists because a template demanded a row is a ritual;
a check the repo would defend in a code review is an instrument.

A finding needs a failing answer to at least one of questions 1–3 **and** a named decision from question 2's
column. A check that fails 1 but whose removal would change nothing is not a finding — it is a preference,
and preferences are dropped without a record.

## When to use

- A regime has been in place long enough to have been edited by several sessions (a skill set, a CI gate
  list, a checklist culture, an acceptance template).
- Someone asks why verification feels like paperwork, or why every gate is green.
- Before adding a gate: the same three questions run on the existing ones often answer whether the new one
  is needed at all.
- After a plan or a review finds a rule that passed every check while being false.

**Not this skill**: settling a disagreement about one rule (that is `pdd-review`, which has a clause and a
falsifier protocol); writing the repair as a process change (`pdd-report`, once a pattern rather than a
leftover is confirmed); mapping the codebase (`pdd-study` is the map, this is the audit of the map's claims).

## Procedure

### 0. Freeze the partition

Enumerate `git ls-files`, drop vendored trees and generated output, and partition what remains into **units**
— a directory that has one purpose and one reader, or a single document that carries a whole regime. Every
in-scope path belongs to exactly one unit; write the partition down before dispatching, because a partition
invented per subagent cannot be checked for coverage afterwards.

Units are all read. Sampling is allowed only *inside* a unit, when a unit holds many files of one shape; the
sample is then named in the return ("read 12 of 40, all `SKILL.md`-shaped"), never counted as coverage.

### 1. Brief, without an expected answer

Use `references/subagent-brief.md` verbatim. It gives the auditor the three questions, its unit, and the
read-only rule. It does not give a list of known bad patterns, and it does not ask for a number of findings —
either one converts the audit into a search for what the dispatcher already suspected.

### 2. Dispatch read-only, one reader per unit

One subagent per unit, `subagent`, so the reads are independent. Dispatch in one layer when the units
own disjoint paths (they do by construction); order only if a unit must be read before another can be
interpreted. The auditor must not be the author of anything in the unit — if the only available reader wrote
it, the audit of that unit is recorded as not performed, which is a fact about the run and not a gap to fill.

### 3. Reproduce every finding before it exists

The main agent opens each cited `path:line` and reads the quote. A finding whose quote does not match the
file is **dropped**, and the drop is recorded with the reason — a fabricated or paraphrased citation is
evidence about the brief, and the same quote discipline is what keeps the register honest.

### 4. Name at triage, not at scan time

Scan with the three questions. Name with `references/anti-patterns.md` afterwards, when writing the register.
An unnamed finding is allowed and normal. A pattern with no finding is not a gap and must not be reported as
one: the taxonomy is a vocabulary for what was found, not a target list to fill.

### 5. Dispose, one class at a time

Four dispositions, each naming the file it touches:

| Disposition | When | What lands |
| --- | --- | --- |
| **delete** | fails 1–3 and no decision changes | one commit removing it, and the removal message says which question it failed |
| **rewrite the criterion** | the intent is real, the criterion is presence-shaped | the criterion restated as an observation that can go red |
| **demote to index** | it carries no evidence but saves a reading (a map, a list) | re-labelled as a cache: rebuildable, deletable, no gate on it |
| **keep, attach a run** | the intent is real and the check can bite, but nobody ever saw it red | the same check, plus one recorded red, in the same commit |

Deleting a load-bearing check is the expensive error, and `falsifier` in the register exists for it: before
any deletion, write what observation would show the check *is* doing work. If that observation is plausible
and unrecorded, the disposition is "keep, attach a run", not delete.

### 6. Record, and commit per class

Fill `assets/AUDIT.md`: the partition, the findings, the drops, and what was not read. Commit per disposition
class rather than per file, so a wrong class is revertable as one unit. A finding that is a **rule** rather
than a leftover — the same mistake in five places, traceable to one sentence — belongs to `pdd-report` as an
anti-pattern; the audit does not duplicate that machinery, it hands it the evidence.

## What is not a finding

- **A preference.** No decision changes when it is green. Drop it.
- **A missing check for a judgement.** Where the claim is "this seam is in the right place", no check is
  correct and its absence is the design (`plan` `REQ-A-J`). Proposing a script here is the first pattern in
  `references/anti-patterns.md`, not a remedy for it.
- **A rule that is merely strict.** Strict and falsifiable is the good case; only uncorrelated-with-truth is
  formalism.
- **A long document.** Length is a cost, not a formalism. The finding is the row that decides nothing.

## Failure shapes of the audit itself

- **The audit becomes a quota.** "Find at least one per unit" is a fabrication prompt. The register's coverage
  check is a set comparison over paths, never a count of findings.
- **The auditor optimises for the dispatcher.** Hence no expected list and no pattern names in the brief: a
  reader given the taxonomy will find the taxonomy.
- **The reproduction step is skipped.** Then the register measures the subagent's confidence, and a confident
  subagent with a plausible quote is exactly what the process is built to distrust.
- **The audit becomes the new formalism.** This file's own checklist is subject to the three questions; an
  item that cannot name a decision should be deleted rather than kept for symmetry.
- **Progress measured in findings.** A run that removes one gate and leaves forty untouched is a good run;
  the register does not rank by volume.

## Verification (of the run)

- [ ] the partition's union equals the in-scope path set — `git ls-files` minus the excluded trees, compared
      as sets, with the excluded trees named;
- [ ] every finding quotes a line that the main agent opened, and every drop records why;
- [ ] every finding names the decision its removal changes, or it is not in the register;
- [ ] every disposition names a file path, and every deletion commit says which question it failed;
- [ ] the register names what was not read and why (unit, reason), rather than leaving it silent;
- [ ] nothing in the report is a count presented as a result.

The coverage item is the one procedural check this skill keeps, and it is kept for a reason the skill's own
taxonomy would otherwise convict it of: without it, "no findings" and "not read" are the same document. It is
satisfied by a set comparison over paths, not by a count, and it says nothing about whether the unit was read
well — only that it was read.

## References

- `references/anti-patterns.md` — the vocabulary: eight patterns, each with its mechanism, why an agent
  produces it, the symptom, and the disposition that usually applies. Used at triage.
- `references/subagent-brief.md` — the auditor's brief, verbatim: unit, read-only rule, three questions, the
  return shape, and the things it must not do.
- `references/finding-schema.md` — the register's fields, each justified by the decision it changes.
- `assets/AUDIT.md` — the run's artefact: partition, findings, drops, dispositions, not-read.
