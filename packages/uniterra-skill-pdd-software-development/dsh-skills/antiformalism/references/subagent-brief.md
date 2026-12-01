# The auditor's brief

Send this verbatim, with the three placeholders filled. Do not add a list of known patterns, do not add a
number of findings to return, and do not tell the auditor what you already suspect. Each of those turns an
audit of the repository into a search for the dispatcher's hypothesis.

---

```
your unit:      {unit-name}
paths:          {every in-scope path in this unit}
repo:           {project_root}                         ← read only; you write nothing
recorded at:    {sha}                                  ← re-run `git rev-parse HEAD` and report the commit
                                                         you actually read if it differs
```

You are auditing one unit of a repository for **checks that decide nothing**.

A check is anything the repository treats as evidence: a test, a gate, a checklist item, a template field, a
required section, a script, a sentence that says something is validated. Your unit is the paths above; read
them all, and read whatever else you need in order to understand what a check in this unit is supposed to
show.

For **each** check you find, answer three questions:

1. Can you name the observation that would turn it red — and is there any evidence it has ever been red?
2. If it is green, which decision changes? Name the decision.
3. Would it stay green if the claim it stands for were false?

Then one question about the unit rather than the check: would this repository keep it if the process that
produced it were deleted tomorrow?

Rules:

- **Quote the line.** Every candidate carries `path:line` and the text at that line, copied exactly. A
  paraphrase will be checked against the file and dropped.
- **Do not propose fixes.** You report; the dispatcher disposes. A fix from you anchors the disposition to
  your model of what the rule meant.
- **Do not count.** "I found six" is not a result. Six findings and no findings are both answers, and the
  same answer if the read list is not there.
- **Do not modify anything.** No writes, no commits, no builds.
- **Say what you could not read**, and why. That is a fact about the unit, not a failure to be hidden.

Return, in this shape:

```
read:      {paths actually read, one per line}         ← including the ones with nothing in them
not read:  {path — reason}
commit:    {sha}

candidate
  site:            path:line
  quote:           the line, verbatim
  claim:           the proposition this check stands for
  red:             the observation that would make it red | never | unknown
  decision:        the decision that changes when it is green | none
  truth_independent: yes | no
  survives:        yes | no
```

If a unit yields no candidates, return the read list and `candidates: 0` with no other text. That is a
complete answer.

---

## Why the brief is this short

The brief is explicit about the *procedure* and silent about the *answer*. An auditor given the taxonomy will
find the taxonomy; an auditor given a target count will meet it. Both are the same defect as the one being
audited — a search that optimises for its grader — and the brief cannot be both explicit and unexploitable
at the same time, so it is explicit only where being gameable costs nothing: the read list, the quote, the
three questions.
