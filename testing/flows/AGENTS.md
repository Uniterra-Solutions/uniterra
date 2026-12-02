# testing/flows

<!-- study:begin -->
## Scope

Seven verification models and the harnesses that execute them. `F1.md` … `F7.md` are the decision
tables transcribed for flows F1–F7 — the transcription of record, with the plans that stated the
requirements archived and named with their recovery commits in `docs/history/index.md`, and the
requirement text of the environment and app-icon increments in
`docs/history/eras/10-the-environment-is-ours.md` and
`docs/history/eras/12-the-mark-rides-the-bundle.md`; each harness file carries the same tables as
data (`terms`, `decisions`, class lists, `untestedCells`) and does exactly two things: it generates,
under `testing/generated/`, one `ptest` and one `ntest` array per flow from that data, and it takes one sample per
machine class through `testing/bench` (`takeSample`) and judges every generated row against the
sample of the machine the row names. What this directory therefore owns is the **judging**, not the
product: how a row becomes `pass` / `fail` / `untested`, when the run dies on a bench fault instead of
judging, how `k` and the covering array are derived and mechanically verified, how the flow budget and
the sample ceiling bound a run, and how a decision cell the bench cannot express is written into a
named untested list instead of being counted green. The product branches a model asserts — what
`apply` means for F1, when a plugin is disabled, what the desktop verb prints — live in `F1.md` …
`F7.md` and belong to the product units; this file points at those tables and does not copy them.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| F1 harness | `node testing/flows/F1.harness.mjs [--generate-only]` | `testing/flows/F1.harness.mjs:1196` |
| F2 harness | `node testing/flows/F2.harness.mjs` (no flags; see notes) | `testing/flows/F2.harness.mjs:849` |
| F3 harness | `node testing/flows/F3.harness.mjs [--generate-only]` | `testing/flows/F3.harness.mjs:1227` |
| F4 harness | `node testing/flows/F4.harness.mjs [--generate-only]` | `testing/flows/F4.harness.mjs:1249` |
| F5 harness | `node testing/flows/F5.harness.mjs [--generate-only]` | `testing/flows/F5.harness.mjs:1164` |
| F6 harness | `node testing/flows/F6.harness.mjs [--generate-only]` | `testing/flows/F6.harness.mjs:2561` |
| F7 harness | `node testing/flows/F7.harness.mjs [--generate-only]` | `testing/flows/F7.harness.mjs:1320` |
| exported `run(options)` | `import { run } from './F1.harness.mjs'; await run({ generateOnly: true })` | `testing/flows/F1.harness.mjs:1066` |
| exported `generateArrays()` | `import { generateArrays } from './F1.harness.mjs'` | `testing/flows/F1.harness.mjs:718` |

Six harnesses guard their CLI on the entry-point check (`process.argv[1]` equals the module URL), so
importing them is inert. **F2 is the exception**: its module calls `process.exitCode = await main()`
at top level (`testing/flows/F2.harness.mjs:849`), has no `--generate-only` and reads no `argv`, so
importing it starts the flow and the flag is silently ignored. `run()` and `generateArrays()` are
exported by F1, F3, F4, F5, F6 and F7 (`F3:1071`, `F4:1114`, `F5:1057`, `F6:2356`, `F7:1168`);
F2 exports only `budget` and `classPartition` and keeps `buildArrays` private (`F2:439`).

## Branches

