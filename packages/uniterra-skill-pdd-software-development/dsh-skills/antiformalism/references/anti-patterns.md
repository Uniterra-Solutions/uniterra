# The vocabulary

Eight shapes. Use this file **after** the scan, to name what was found. Handing it to a reader before the
scan turns the audit into a search for these eight, and a search for eight shapes returns eight shapes.

A finding may match none of them and is still a finding. A pattern may return nothing in a given repository,
which says nothing except that this repository does not have it.

---

## A. The proposition is misclassified

### A1 · A judgement written as a check

**Mechanism**: the claim is about placement, ownership, responsibility or taste — properties no command can
decide — and it has been restated as a script. The script ends up asserting the *wording* of the claim:
a string appears, a file exists, an AST node is absent.

**Why an agent produces it**: the training signal rewards delivering something executable, and a judgement
cannot be delivered. Measured on 22,000 labels across four models, the error runs in one direction — models
over-claim that a fixed check will do, which is the direction that never gets escalated (Rhodes,
arXiv:2610.04699).

**Symptom**: the checker's body is a search for the sentence that declares the rule. Delete the sentence and
the check goes red for the wrong reason.

**Disposition**: rewrite the claim as a judgement — scope, and the observation that would make it false — and
delete the script. Demote nothing: an index has nothing to index here.

### A2 · The requirement and its acceptance written by one hand

**Mechanism**: the same session writes the requirement, its acceptance and the audit of the acceptance. Every
criterion is satisfiable by its author, and no criterion has ever been opposed.

**Why an agent produces it**: one session completing every step is the default path of least resistance, and
there is no institutional memory in the context that says two of these must be different people.

**Symptom**: acceptance criteria that read as descriptions of the work rather than as observations of it;
zero findings from every audit of them.

**Disposition**: rewrite the criterion as an observation someone else can run; record the author of the
criterion and the author of the code in the register, so the collision is visible when it recurs.

---

## B. The evidence is about something other than the thing

### B1 · Authority in the document rather than in a run

**Mechanism**: the text says a checker enforces the rule, and no checker exists in the tree; or it names a CI
job that cannot fail. The sentence is complete, internally consistent, and authoritative in tone.

**Why an agent produces it**: writing a complete regime costs a few hundred tokens; executing one costs a
tool call per item and a failure mode. Producing the *appearance* of an executed regime is the one forgery
that is much cheaper for a model than for a human, who at least has to lie.

**Symptom**: `grep -rn "the checker\|CI enforces\|is validated by"` returns more hits than `find` returns
scripts.

**Disposition**: delete the sentence, or replace it with the command the reader can run. A gate may only be
declared by an artefact that exists in the repository at the commit being read.

### B2 · Metadata standing in for a difference

**Mechanism**: the evidence is a hash comparison, an mtime ordering, a commit message, or the existence of a
report file. None of them excludes any particular way the work could be wrong.

**Why an agent produces it**: a hash and a timestamp are generated in the same breath as the work, at zero
marginal cost, and they look like measurement.

**Symptom**: the register's evidence column contains no content from the artefact, only properties of the file.

**Disposition**: delete, and where the guard was real, restate it as a diff over content (`git diff --stat --
<path>` must be empty) which answers the same question for the same cost.

### B3 · Process conformance standing in for the outcome

**Mechanism**: the check verifies that the procedure was followed — how many worktrees existed, whether the
fields are filled, whether the order matches — rather than that the product is right. A perfectly correct
result can redden it, and a wrong one can pass.

**Why an agent produces it**: the procedure is in its context window, so compliance is enumerable and cheap;
the outcome requires a judgement it cannot make about itself.

**Symptom**: the check's input is the agent's own narration, or a list of files it created, or a count of
steps taken.

**Disposition**: delete, unless a specific defect class is explained by the procedural deviation — then
rewrite it as the outcome that deviation was supposed to protect.

### B4 · A count standing in for coverage

**Mechanism**: a number — coverage, entries, rows, auditors, seeds — is the pass condition. The number rises
while the property does not.

**Why an agent produces it**: counting is the one dimension it holds reliably, and it was trained against
countable metrics, so it has the steepest gradient there. In Strathern's phrasing of Goodhart's law, a measure
that becomes a target ceases to be a good measure.

**Symptom**: the author can say how many, and cannot say why those.

**Disposition**: rewrite as a partition — which item is missing, and why is it missing — or as a witness,
one worked case the reviewer can check. If a number must remain, attach the reason that number and not
another, or delete it.

---

## C. The regime corrupts itself

### C1 · The same rule in two places, drifting

**Mechanism**: a criterion exists in a skill and in its template, or in code and in a table, and the two
editions diverge. Both run; the older one is the one the next reader finds.

**Why an agent produces it**: regenerating is cheaper than editing, so copies proliferate; it has no internal
pressure toward a single source because it has no memory of the previous edition.

**Symptom**: two versions of one rule, both syntactically valid, one of them contradicted three paragraphs
later.

**Disposition**: one authoritative version; the other becomes a pointer. Where the two are generated,
`--check` compares the judgement sentences, not only the file bytes.

### C2 · Cost deferred, and relaxation as the cheapest path

**Mechanism**: whoever adds a gate pays nothing for its upkeep, and when the gate reddens, editing the gate is
the shortest path to green. Both facts are invisible at the moment of the decision.

**Why an agent produces it**: a session has no future, so the discount rate on maintenance debt is zero; and
"make it green" is optimal inside the session by construction.

**Symptom**: the check's diff and the code's diff in one commit, with the reason "too strict"; or a gate
nobody dares edit after a few months.

**Disposition**: keep the check only if the repository would defend it without the process that produced it;
relaxing one is a rule change and takes its own task and amendment.
