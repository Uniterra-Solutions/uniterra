# The register

One row per candidate that survived reproduction. The fields are ordered by the order the decisions are made,
and each exists because omitting it changes a specific decision. A field that cannot be filled means the row
is not yet a finding.

| Field | Content | What changes if it is omitted |
| --- | --- | --- |
| `unit` | the partition cell the row came from | coverage cannot be reconciled with the partition |
| `site` | `path:line`, project-root-relative | the finding cannot be reproduced, so it is a rumour |
| `quote` | the text at that line, verbatim, in the form the main agent read it | the register measures the auditor's confidence instead of the file |
| `claim` | the proposition the check stands for, in one sentence | you cannot tell whether the check is about the thing or about its wording |
| `red` | the observation that would turn it red, or `never` | a check nobody has seen fail is kept by default |
| `decision` | the decision that changes when it is green, or `none` | this is the disposing fact; without it, deletion and preference are indistinguishable |
| `truth_independent` | yes / no — would it stay green if the claim were false | the tautologies survive, because they are green for the right reason by accident |
| `survives` | yes / no — would the repo keep it with the process deleted | rituals survive as tradition |
| `mechanism` | optional, from `anti-patterns.md` | nothing structural; it only helps the next reader recognise the shape. Left `unnamed` when none fits |
| `falsifier` | what observation would show the check *is* load-bearing | a good check is deleted for failing question 1 when the truth is that nobody recorded its red |
| `disposition` | delete / rewrite / demote / keep+run, and the target path | the audit ends as a reading exercise with no change to the tree |
| `reproduced` | what the main agent saw at that line, including "did not match" | a fabricated citation passes as a finding |

## Rules for the register

- **No totals.** A register with eleven findings and a register with one are not comparable, and presenting
  either as progress is the failure the audit hunts. The only aggregate is coverage: the set of units read.
- **No severity ranking.** Severity would need a scale, the scale would need a calibration, and the
  calibration would be the next formalism. Disposition is the ranking: deleted beats rewritten beats kept.
- **Every drop is recorded.** A row removed at reproduction keeps its `site` and the reason it was dropped.
  Three drops with the same reason are a defect in the brief, not in the repository.
- **`decision: none` is a kill.** A candidate with no decision attached is a preference; it does not reach
  the disposition column at all.

## Shape

```
| site | quote | claim | red | decision | truth_indep | survives | mechanism | falsifier | disposition | reproduced |
```

The register lives in `assets/AUDIT.md`, one section per unit, so a reader can see an empty unit and ask
whether it was read or skipped — a question the register can answer, and a count of findings cannot.
