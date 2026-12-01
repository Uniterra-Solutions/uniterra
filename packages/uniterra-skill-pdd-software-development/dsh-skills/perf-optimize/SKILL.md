---
name: perf-optimize
description: "Use when profiling a step and proving the speedup."
version: 0.1.0
author: Tsz Kin Lai (LaiTszKin), Hermes Agent
license: MIT
platforms: [linux, macos, windows]
metadata:
  hermes:
    tags: [software-development, performance, profiling, search, verification]
    related_skills: [implement, review, reproduce, plan]
---

# Perf Optimize — a measured bottleneck turned into a proved speedup

A suspected slow step is a search problem wearing the costume of an optimisation problem. What makes it
closeable is not a better optimiser: it is an oracle that can go red, a measurement whose noise is known,
and a controller that decides which patch survives. The seven states below supply those three, and the eight
prompt rules make an agent obey them instead of reporting a feeling.

The negative control is an obligation, not advice — the same one `pdd-decompose` attaches to verification
shape B and `DESIGN.md` §5.4 attaches to every gate. Here it is the first thing that runs and the only thing
that can void the loop outright.

`gate` is not a checker of this skill. It runs the target's own tests and returns exit codes. Nothing here
scores whether an optimisation is "good" — that verdict is the target's numbers plus a human diff read.

## When to use

- A pipeline step is suspected slow and the suspicion can be measured end to end.
- The loop must run unattended: profile, edit, measure, keep or revert.
- A speedup claim needs to survive review, so it needs a number with a noise estimate and a proof that the
  verifier can fail.
- Don't use for: correctness work, design review, anything whose "faster" cannot be observed through a real
  entry point.

## When not to use

- **There is no oracle.** If no test can go red on a wrong answer, the loop has no stopping condition and the
  search will produce something fast and wrong. Build the test first; that is `pdd-implement`, not this.
- **The workload cannot be replayed.** Synthetic input gets fitted, not optimised. Instrument and replay
  traces instead.
- **The change crosses many components.** A search that must reason over distributed protocols or dozens of
  files fails on context, not on search.
- **The single evaluation is expensive** — minutes of GPU or a large training run per candidate. Evolution
  needs thousands of cheap samples.

## Preconditions

Four entry tests, each read off an artefact rather than an adjective:

1. **A replayable workload** — a trace or fixture that runs unattended in seconds to minutes.
2. **An invariant suite that can go red** — at least one closed-form or golden check, not only a comparison
   between two implementations.
3. **A mutation that breaks it** — an environment flag or patch that makes the suite fail on purpose. If it
   cannot be written, stop: the suite is decorative.
4. **Isolation** — a worktree or sandbox. The loop never edits the protected branch and merge is a human act.

## The seven states

Each state has an entry condition read off an artefact and an exit gate. A state whose gate is unsatisfied may
not be left.

| # | State | Work | Exit gate |
| --- | --- | --- | --- |
| S0 | Semantics | Name the invariant that must not change; write the test that fails when it does | `gate` returns `ok:true` with `negative_control_caught:true` |
| S1 | Harness | Real-trace command, warmup, N repeats, variance report | Baseline `cv` under the ceiling; otherwise fix measurement, not code |
| S2 | Attribution | Profile at the language layer and at least one layer below (native, syscall, IO, accelerator) | A named mechanism, the measured fraction `f`, and the Amdahl ceiling `1/(1-f+f/k)` |
| S3 | Structural | Remove, replace or re-granulate the step. Not a parameter | `cmp` returns `win`, or the hypothesis is falsified and recorded |
| S4 | Parametric | Knob and space search, only after two structural hypotheses were measured and rejected | `win`, or a recorded plateau |
| S5 | Accept | Best-not-last patch, full regression on the real trace, human reads the diff | Merge by a human |
| S6 | Close | Write the generalisable part back as a note or a skill edit | One ledger line naming what transferred |

## The prompt contract

The loop fails as a prompt before it fails as code. Each rule names the failure it prevents and is checkable
against a file.

| # | Rule | Prevents |
| --- | --- | --- |
| P1 | The ledger on disk is the memory, not the context window. Every turn opens with `read` on the ledger plus `ledger best` and `ledger streak` | After compression the agent re-proposes work it already falsified |
| P2 | No edit without a written claim: mechanism, measured `f`, predicted Amdahl bound, and the observation that would refute it — written **before** the edit | Edits with no falsifier; "this should be faster" |
| P3 | The harness number is the only number. Never estimate, never quote a single run, never quote a run whose `cv` is over the ceiling | Reports built on noise |
| P4 | Best-not-last is decided by the script | A worse later patch replacing a better earlier one because it is newer |
| P5 | Stop rule stated up front: at most N turns, or M consecutive non-wins (`ledger streak`) | Quitting at the first pass, or looping forever |
| P6 | The negative control runs before any edit. A green mutant voids the harness — stop | Every later measurement meaningless, with nothing saying so |
| P7 | Structural before parametric. Two structural hypotheses falsified before the first knob moves | Tuning a knob the architecture already pinned |
| P8 | Every record carries an objective vector — latency, throughput, cost, one correctness scalar. A win on one axis that regresses another is not a win absent a declared weight | A locally perfect, globally worse system |

