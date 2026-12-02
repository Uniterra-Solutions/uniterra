# AMENDMENTS — isolated-dependency-environment

Dated rulings by the main agent, after the tasks were cut. An amendment keeps the task id.

## A1 · 2026-12-02 · V04's positive half, and the layout literal both sides repeat

**Evidence.** T03 moved the service consumer out of `packages/uniterra/src/desktop.js` into
`packages/uniterra/src/index.js` (`ctx.get('uniterraRuntime')`), and the word also appears in two JSDoc comments;
a check that greps the file for the word would pass on prose. T02's `judgeEnvironment` names the record file and
the node binary by literal, because the install step is spawned by the shell before any bundle is loaded and the
contract gives it only the layout; the runtime bundle names the same layout in `src/pin.js`, and the shell names the
path entry. Three places, one layout — the contract allows the shell's copy and now the install step's, on the
condition that each is checkable.

**Ruling.** V04's new check reads code lines with comments and string literals masked (`maskSource`, the technique
`scripts/check-bench-monopoly.mjs:141` already uses), requires `ctx.provide('uniterraRuntime'` in the runtime bundle
and `ctx.get('uniterraRuntime')` in `packages/uniterra/src/index.js`, and additionally requires exactly one
`runtime/bin` literal in `bin/uniterra` and exactly one `runtime/record.json` literal in
`scripts/install-uniterra.mjs`. A second copy in either file is a violation.

**Affected ids.** V04 (acceptance widened). No production task changes.

## A2 · 2026-12-02 · the install step judges the path entry too

**Evidence.** On the finished tree, a record whose node distribution answers but whose `runtime/bin/node` entry was
removed let the install step print `home usable`, the launcher start on the machine's node, and only the runtime
bundle refuse afterwards with `environment-broken: path entry`. Measured on `/tmp/it-home2`. The start was refused
and nothing was built, but a start carrying a record that claims configured-ness ran its kernel on the machine's
node — the outcome `REQ-F-F2-1` forbids and `REQ-F-F2-3` exists to prevent.

**Ruling.** `scripts/install-uniterra.mjs` names the entry directory (`environmentBinDirName`) beside the record
file name and refuses `environment-broken` before any plan when the entry is missing; measured after the change:
`[install] environment-broken: the environment's path entry is missing: …` then
`uniterra: installer failed (exit 1); no profile was started`. V04's check therefore pins exactly one record
literal and exactly one entry literal in that file, on masked code lines, beside the shell's one entry literal.

**Affected ids.** V04 (acceptance widened).

## A3 · 2026-12-02 · the environment is made on first need, not when the row mounts

**Evidence.** V05's first run of the flow model put the environment's eager provisioning and the plug-in order
against each other: the desktop verb refuses at order 50 without touching the environment, but the runtime bundle
at order 25 had already started provisioning at mount, so the same start spent a 56 MB download, kept printing
`uniterra-runtime:` lines after the refusal, and the bench's `failure.message` — the last diagnostic line — became
a runtime line rather than the refusal. Measured: F6 4 rows red, F1 18, F5 12, all of them refusals whose sentence
was replaced. The same happened to a start the startup check refused (`F1`'s missing-bundle machines).

**Ruling.** `packages/uniterra-runtime/src/index.js` makes `ready` a lazy getter: the one `ensure` call starts when
a consumer first awaits `ready` (the desktop verb does, before it builds) or when the launcher commits `appReady`
— which happens only after boot and host setup succeeded, so a refused start never provisions. A host that
supplies no readiness signal provisions at mount, as before. T01's task file said "start provisioning as a
promise" at mount; this supersedes that sentence, and the bundle's study carries the three new rows (`B50`–`B52`).
Measured after: F1 exit 0 (0 failing rows, 74 s), F6 exit 0 (0 failing rows, 223 s), F5 exit 0.

**Affected ids.** T01 (design sentence superseded), V05 (E3/E4 remain untested: the bench grammar cannot remove an
environment piece or a machine tool).