Rows `B01`–`B10` are F1's cluster (the reference model), `B11`–`B16` F2's, `B17`–`B23` F3's,
`B24`–`B29` F4's, `B30`–`B34` F5's, `B35`–`B39` F6's, and `B40`–`B44` F7's. Every row is a decision
this directory's code takes about what a run reports; the decision tables the models assert are in
each flow's model file and are not repeated here.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | F1 · generate only | both arrays are written, the summary carries `generatedOnly: true`, no machine is sampled, exit 0 | `if (options.generateOnly === true)` | `testing/flows/F1.harness.mjs:1114` | `node testing/flows/F1.harness.mjs --generate-only` | six harnesses have this flag (`F3:1116`, `F4:1160`, `F5:1108`, `F6:2417`, `F7:1215`); F2 has neither the flag nor an entry-point guard |
| `B02` | F1 · `k` out of the model's range | throw before any array exists; the process ends with a harness error, no sample, no `generated/` write | `if (k < 2) throw new Error('F1 models a conjunction of two terms, so the covering array cannot be weaker than k = 2');` | `testing/flows/F1.harness.mjs:53` | `k = 4` on F1's three dimensions | the upper bound is F1-only; F4/F6/F7 keep the lower bound alone (`F4:57`, `F6:130`, `F7:71`) |
| `B03` | F1 · covering array misses a required tuple | throw naming the uncovered tuple(s); the run never reaches `takeSample` | `if (missing.length > 0)` | `testing/flows/F1.harness.mjs:664` | a greedy array that stops before covering every `k`-tuple | the check runs after the build (`F1:662`), so the claim in the JSON header `verified: true` is computed, not asserted |
| `B04` | F1 · fully positive cell kept out of NTEST | the cell appears in `excludedByConstraint`, not in `F1.ntest.json`; PTEST still carries it | `return set !== 'complete' \|\| selection !== 'all-selected' \|\| decisionOf(machine, operation).expect.kind === 'refuse';` | `testing/flows/F1.harness.mjs:577` | `complete/all-selected × start` (`D1`) | the same negation constraint is F5's `isNegativeRow` (`F5:862`), F6's `isFullyPositive` (`F6:1334`) and F7's `isNegative` (`F7:523`) |
| `B05` | F1 · row's terms checked against the sample | the row fails and names the term when an asserted term is not observed, or a negated term is observed | `if (!termObserved(termId, { boot, sample, operation: row.operation, machine: row.machine }))` | `testing/flows/F1.harness.mjs:899` | any `D13` PTEST row whose refusal does not name `(@uniterra-solutions/uniterra)` | negated loop at `F1:904`; the partition guard that makes `held`/`negated` exhaustive is `F1:892` (see Invariants) |
| `B06` | F1 · `apply` expectation judged | pass only if the boot reached `started`, the bundled class equals the manifest's set, every row is `enabled`, every pin holds, the user and disabled classes are empty, and no row carries `controls` | `if (decision.expect.kind === 'apply')` | `testing/flows/F1.harness.mjs:921` | `D1` `complete/all-selected × start` | the record and the view model are both read for `bundled-row-carries-no-control` (`F1:846`–`858`) |
| `B07` | F1 · `refuse` expectation judged | pass only if the outcome is `failed`, no manager record was left, every `expect.includes` marker is in the message and every `expect.excludes` marker is not | `const markers = refusalMarkers(decision);` | `testing/flows/F1.harness.mjs:947` | `D5` `member-absent/all-selected × start` | excludes loop at `F1:954`; F3/F4/F6 keep the same two-sided shape at their own sites |
| `B08` | F1 · row or cell with no problem found | status `pass`; `failingRows` stays empty and the run exits 0 | `status: problems.length === 0 ? 'pass' : 'fail'` | `testing/flows/F1.harness.mjs:1026` | `D1` on the complete, fully selected machine | the default path of every harness; the decision-cell copy of the expression is `F1:1164` |
| `B09` | F1 · untested row or cell | `untestedCount` > 0 forces exit 1 even when nothing failed | `summary.exitCode = summary.failingRows.length === 0 && untested === 0 ? 0 : 1;` | `testing/flows/F1.harness.mjs:1184` | the flow budget expires before a machine (`F1:994`) | F1 alone counts untested against the exit; see `B16` |
| `B10` | F1 · model needs more machines than the ceiling | throw before the first `takeSample`; the run reports a harness error rather than turning cells untested | `if (wanted.length > budget.maxSamples)` | `testing/flows/F1.harness.mjs:984` | a model that grows past `maxSamples: 12` | F3/F4/F5/F7 instead skip the machine and mark its rows untested (`B18`, `B27`) |
| `B11` | F2 · cell the bench cannot place | the row is generated with `sampleKey: null` and reported `untested` with its named class and the reason | `if (cell.source === 'failed' \|\| cell.membership === 'catalog-only') return null;` | `testing/flows/F2.harness.mjs:281` | `M1` market load failure; `M8` catalog-only | the reasons are written once (`F2:247`, `F2:255`) and printed by `printRow` (`F2:759`) |
| `B12` | F2 · bundled member not selected | expected as a named refusal (`kind: 'refused'`), not as a market cell | `if (cell.selection === 'unselected')` | `testing/flows/F2.harness.mjs:316` | `M4` `in-box-bundled × unselected` | every expectation is computed from the cell by `expectedMarket` / `expectedSurvival` / `expectedDurability` (`F2:295`, `351`, `382`), never written per row |
| `B13` | F2 · arrays or samples differ from the budget | the mismatch is printed and the run exits 2 before any sample | `if (arrays.ptest.length !== budget.ptestRows \|\| arrays.ntest.length !== budget.ntestRows)` | `testing/flows/F2.harness.mjs:788` | a term added without raising `ptestRows` | the distinct-sample count is checked the same way (`F2:796`); F4 refuses an unequal machine count at `F4:1170` |
| `B14` | F2 · flow budget used up between rows | exit 2, "no result is claimed"; rows already judged are not reported as a pass | `if (Date.now() - startedAt > budget.flowBudgetMs)` | `testing/flows/F2.harness.mjs:818` | `flowBudgetMs: 900000` exhausted before a row | the clock is read before each row's sample, not between boots |
| `B15` | F2 · `takeSample` throws a bench fault | the fault's `code`, `message` and `detail` are printed and the run exits 2 | `if (error instanceof BenchFault)` | `testing/flows/F2.harness.mjs:826` | `impossible-placement` on a member the installation carries | F1/F3/F4/F5/F6/F7 print the same JSON and exit 1 (`F1:1240`, `F3:1234`, `F4:1297`, `F5:1200`, `F6:2619`, `F7:1356`); F2 alone uses 2 |
| `B16` | F2 · untested rows only | exit 0 although rows are untested | `return failed === 0 ? 0 : 1;` | `testing/flows/F2.harness.mjs:846` | F2's 16-row model with `M1`/`M8` untested | F3–F7 share this shape (`F3:1192`, `F4:1237`, `F5:1152`, `F6:2532`, `F7:1308`); the untested count is printed, not acted on |
| `B17` | F3 · NTEST cell excluded by the negation constraint | the cell is recorded in `excludedByConstraint` with its reason and is not generated | `if (candidate.shape === 'flipped-requirements' && candidate.plugin === 'compatible')` | `testing/flows/F3.harness.mjs:508` | `flipped-requirements × compatible` (impossible by the shape's definition) | second exclusion at `F3:511` (the fully positive cell belongs to PTEST); F3's `k = 3` array is the full product minus these (`F3:1090`) |
| `B18` | F3 · sample ceiling reached mid-run | the remaining machines are skipped, their rows become `untested`, and the exit stays 0 because only `fail` rows count | `if (samples.size >= budget.maxSamples)` | `testing/flows/F3.harness.mjs:1129` | `maxSamples: 30` with more machines than that | exit at `F3:1192`; the skip reason reaches the row and `unsampledMachines` (`F3:1147`) |
| `B19` | F3 · sample lacks a boot the model names | the row fails with "no boot A/B/C" instead of being recorded untested | `if (bootA === undefined)` | `testing/flows/F3.harness.mjs:904` | a sample that stopped before the update boot | boot B at `F3:931`, boot C at `F3:951`; a missing boot is a broken sample, not a missing instrument |
| `B20` | F3 · restored-set machine's first boot | pass only on `failed`, naming `(dsh-pet) is missing` and `Nothing was repaired`, with no record and no dialog | `if (expected.bootA === 'refused')` | `testing/flows/F3.harness.mjs:908` | `restored-set/*/undecided` | the missing member is `missingMember` (`F3:80`); the positive branch judges the bundled set through `judgeBundled` (`F3:620`) |
| `B21` | F3 · own bundled member's version | compared with the profile's `uniterra.ownVersions` record, not with the manifest pin | `if (member.origin === 'own')` | `testing/flows/F3.harness.mjs:641` | an own member whose recorded version differs from its row | third-party members are still compared with the manifest pin (`F3:656`) |
| `B22` | F3 · what a boot owes as an announcement | `owed` is true exactly when the boot newly disabled something, and `named` equals the newly disabled set | `dialog.owed === (newly.length > 0)` | `testing/flows/F3.harness.mjs:742` | `flipped-requirements × bundled-conflict × undecided` | `named` equality at `F3:737`; still-disabled and re-enabled sets at `F3:764`–`779` |
| `B23` | F3 · bench claims the popup was observed | the run fails: the presentation half was not sampled | `dialog.popup.observable === false` | `testing/flows/F3.harness.mjs:780` | a boot whose `dialog.popup.observable` is `true` | repeated for every boot (`F3:928`, `945`, `965`); F7 keeps the same guard (`F7:823`) |
| `B24` | F4 · model tables disagree | throw at import, before an array is generated or a machine is sampled | `if (!seen.has(cellId(set, selection, attempt)))` | `testing/flows/F4.harness.mjs:710` | a `decisions` row missing for one `set × selection × attempt` cell | call site `F4:724`; F5 carries its own generation guards (`B30`, `B31`) |
| `B25` | F4 · refusal carries the check's own failure | the refusal row fails although the start did fail | `for (const marker of decision.expect.excludes)` | `testing/flows/F4.harness.mjs:966` | a message containing `Cannot find module` or `the check threw before it could judge` | exclusion list at `F4:92`; this is REQ-A-J-2's "the message's subject is the missing item" |
| `B26` | F4 · NTEST array's first row | the fully positive cell is a row of the array itself (the anchor), so an all-refusing application cannot make the array green | `const rows = [anchor];` | `testing/flows/F4.harness.mjs:782` | `complete/all-selected × first-start` | F4 has no exclusion clause (`F4:769`); `seededWith` is written into `F4.ntest.json` (`F4:1135`) |
| `B27` | F4 · sample ceiling reached | the remaining machines are skipped, their rows become `untested`, exit stays 0 | `if (samples.size >= budget.maxSamples)` | `testing/flows/F4.harness.mjs:994` | `maxSamples: 11` with more machines | exit `F4:1237`; `budget.modelMachines` guards the model side instead (`F4:1170`) |
| `B28` | F4 · witness for an untested cell | the machine is taken and reported `sampled-not-judged`; its reading is a quotation, never a pass | `status: 'sampled-not-judged'` | `testing/flows/F4.harness.mjs:1090` | the `judge-absent` witness behind `U2` | register `F4:572`, taker `F4:1079`; witnesses are counted against `budget.witnessSamples` (`F4:1173`) |
| `B29` | F4 · refused boot's whole surface | pass only if `outcome` is `failed`, `ready` is `false`, the exit is non-zero, no record was left, and the profile manifest is unchanged | `if (boot.outcome !== 'failed')` | `testing/flows/F4.harness.mjs:946` | `D5` no-checkout refusal | `ready` at `F4:947`, exit at `F4:948`, record at `F4:949`, manifest at `F4:950`, `includes`/`includesAny`/`excludes` at `F4:954`–`968` |
| `B30` | F5 · class list is not the factor product | throw; `k` is a claim about the class list, not a label | `if (missing.length > 0 \|\| duplicates.length > 0 \|\| undeclared.length > 0)` | `testing/flows/F5.harness.mjs:886` | a `word` class added without its invocation class | `k` is derived, `Object.keys(factors).length` (`F5:69`), so it moves with the factors |
| `B31` | F5 · declared expectation differs from what the checks judge | throw before the row is generated | `if (judged !== decision.expect.kind)` | `testing/flows/F5.harness.mjs:924` | a decision declaring `verb` while its terms run `started` | also every term held by exactly one decision (`F5:913`) and its `cell` must be that decision's machine (`F5:917`) |
| `B32` | F5 · launcher-answer row in NTEST | excluded: the shell passed the word and the launcher answered it, which is a fully positive pass-through | `return decision.expect.kind === 'verb' \|\| machineCarriesDeviation;` | `testing/flows/F5.harness.mjs:862` | `shell/--version` launcher row | the exclusion is recorded in `excludedByConstraint` (`F5:941`) |
| `B33` | F5 · row judged on the wrong launch layer | fail: a `profile` row must have been launched as `profile`, a `shell` row as `shell` | `result.launch === 'profile'` | `testing/flows/F5.harness.mjs:577` | a shell-mapped row judged on a direct-profile sample | the `shell` rows assert the mirror at `F5:625`, `649`, `668` |
| `B34` | F5 · which profile a shell sample booted | proven from the check's record (TUI member and CLI present, web-app absent), because the sample's `profile` is the description, not an observation | `manager !== undefined && manager.kind === 'record'` | `testing/flows/F5.harness.mjs:547` | a bare-shell sample that mounted some other profile | member assertions at `F5:552`–`558` |
| `B35` | F6 · sample ceiling not above the model's machines | throw at import; a growing model cannot become silently untested cells with a green exit | `if (budget.maxSamples <= budget.modelMachines)` | `testing/flows/F6.harness.mjs:164` | `maxSamples: 12` with `modelMachines: 12` | rationale at `F6:162`; the import guard refuses a sample ceiling at or below the model's machine count (`F6:164`), and the run-time ceiling is a skip that marks machines `untested` (`F6:2226`), not a refusal |
| `B36` | F6 · branches no machine can take | every run prints `U6`–`U18` with the seam that owns each, so a green run is not read as covering them | `for (const branch of summary.untestedBranches)` | `testing/flows/F6.harness.mjs:2608` | the real Electron build, the real `pnpm run start:desktop`, the window | declaration `F6:1006`; this list is what `F6.md` §7.2 relies on |
| `B37` | F6 · structural claim about the desktop profile | judged without a machine: an unreadable file or a list that differs from the manifest (including order) is a `fail` row | `export function judgeStructural()` | `testing/flows/F6.harness.mjs:2162` | `profiles/desktop/package.json` whose `dsh.profile.bundles` differs from the manifest's `desktop` list | read failure at `F6:2171`–`2188`; claims `S1`/`S2` at `F6:1092`; in `failingRows` (`F6:2527`) |
| `B38` | F6 · refusal message markers | the expected markers are derived from the machine's build ending, and the other branches' markers are `excludes` | `function refusalIncludes(decision, sample)` | `testing/flows/F6.harness.mjs:1563` | `D3` expects `(exit 1)`, `D4` expects `(signal SIGKILL)`, `D6` expects `exited 0` | `refusalExcludes` at `F6:1584`; applied at `F6:1651`–`1656` |
| `B39` | F6 · cell status aggregated over its machines | `fail` if any machine fails, else `untested` if any is untested, else `pass` | `status: failed.length > 0 ? 'fail' : untested.length > 0 ? 'untested' : 'pass'` | `testing/flows/F6.harness.mjs:2464` | `D2` walked by four not-built answers | per-machine verdicts at `F6:2324`; the cell carries each machine's readings |
| `B40` | F7 · cell of the grid does not exist | excluded from the grid and recorded in `impossibleCells`, not reported untested | `const impossible = impossibleCells.find(cell => cell.machine === machine && cell.action === action);` | `testing/flows/F7.harness.mjs:535` | `both × keep-disabled` (nothing is disabled) | declaration `F7:136`, written into `F7.ntest.json` (`F7:1190`) |
| `B41` | F7 · decided cell whose clause is not F7's own sentence | reported under `expectationSources`, kept out of `untestedCells`, so a decided cell is not counted a coverage hole | `export const expectationSources = Object.freeze([` | `testing/flows/F7.harness.mjs:342` | `D3`'s dialog naming, stated by `REQ-F-F3-4` | untested table `F7:274`; both are in the summary (`F7:1208`–`1209`) and printed |
| `B42` | F7 · every array row judged | judged by its whole cell — classes, controls, dialog, record — not by its own `term` list; `term`/`held`/`negated` are documentation | `const problems = judgeCell(decisionOf(row.machine, row.action), sample);` | `testing/flows/F7.harness.mjs:1124` | a PTEST row whose term holds but whose cell's controls are wrong | `judgeCell` at `F7:970`; the decision cells are judged by the same function (`F7:1284`) |
| `B43` | F7 · removal performed by the bench instead of the manager | fail: `action.via` must be `manager` and the manager's route must report all three writes | `removal.via === 'manager'` | `testing/flows/F7.harness.mjs:894` | `both × remove-user` | writes loop `F7:899`; `via: 'bench'` is the bench's fallback, which is exactly what this row refuses |
| `B44` | F7 · record on disk carries a `controls` field | fail even when the page model is clean; the record itself must carry no control | `recordRow.controls === undefined` | `testing/flows/F7.harness.mjs:1062` | the startup check writing `controls: ['remove']` into a row | the bench's projection is checked first (`F7:1045`), then the manifest read (`F7:1059`) |

## Selection paths

One graph, because the question this unit answers is "how does a sample become a verdict". The
pipeline is shared; each harness's judgement gate and its terminals are drawn as a cluster. Every
`B` terminal is one row of the table above, and every predicate carries the site that decides it.

```mermaid
flowchart TD
  E1(["node testing/flows/F1..F7.harness.mjs"])
  P01{"options.generateOnly === true<br/>F1.harness.mjs:1114"}
  S1["S1 generate arrays from the model<br/>F1.harness.mjs:718"]
  P02{"arrays or machines differ from the declared budget<br/>F2.harness.mjs:788"}
  S2["S2 takeSample per machine<br/>testing/bench/index.mjs:122"]
  P03{"flow budget or sample ceiling reached<br/>F1.harness.mjs:984"}
  P04{"takeSample throws<br/>F2.harness.mjs:826"}
  S3["S3 judge each row against its cell"]
  S4["S4 report cells, arrays, untested lists, exit code"]
  B01["B01 arrays only, exit 0"]
  B08["B08 pass, exit 0"]
  B10["B10 throw before sampling"]
  B13["B13 exit 2 before any sample"]
  B14["B14 exit 2, nothing claimed"]
  B15["B15 bench fault, exit 2 in F2"]
  B16["B16 untested rows, exit 0"]
  B18["B18 skipped machine stays untested, exit 0"]
  B27["B27 skipped machine stays untested, exit 0"]
  B35["B35 headroom guard throws at import"]
  B36["B36 U6-U18 printed, not claimed"]
  B41["B41 expectationSources, not untested"]

  subgraph C1["F1 reference model"]
    P1{"expect.kind and the row's term lists<br/>F1.harness.mjs:892"}
    B02["B02 harness error, no sample"]
    B03["B03 harness error, no sample"]
    B04["B04 excluded from NTEST"]
    B05["B05 asserted or negated term contradicted"]
    B06["B06 apply expectation"]
    B07["B07 refuse expectation"]
    B09["B09 untested reddens the run"]
  end

  subgraph C2["F2 market and survival"]
    P2{"expect.kind<br/>F2.harness.mjs:295"}
    B11["B11 untested cell, named class"]
    B12["B12 named refusal"]
  end

  subgraph C3["F3 update"]
    P3{"boot expectations<br/>F3.harness.mjs:896"}
    B17["B17 excluded from NTEST"]
    B19["B19 missing boot fails the row"]
    B20["B20 restored-set boot A refusal"]
    B21["B21 own version read from ownVersions"]
    B22["B22 owed equals newly disabled"]
    B23["B23 popup claimed observable fails"]
  end

  subgraph C4["F4 refusal"]
    P4{"refused boot surface<br/>F4.harness.mjs:916"}
    B24["B24 throw at import when tables disagree"]
    B25["B25 refusal names the check itself"]
    B26["B26 anchor row of NTEST"]
    B28["B28 witness sampled-not-judged"]
    B29["B29 failed, not ready, no write"]
  end

  subgraph C5["F5 terminal entry"]
    P5{"check registry<br/>F5.harness.mjs:704"}
    B30["B30 throw before a sample"]
    B31["B31 throw before a sample"]
    B32["B32 excluded from NTEST"]
    B33["B33 row judged on the wrong launch layer"]
    B34["B34 booted profile proven from the record"]
  end

  subgraph C6["F6 desktop verb"]
    P6{"expect.kind<br/>F6.harness.mjs:1604"}
    B37["B37 structural claim, no machine"]
    B38["B38 markers from the build ending"]
    B39["B39 cell aggregates its machines"]
  end

  subgraph C7["F7 manager page model"]
    P7{"judgeCell<br/>F7.harness.mjs:970"}
    B40["B40 excluded from the grid"]
    B42["B42 whole cell, not the row's term"]
    B43["B43 removal must be the manager's"]
    B44["B44 record carries no control"]
  end

  E1 --> P01
  P01 -- "yes" --> B01
  P01 -- "no" --> S1
  S1 -- "k out of range" --> B02
  S1 -- "tuple uncovered" --> B03
  S1 -- "fully positive cell" --> B04
  S1 -- "impossible or PTEST-held cell" --> B17
  S1 -- "fully positive cell in F4" --> B26
  S1 -- "tables disagree" --> B24
  S1 -- "class list not the factor product" --> B30
  S1 -- "declared expect differs from checks" --> B31
  S1 -- "launcher row is positive" --> B32
  S1 -- "impossible cell in F7" --> B40
  S1 --> P02
  P02 -- "mismatch" --> B13
  P02 -- "no headroom above the model" --> B35
  P02 -- "match" --> S2
  S2 --> P03
  P03 -- "F1 ceiling exceeded" --> B10
  P03 -- "budget exceeded mid-run" --> B14
  P03 -- "F3 ceiling reached" --> B18
  P03 -- "F4 ceiling reached" --> B27
  P03 -- "not reached" --> S3
  S2 --> P04
  P04 -- "yes" --> B15
  P04 -- "no" --> S3
  S3 -- "F1 rows" --> P1
  S3 -- "F2 rows" --> P2
  S3 -- "F3 rows" --> P3
  S3 -- "F4 rows" --> P4
  S3 -- "F5 rows" --> P5
  S3 -- "F6 rows" --> P6
  S3 -- "F7 rows" --> P7
  S3 --> S4
  P1 -- "term not observed" --> B05
  P1 -- "apply" --> B06
  P1 -- "refuse" --> B07
  P1 -- "untested count above zero" --> B09
  P2 -- "no sample can carry the cell" --> B11
  P2 -- "refused" --> B12
  P3 -- "no boot A, B or C" --> B19
  P3 -- "restored-set first boot" --> B20
  P3 -- "own member" --> B21
  P3 -- "newly disabled" --> B22
  P3 -- "popup observable" --> B23
  P4 -- "excluded marker present" --> B25
  P4 -- "witness for an untested cell" --> B28
  P4 -- "refusal surface" --> B29
  P5 -- "launch layer mismatch" --> B33
  P5 -- "shell row" --> B34
  P6 -- "launch" --> B39
  P6 -- "refuse" --> B38
  P6 -- "profile file" --> B37
  P7 -- "any array row" --> B42
  P7 -- "remove-user" --> B43
  P7 -- "record row" --> B44
  S4 -- "no problem found" --> B08
  S4 -- "untested rows only" --> B16
  S4 -- "model's untested branches" --> B36
  S4 -- "decided but unstated cells" --> B41
```

## Invariants and traps

- **A row must partition the model's terms.** `term` + `held` + `negated` must cover every term once;
  a generated row that does not is a `fail`, not a silent pass (`testing/flows/F1.harness.mjs:892`,
  and every `rowOf` builds `negated` as "not asserted and not held": `F1:688`, `F3:545`, `F4:816`,
  `F5:800`, `F6:1362`, `F7:587`). F7 goes further: its rows carry the lists but its judge ignores
  them (`B42`).
- **`k` is a generation parameter, not a label.** F1 and F4 build a greedy array and then verify it
  (`F1:638`–`671`, `F4:773`–`798`); F3's `k = 3` is the full three-by-three-by-three product minus
  the negation exclusions (`F3:51`, `F3:1090`); F5 derives `k` from `factors` (`F5:69`) and refuses a
  class list that is not the product (`F5:886`); F2, F6 and F7 derive their arrays from the class
  product / a covering array over it. A model that lowers `k` is a different model — F1, F4, F6 and
  F7 throw at import when a lower bound is violated (`F1:53`, `F4:57`, `F6:130`, `F7:71`).
- **A generated row's `expect` must be the thing its judge checks.** F5 refuses a mismatch before
  generating (`testing/flows/F5.harness.mjs:924`); F4 asserts at import that each decision's terms
  agree with its expectation (`F4:681`–`724`); F6 and F7 keep the expectation as documentation and
  let the executable judge decide, which is why `F6.md` §2 and `F7.md` §1 both say "the judge below is
  the executable form".
- **The harness never starts an application itself.** `takeSample` is the only instrument
  (`F1:19`–`27`, `F2:46`–`55`); a sample the bench cannot take is a bench fault that ends the run
  with the fault verbatim, never a green row (`F1:24`–`27`).
- **`testing/generated/` is written on every run and is git-ignored.** `.gitignore:12` names the
  directory; a committed array would be a second copy of the model. The sizes quoted in this file's
  Scope come from the copies present in the working tree, not from a committed artifact.
- **F2 is not import-safe and has no generate-only flag** (`testing/flows/F2.harness.mjs:849`). The
  other six guard on the entry-point check and can be imported for their `run()` /
  `generateArrays()`; do not add F2 to a batch that imports harness modules.
- **The exit code is not a uniform contract.** F1–F7 exit 0 or 1, except F2, which reserves 2 for a
  model/budget/sample fault (`F2:63`–`67`, `F2:846`). Only F1 treats an untested row as a failure
  (`B09`); in F2–F7 a skipped machine prints as `untested` and the run still exits 0 (`B16`). A
  reader comparing two run records must not read "exit 0" as "every cell was walked".
- **The presentation face is asserted *not* observed.** Whenever a model names a rendered surface,
  the harness fails the run if the bench claims to have seen it: F3's popup (`F3:780`), F7's popup
  (`F7:823`), and every `surfaces` block states the boundary (`F1:79`, `F3:70`, `F5:88`, `F6:169`,
  `F7:90`).
- **`perSampleMs` restates the bench's ceiling; it never raises it.** `limits.sampleBudgetMs` is
  taken as-is in F1, F3, F4, F5, F6, F7 (`F1:74`, `F3:65`, `F4:75`, `F5:83`, `F6:158`, `F7:85`) and
  as `budget.sampleBudgetMs` in F2 (`F2:92`).
- **A sample ceiling is a budget, not a coverage claim.** F1 throws when the model outgrows the
  ceiling (`B10`); F6 refuses a ceiling that is not above the model (`B35`); F3/F4/F5/F7 skip and
  mark untested. F4's `budget.modelMachines` and `budget.witnessSamples` pin the model's own size so
  a shortfall is visible (`F4:1170`–`1174`).

## Verify

```
node --check testing/flows/F1.harness.mjs          # syntax only, no sample, no write
node testing/flows/F1.harness.mjs --generate-only  # arrays to testing/generated/, no launcher
node testing/flows/F1.harness.mjs                  # arrays + samples + judgement, about 90 s
```

The whole unit, cheapest first (each harness boots the real launcher, so a full pass is minutes):

```
for f in F1 F2 F3 F4 F5 F6 F7; do node --check testing/flows/$f.harness.mjs; done
node testing/flows/F2.harness.mjs   # no --generate-only; writes arrays then samples
```

`python3 -c "import json;d=json.load(open('testing/generated/F1.ntest.json'));print(d['size'],d['covering'])"`
reads an array back without running anything.

## Nested package roots

`None — this directory is a leaf; no deeper unit owns an entry point.`

Two neighbours are not children: `testing/bench/` is the shared sampling instrument (its sample
grammar and fault taxonomy are its own unit's study), and `packages/uniterra-plugin-manager/src/view.js`
is imported by F1 (`F1:38`) and reached by F7 through `viewOf` — both harnesses judge the page model,
but the control decision is the manager unit's.

## Provenance

- generated: `9bd074d5b6281d66df23e4f9a46309372e469af3` @ `2026-12-02`
- by: `pdd-study` round `1`
- the recorded commit is `git rev-parse HEAD` at read time; the brief carried a 38-character string
  with the same prefix, which is not a commit id.
- re-check: at the archive of the three plans (2026-12-02, committed in `9bd074d5`): the `PRD` citation repointed to
  `docs/history/index.md`; no row moved; every `F6.harness.mjs` and `F5.harness.mjs` citation re-resolved,
  one (`F6:2226` in `B35`'s note) whose claim was reworded to match the code, not re-pointed.

## Not inventoried

- **The product branches each model asserts.** The decision tables in `F1.md` … `F7.md` are the
  authority (F1 §3/§5, F2 §5–§7, F3 §1–§3, F4 §1, F5 §1, F6 §1, F7 §1); this file points at them and
  copies none of their rows.
- **`testing/bench/`** — the sample grammar, placement validation (`impossible-placement`,
  `not-a-user-operation`), the `BenchFault` taxonomy (`testing/bench/lib/fault.mjs:13`), machine
  retention/discard, and the observable/unobservable lists. The harnesses' side of that boundary is
  rowed at `B10`, `B11`, `B15`, `B27`, `B28`; the instrument itself is another unit's study.
- **Per-term semantics.** F1's twelve `termObserved` cases (`F1:837`–`876`), F4's thirteen terms
  (`F4:106`), F6's term judges (`F6:1764`) and F7's nine terms (`F7:211`) were read for the
  mechanism only; each term is a product claim in its model file, and one row per term would be the
  product table copied.
- **F3's disposition machinery** — `judgeAction`'s write lists (`F3:792`), `judgeKeepAnswer`'s
  `disabledAt` keying (`F3:830`), the cross-boot stamp stability loop (`F3:971`) and `specialCells`
  (`F3:1185`) — read, not rowed; the shape is B22/B23 plus F3.md §6.
- **F7's instrument details** — `viewOn`'s unreadable branches (`F7:671`–`718`), `discardRetained`'s
  guard (`F7:756`), `sampleKeyOf` sharing one sample between `open` and `request-bundled`
  (`F7:182`), and the per-action bodies of `judgeCellState` (`F7:837`).
- **F5's `checkRuns` registry** (`F5:574`–`695`) beyond the two cross-checks rowed at `B33`/`B34`;
  each check is a product observation.
- **F6's model tables** — `judgementAnswers` (`F6:811`), `closedCells` (`F6:970`),
  `unreachableCells` (`F6:912`), the `machines` table (`F6:507`), and the stand-in checkout/launch
  scripts (`testing/bench/lib/checkout.mjs`); the last are why `U6`–`U8`, `U11` exist (B36).
- **F2's per-expectation checks** (`F2:609`–`749`), `sampleDescriptions` (`F2:137`), and the A15
  amendment history in `F2.md` §1 and §10.1 (the pre-amendment red kept as evidence).
- **F1's declared limitations** — `unplaceableClasses` (`F1:188`), `untestedCells` (`F1:414`),
  `implementationChoices` (`F1:471`) — the model's named untested decisions, read and pointed at
  `F1.md` §7 rather than re-tabulated.
- **F4's witness machine and F6's structural claims as machines.** Both are read-only observations of
  surfaces the samples cannot take (B28, B37); their product meaning is in `F4.md` §7 and `F6.md`
  §7.2.
- **The run records** in each `Fn.md` `§8`/`§10` (timings, per-cell output, the injection controls):
  not re-run here — running a harness boots the launcher and rewrites `testing/generated/`, which
  this study may not do. The array sizes above were read from the working tree's generated copies.
- **The rendered page / window.** F1 `U1`–`U3`/`U8`, F2's presentation half, F3 `U1`/`U5`, F6 `U7`,
  F7 `U1`–`U5`; owned by `T04`'s client check and `V07`'s view model, not by this directory.
- **Mermaid render.** Run in the archive delta: `npx @mermaid-js/mermaid-cli@11.4.2` rendered the block
  (32 blocks across the nine member files rendered clean). The rendered block still reads back against the
  table — every `B01`–`B44` appears exactly once, every predicate carries its site.
<!-- study:end -->