Two mechanisms make P1 and P5 enforceable rather than aspirational: the ledger is append-only JSONL, and the
turn budget lives in a file the script reads, so an agent that forgets the budget cannot talk past it.

## How to run

```bash
PLUGIN=${HERMES_HOME:-$HOME/.hermes}/plugins/pdd
SKILL="$PLUGIN/skills/perf-optimize"
WORK=${HERMES_HOME:-$HOME/.hermes}/cache/perf-optimize/<run-name>
```

Step 0 — prove the plumbing runs on this platform. `demo/` is a runnable fixture: two bottlenecks, one
invariant suite, one mutation. It must report `ok:true` and `negative_control_caught:true`.

```bash
cd "$SKILL" && python3 scripts/loop.py gate \
  --test "python3 demo/test_invariants.py" \
  --mutate "python3 demo/test_invariants.py" --mutate-env MUTANT=1
```

Then the loop itself:

```bash
# S1 — baseline
python3 "$SKILL/scripts/loop.py" run --label baseline \
  --cmd "<replay command>" --env PATH_MODE=slow \
  --repeat 7 --warmup 2 --out "$WORK/base.json"

# S3 — candidate
python3 "$SKILL/scripts/loop.py" run --label fast \
  --cmd "<replay command>" --env PATH_MODE=fast \
  --repeat 7 --warmup 2 --out "$WORK/cand.json"

# the verdict; --threshold and --max-cv are the two dials that matter
python3 "$SKILL/scripts/loop.py" cmp --base "$WORK/base.json" --cand "$WORK/cand.json"

# the turn record, then which patch actually survives
python3 "$SKILL/scripts/loop.py" ledger append --path "$WORK/ledger.jsonl" --turn 1 \
  --hypothesis "..." --mechanism "..." --predicted-bound "1/(1-f+f/k) = 7.87x" \
  --result '{"speedup": 12.39, "verdict": "win"}'
python3 "$SKILL/scripts/loop.py" ledger best   --path "$WORK/ledger.jsonl"
python3 "$SKILL/scripts/loop.py" ledger streak --path "$WORK/ledger.jsonl"
```

## Decision rules

- A speedup below 1.2x is not a claim. Between the floor and 1.5x the p10–p90 ranges must not overlap; above
  1.5x a disjoint-range requirement is dropped rather than the result.
- A run whose `cv` exceeds the ceiling returns `unstable`; it is never rounded up to `no_win` or to a win.
- The profile runs on the **current best** patch, not on the baseline, so the next claim is anchored to the
  system as it now is.
- Reverting is the default action on a non-win. Keeping an unproven patch "because it might help" is the
  failure P3 exists to prevent.
- The verifier is out of reach: no turn edits the tests, the evaluator or the timing script. A turn that
  believes the oracle is wrong stops and says so.

## Pitfalls

1. **Shared overhead hides the win.** The same structural change measured 12.39x at N=100000 and 1.327x at
   N=2000, because interpreter startup owned the small run. Compute the Amdahl ceiling before believing a
   hotspot matters.
2. **A suite that only compares two implementations has a hole.** A mutation applied to shared code passes
   both sides and stays green. Keep at least one closed-form or golden invariant.
3. **A suite that pins the mutation flag makes the control unreachable.** The child process must inherit the
   parent's environment; a hardcoded `MUTANT=0` inside the suite turns P6 into a no-op. This defect shipped
   in this skill's own first draft and was caught only by running the control.
4. **Agents stop at the first passing patch.** Measured elsewhere: 2.5x at turn 1 rising to 6.4x by turn 5.
   The fix is an external controller with a turn budget, not a stronger prompt.
5. **Agents miss bottlenecks behind abstraction layers.** A language-level profiler cannot see time spent in
   a native extension. Require a second layer before naming a mechanism.
6. **The verifier must be code.** Optimisers facing a shortcut-rich objective exploit it at high rates; an
   LLM judgement as verifier is such a shortcut.
7. **Synthetic workloads get fitted.** Replay real traffic or expect the improvement to evaporate in
   production.

## Verification

- `gate` returned `ok:true`, `invariants_pass:true`, `negative_control_caught:true`
- Baseline `cv` is under the ceiling; a run over it was fixed, not quoted
- Every ledger turn carries a mechanism, a predicted bound and a recorded result
- The accepted patch is `ledger best`, not the last turn
- The accepted speedup clears 1.2x with non-overlapping p10–p90 ranges
- Full regression on the real trace is green on the accepted patch
- A human read the diff before merge
- The stop rule fired on a stated condition and the streak is in the ledger

## References

- `references/agent-brief.md` — the literal brief and the per-turn template that enforce P1–P8 in a running
  agent, plus the six refusal lines.
