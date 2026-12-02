# V04 — verification C · the two architecture checks

| Field | Value |
| --- | --- |
| Task | `V04` — turn `REQ-A-C-1` and `REQ-A-C-2` into checks that refuse a violation |
| Class | verification C |
| Requirements | `REQ-A-C-1`, `REQ-A-C-2` |
| Depends on | T02 (the shell block exists to be judged), T03 (the violations are gone) |
| Owned files | `scripts/check-runtime-environment.mjs` (new), `scripts/check-shell-handover.mjs` |
| Plan | `.plan/02-12-2026/isolated-dependency-environment/` |

## What it does

Adds the fourth repository gate, which decides `REQ-A-C-1`, and extends the existing shell gate with the path rule
that decides `REQ-A-C-2`. Both are read-only, both print what they read, both exit 0 on a clean tree and 1 on a
violation, in the voice of the three gates already in `scripts/`.

## Why it exists

`REQ-A-C-1`: no module outside the runtime bundle assembles a child process's environment from the ambient one.
The baseline today is four sites, all in `packages/uniterra/src/desktop.js:84,86,130,131`; T03 removes them, so the
check accepts zero and stays useful — its job is to refuse the fifth site somebody writes next.
`REQ-A-C-2`: the shell keeps exactly one sync and one handover, and its only environment change is the home's own
path prefix. The existing gate decides the first half; the prefix rule is new.

## How it is done

**`scripts/check-runtime-environment.mjs`** — model it on `scripts/check-shell-handover.mjs` (repository root from
its own URL, a violation list, a pass line), not on the bench gate's analyser. It reads:

- every `.js` under `packages/*/src/` and `packages/*/client/`, with comments and string literals masked the way
  `scripts/check-bench-monopoly.mjs:141` (`maskSource`) does, because a comment mentioning `process.env` is not a
  read;
- every occurrence of `process.env` and `process.execPath` in those files. A hit outside `packages/uniterra-runtime/src/`
  is a violation naming file, line and the expression.
- one positive half, on masked code lines only (comments and string literals blanked first): the runtime bundle
  must contain `ctx.provide('uniterraRuntime'` and `packages/uniterra/src/index.js` must contain
  `ctx.get('uniterraRuntime')` — the check refuses a tree where the seam exists on one side only, so nobody can
  satisfy the first half by deleting the consumer. The consumer lives in `index.js`, not `desktop.js`; see
  `AMENDMENTS.md` A1.
- the layout literal each side repeats, once each: `bin/uniterra` names `runtime/bin` exactly once, and
  `scripts/install-uniterra.mjs` names `runtime/record.json` exactly once (`AMENDMENTS.md` A1).

**`scripts/check-shell-handover.mjs`** — the gate already tokenizes the shell, records assignments
(`scripts/check-shell-handover.mjs:221-231`) and judges the home declaration (`judgeHome` at
`scripts/check-shell-handover.mjs:103`, called from `main` at `:949`). Add one judge beside it:

- exactly one assignment whose value mentions the environment's bin directory (`runtime/bin`);
- its value is that directory derived from the declared home variable, prefixing the shell's own PATH
  (`<home-variable>/runtime/bin:$PATH`);
- the assignment sits after the bundled sync and before the handover (`scripts/check-shell-handover.mjs:796` already
  knows both positions);
- the same conditional that guards it tests the environment's node for executability — the gate must refuse a block
  that would prefix PATH unconditionally on a home with no environment.

Name the refusal class in the output (`environment-prefix`, `environment-prefix-order`, …), as `home-isolation` is
named. Do not loosen any existing rule.

Traps:

- Do not edit any file under `packages/`, `bin/` or `profiles/` — if the check fires, that is T02's or T03's
  defect; report it.
- A new script under `scripts/` is enumerated nowhere in CI (the release workflow runs no checks), but root
  `AGENTS.md` names three gates; T06 updates it. Report the exact command for T06.
- Use `/opt/homebrew/bin/node` for every run, as the repository does.

## Acceptance

- All four checks exit 0 on the finished tree: the new one, `check-shell-handover.mjs`,
  `check-bench-monopoly.mjs`, `check-vendor-audit.mjs`.
- Deliberate red, both rules:
  - copy `packages/uniterra/src/desktop.js` with a `process.env` read added into `packages/uniterra-plugin-manager/src/`
    temporarily → the new check exits 1 naming that file and line; remove the copy.
  - add an unguarded second `PATH="…runtime/bin:$PATH"` line to `bin/uniterra` temporarily → the shell gate exits 1
    naming the rule; restore the file.
- The report quotes the pass output of each gate and the exact red output of each deliberate violation.
