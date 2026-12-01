# REVIEW — bundled-vs-user-installed-plugins

| Field | Value |
| --- | --- |
| Plan | `.plan/01-12-2026/bundled-vs-user-installed-plugins/` |
| Target | `main` at `2656cc2e` (implementation `4334a73e`, plan commit `2656cc2e`); the whole delivered tree — `bin/`, `manifests/`, `profiles/`, `packages/uniterra-*`, `scripts/`, `testing/`, and the callers of each changed surface. |
| Date | 2026-12-01 |
| Reviewers | 12 units in 12 disposable worktrees — `RT1` F1 · `RT2` F2 · `RT3` F3 · `RT4` F4 · `RT5` F5 · `RT6` F6 · `RT7` F7 · `RT8` bench (`T07`) · `RT9` `V08` · `RT10` `V09` · `RT11` `V10` · `RC1` the two `REQ-A-J` walks and PRD §5 — all test-construction except `RC1` (code reading). |
| Functional verdict | **`fail`** — two confirmed counterexamples break a `REQ-F`: a failed desktop build is trusted by the next run and launched (`REQ-F-F6-2`), and six of the twelve bundled members are removable on the market's Installed tab (`REQ-F-F1-2`). |
| Architectural verdict | **`pass with findings`** — the code obeys all five `REQ-A`s (`REQ-A-J-1` and `-J-2` both hold by walk) and each of the three C checks has gone red at least once, but **every one of the three can be handed a violation of exactly the shape its PRD clause names and still print PASS**. |
| Remediation | Closed in `1f1d7b88` and the commit carrying this section. See **Closure** at the end: every finding is closed, decided, refuted or listed as still open. |

**Read this first.** The structure is right and the instruments are weak, and in two places the weakness is not an instrument defect but a live product defect. The finding that decides the run is **R-F1**: a desktop build that fails *after* writing its artifacts is not invalidated, so the next `uniterra desktop` prints 「is present; launching it without a build」 and launches the failed build — `REQ-F-F6-2`'s 必須永不發生 arriving one run late, with the verb promising 「the next run builds again」. I reproduced that end to end. The second is **R-F2**: `profiles/uniterra/package.json` carries all six third-party bundled members as `dependencies`, which is precisely the state dshmarket's Installed tab renders as removable; `REQ-F-F1-2` forbids that, `A15` rewrote the neighbouring requirement to permit it, and the generator's own comment still says 「a bundled member must never be one」. Behind those: four flow models certify behaviour they cannot observe, and all three architectural checks are hand-passable. Everything below is reproduced by a command or pinned to a `file:line`; the untested cells are listed rather than smoothed over.

## Method

The plan records 18 tasks, all `construction` or `verification` — `TASKS.md:15,23-24` states there is no `migration` and no `removal` (greenfield). The dispatch table therefore yields test-construction for every task, and the three C checks go to test-construction because "does the check bite" is one deliberate violation away. That leaves `REQ-A-J-1` and `REQ-A-J-2`, which no executable check decides, with no owner under a `Class`-driven dispatch; `RC1` was dispatched for them alone under `reviewer-code-reading.md` §1.1 ("architecture declarations with no check"), not under a structure-group task. This deviation is recorded rather than hidden: under §0 read strictly, `RC1` would have no scope and the two J items would be unreviewed entirely.

Also recorded, because it changes how much of this report is machine-checked:

- **No flow model pre-recorded a negative control.** All seven `V` tasks exist to produce one, and `pdd-decompose`'s method asks for "the recorded mutation that made the suite redden", but no `testing/flows/F*.md` records one. Each unit produced it instead and recorded the mutation; every one bit, which is the one part of the A-class evidence that came out clean.
- **I re-ran 11 high-severity findings myself** (R-F1, R-F2, R-F3, R-F5, R-F7, R-A1, R-A2, R-A3's symlink, R-F18, R-F19, R-F20) with the commands pasted in each block. The remainder I confirmed by reading the named `file:line` against the reviewer's raw output; where a finding rests only on a reading it says `confidence: unproven`. Not every one of the ~30 blocks below was re-executed by me, and none is reported as if it had been.
- Two units restored a worktree with `git checkout --` (`RT11` most visibly). `RT11` added no test file, so nothing was lost; its `review.patch` is 0 bytes and its worktree verified clean. The pitfall the spec warns about did not fire here, but it was reached for.
- **Nothing was fixed and nothing was committed.** Six units leave a strengthening patch in their own worktree, unmerged, as evidence. `RT6`'s patch deliberately leaves `F6` red because it catches R-F1.

## Findings

### R-F1 · A desktop build that fails after writing its artifacts is trusted as finished by the next run

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `T05` (`V06`'s oracle) |
| Requirement | `REQ-F-F6-2` |
| Severity | critical |
| Confidence | confirmed |

**What it is.** Expected: boot A refuses and leaves nothing a later run can mistake for a finished build; boot B builds again. Actual: boot A refuses correctly, the pre-existing record survives, and boot B prints 「is present; launching it without a build」 and launches the failed build's artifacts. `packages/uniterra-cli/src/desktop.js:130-132` returns on `outcome.status !== 0` **before** the success-only `writeBuildRecord` at `:140` and never invalidates the record already on disk; `packages/uniterra-cli/src/build-state.js:155-159` asks only for a readable record naming this checkout plus artifacts on disk, and the failed build has just written them.

Minimal input (bench sample, `advance: { install: true }`):

```json
{ "profile": "uniterra", "args": ["desktop"],
  "checkout": { "artifacts": "absent", "record": { "of": "this-checkout" },
                "build": { "outcome": "exit", "status": 1, "produces": "artifacts" } } }
```

Command and output (mine, on the delivered tree):

```
$ /opt/homebrew/bin/node testing/bench/run.mjs /tmp/review-evidence/torn.json
boot A outcome=failed exit=1
  out: … is no longer on disk; building it from this checkout first
  out: uniterra-desktop-build: wrote the two launch artifacts
  err: the desktop build failed (exit 1) … No desktop window was opened, and the next run builds again.
boot B exit=0
  out: … is present; launching it without a build
  out: uniterra-cli: launching the desktop application (pnpm run start:desktop, …)
  out: uniterra-desktop: the stand-in desktop application started
```

**Why it violates the PRD.** 「**必須永不發生**：建置失敗後留下一個可被誤認為成功啟動的視窗」 (PRD §4 F6) and 「`uniterra desktop` 建置失敗時不啟動，並顯示失敗原因」 (`REQ-F-F6-2`). The refusal's own sentence is false in this state: the next run does not build again.

**Impact.** A build that breaks halfway — the ordinary CI-less failure — leaves a half-built app that the *next* invocation launches and reports as started. The user sees a window from a build that never completed, which is exactly the outcome the "must never" clause was written to prevent, and the terminal said the opposite one run earlier. This is the only finding in the report with a live user-visible consequence that needs no renderer to see.

**Repair.** In `desktop.js`'s non-zero branch, invalidate the record (`unlinkSync(recordPath)`) before returning, so `judgeBuildState` cannot answer `built: true` on a build that ended non-zero; then re-record only from the success branch. Owned by `T05`; class `construction`. Held when `V06`'s row `not-built/artifacts-gone/build-failed` passes — `RT6`'s patch already adds that row and it is red today, green after the one-line fix.

### R-F2 · Six of the twelve bundled members are removable on the market's Installed tab

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `T02` (the derivation), `A12`/`A15` (the ruling) |
| Requirement | `REQ-F-F1-2` — in direct conflict with `REQ-F-F2-1` |
| Severity | critical |
| Confidence | confirmed (precondition); unproven (the rendering) |

**What it is.** Expected: bundled members carry no remove or close control on any surface (PRD §3's three `refuse:無入口` rows). Actual: the shipped terminal profile declares every third-party bundled member as a dependency —

```
$ /opt/homebrew/bin/node -e 'console.log(Object.keys(require("./profiles/uniterra/package.json").dependencies))'
[ "dshmarket", "@deepseek-harness-tui/dsh-tui", "ds-bot", "dsh-context", "dsh-pet", "@xmanrui/dsh-im" ]
```

— and `A12` records what that produces: 「`dshmarket` 的 Installed 分頁列出 profile 的**全部** `dependencies`（只排除三個 in-box bundle），並提供 toggle 與 uninstall」. Removing one is not a no-op: `A15` measured that the declaration returns on the next start while the package does not, so the check then refuses until the user rebuilds. The code says the same thing out of the other side of its mouth — `scripts/build-bundled.mjs:17-25` states 「a bundled member must never be one [a dependency]」 while `:494-496` writes all six (`RC1`'s R-A4).

**Why it violates the PRD.** 「使用者在介面上找不到任何移除或關閉 bundled 的操作」 (`REQ-F-F1-2`), and the front-end invariant 「使用者端不存在任何能讓 bundled 離開「存在且啟用」狀態的操作（量化範圍：前端與 CLI 兩個入口）」 (§3).

**Impact.** A user can click a remove control on a bundled plugin, and the result is not a refusal — it is an application that will not start until rebuilt. That is the footgun the requirement exists to prevent. The plan knows: `A12` calls it 「一個**已知且接受的殘餘**」, accepted by the implementer. The owner's rule was 「不可以」, offered without qualification.

**Repair.** Two roads, and the plan must pick one rather than assert both: (a) give the market's Installed tab no remove for these six — needs an entry `D15` says does not exist, so it needs an upstream change or a catalogue decision; (b) stop writing bundled members to `dependencies` and install them some other way — needs an install path that does not go through the market's list. Owned by `T02` plus a new decision that supersedes `A15`. Held when a rendered market — or `F2`'s M3 row asserted on the market's actual page — shows no remove control for a bundled member.

### R-F3 · The F5 model never executes `bin/uniterra`; a shell that starts the desktop app from a bare `uniterra` passes F5 and V09

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `V05` (its producer is `T01`) |
| Requirement | `REQ-F-F5-1` |
| Severity | high |
| Confidence | confirmed |

**What it is.** Expected: the model for the terminal entry exercises the terminal entry. Actual: `testing/bench/lib/boot.mjs:156` spawns `dsh --profile <profile> --patch … <args>` — never `bin/uniterra` — so F5 samples the argv the shell *should* produce, not the shell. Minimal input: mutate `bin/uniterra:61` from `exec dsh --profile "$profile"` to `exec dsh --profile "$profile" desktop` — a bare `uniterra` now starts a desktop window, violating §4 F5's 「終端入口不得啟動桌面應用」 outright:

```
$ /opt/homebrew/bin/node testing/flows/F5.harness.mjs      → 決策格：4 / 4 格走過   exit 0
$ /opt/homebrew/bin/node scripts/check-shell-handover.mjs  → ok … no application launch   exit 0
```

Both instruments green on a broken product. `V09` cannot catch it either: its rule is `REQ-A-C-2` (the shell does only two things), and handing over `desktop` as an inner word is still "one handover to a profile".

**Why it violates the PRD.** 「執行 `uniterra` 進入 TUI，不啟動桌面應用」 (`REQ-F-F5-1`). The model claims `4 / 4` over a flow whose production entry it never invokes.

**Impact.** `REQ-F-F5-1`'s dispatch half — which word reaches which profile/arguments — has no oracle anywhere in the delivery. `F5` certifies the profile's behaviour given a correct argv; nothing certifies the argv. A regression in `bin/uniterra`'s `case` (the one part of the shell that is not the installer call) reaches the user with every check green.

**Repair.** A bench entry that launches `bin/uniterra` (the shell) rather than `dsh --profile` — the sample description is already the right shape, only the `launcher` differs. Owned by `T07` (instrument) with the rows in `V05`. Held when the mutation above reddens a row and the pristine shell stays green.

### R-F4 · F1's only assertion about "bundled rows carry no control" is unfalsifiable

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `V01` |
| Requirement | `REQ-F-F1-2` |
| Severity | high |
| Confidence | confirmed |

**What it is.** The term `bundled-row-carries-no-control` (`F1.harness.mjs:629-637`) filters `record.bundled` for rows where `controls !== undefined`. `testing/bench/lib/observe.mjs:28-35` rebuilds every row as `{name, version, source, enabled, reason?}` — `controls` is dropped before the judge sees it. The filter is structurally empty for every possible implementation. Injecting `controls: ['remove']` into all twelve record rows leaves F1 green.

**Why it violates the PRD.** 「使用者在介面上找不到任何移除或關閉 bundled 的操作」 (`REQ-F-F1-2`) — the row that claims it cannot fail.

**Impact.** The delivery's data-side proof of `REQ-F-F1-2` is a tautology, and the only real proof is the market/manager rendering, which is R-F2's unproven half. Two requirements' worth of assurance (`F1-2`, `F7-2`) rest on surfaces no test in this repo observes.

**Repair.** Either expose the record row or the manager's view model through the bench (the field exists in the record on disk), or move the assertion to `V07`'s view model where `controls` is decided (`view.js:84-85`). Owned by `T07`/`V01`; held when injecting `controls: ['remove']` reddens a row.

### R-F5 · The own-member version face of `REQ-F-F1-1` is unasserted, and both models that dismiss it cite a predicate that does not exist

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `V01` (also `V03`'s `U8`) |
| Requirement | `REQ-F-F1-1` |
| Severity | high |
| Confidence | confirmed |

**What it is.** `F1.harness.mjs:96` asserts versions only for 「每一個**非 own** 的 bundled 成員」; the five own members are declared untestable at `F1.harness.mjs:346-348` for two reasons that are both false today. The manifest writes real versions (`uniterra-cli: "0.0.0"`, not the `0.0.0-workspace` sentinel), and `startup-check.js:243-254` compares an own member's installed version against `uniterra.ownVersions` and refuses a mismatch. The cited seam, `startup-check.js:221`, is the `member-not-a-bundle` branch; the quoted predicate `member.origin !== 'own'` appears nowhere. `F3.md:144-146` repeats the same false premise.

**Why it violates the PRD.** 「每一個 bundled 插件都已就位，且**版本為清單所定**」 (`REQ-F-F1-1`). Five of twelve members are outside it, and `A14` — filed to close exactly this — landed without the model following.

**Impact.** A regression to the pre-`A14` behaviour (own members exempt, sentinel in the manifest) is invisible: the app would start with `uniterra-cli@9.9.9` and F1 would report 12/12. `RT1` demonstrated that with the injected old check.

**Repair.** Drop the `origin === 'own'` skip from the term, add the `own-unpinned` machine class (`set.version` can already place it), and delete the false `U5`/`U8` reasons. Owned by `V01`/`V03`; `RT1`'s patch does this and reddens D13–D16 under the injected check while staying green on the real product.

### R-F6 · `A13`'s accepted residual names an owner that does not exist: the "T04 client check"

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | plan |
| Task | `T04` (named owner), `V03`/`V07` (the cells it excuses) |
| Requirement | `REQ-F-F7-1`, `REQ-F-F7-2` and the presentation half of `REQ-F-F3-4` |
| Severity | high |
| Confidence | confirmed |

**What it is.** `AMENDMENTS.md:152` downgrades the popup's rendering to 「渲染本身由 `T04` 的 client 檢查承擔，不進流程模型」, and `F7.md`'s `U3`/`U4`/`U5` repeat it. No such check exists: `find packages -type f \( -name '*test*' -o -name '*spec*' \)` returns only vendored skill content, and T04's contract has no test step (`Owned files` is `packages/uniterra-plugin-manager/**`, all seven steps are product steps).

**Why it violates the PRD.** 「管理器對我方帶來的那一類不呈現任何移除或關閉的操作」 (`REQ-F-F7-2`) is a sentence about what is **rendered**. Nothing in the delivery asserts it.

**Impact.** The residual is unowned, not deferred. With R-F4 also in place, `REQ-F-F1-2` and `REQ-F-F7-2` together have zero functioning oracles: the bench cannot see `controls`, the model drops them, and the check that was supposed to see them was never written.

**Repair.** Either write the client assertion T04 was credited with (the manager's page model already computes `controls`; a DOM-free assertion on `client.js`'s render function would do) or re-word `A13` to say the residual is unowned and name what would close it. Owned by `T04` + an amendment; not "done" by adding a note.

### R-F7 · F5's `k = 1` rests on declaring a variable dimension a constant, and the product changes it

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V05` |
| Requirement | `REQ-F-F5-1` |
| Severity | high |
| Confidence | confirmed |

**What it is.** `F5.md` §4.2 justifies `k = 1` because 「本流程只有**一個因子**：殼層交下來的內層命令列」 and §4.3 declares 「機器集合：單一類…是常數，不是維度」. The same pair `(profile: uniterra, args: ["desktop"])` yields two different observations depending on a dimension the model holds constant:

```
no checkout          → outcome failed, exitCode 1, "no checkout carrying scripts/build-vendored-dsh.mjs …"
checkout, build exit 7 → outcome failed, exitCode 7, "the desktop build failed (exit 7) …"
```

So D3/D4's expected observation is a function of (word, checkout-class), and the model's own `U5` names the checkout as the reason the verb refuses. `§4.2`'s other claim, 「每一列只斷言一個詞」, is false at the table level too: D1 holds two terms.

**Why it violates the PRD.** `V05`'s budget clause: 「宣告 `k = 1`…不得提高」 and the reviewer's check 1 — the longest conjunct must equal the declared `k`. The claim `4 / 4 格走過` is bounded, not complete.

**Impact.** The model is sound on one point of a variable the product varies. A future change that moves the build failure earlier (or makes the verb build where it now refuses) would be sampled by no cell; F6 owns the other point, and nothing owns the boundary between them.

**Repair.** Either declare `checkout` a dimension and raise `k` to 2, or weaken D3/D4's expectation to the terms that hold on both machines (the word reached the verb). Owned by `V05`; the second is smaller and keeps `k = 1` true.

### R-F8 · The F7 model never executes the manager's entry; the bench performs the user's removal itself

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `V07` |
| Requirement | `REQ-F-F7-1` |
| Severity | medium |
| Confidence | confirmed |

**What it is.** `F7.harness.mjs:52-55` imports `decisions.js`, `profile.js`, `view.js` — never `src/index.js`, T04's declared seam (which holds `decide()`, `readView` and the two routes). `testing/bench/lib/machine.mjs:205-211` performs the removal itself (`removeMember`, delete the dependency, deselect). A `decide()` whose remove is a no-op leaves the suite green at 9/9 cells. The keep side is better: the bench calls the manager's own `writeAnswer`.

**Why it violates the PRD.** 「使用者對自己裝的執行移除 → 該插件消失」 (`REQ-F-F7-1` 正常路徑) is a sentence about the manager's action; the oracle substitutes the bench's.

**Impact.** The manager's one mutating route has no caller in any test. A broken `decide()` reaches the user with F7 green.

**Repair.** The bench needs a caller for the manager's disposition route (an HTTP or service-level sample), or F7 must declare the cell untested with the reason. Owned by `T07` + `V07`.

### R-F9 · Three false premises are replicated across four models, each fixed by a commit the models never absorbed

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | plan |
| Task | `V01`, `V03`, `V07` |
| Requirement | `hollow` (the untested cell's stated reason) |
| Severity | medium |
| Confidence | confirmed |

**What it is.** Each row below is an *untested* cell — legitimate — whose stated reason the tree contradicts:

| premise in the model | carried by | true today |
| --- | --- | --- |
| own members are exempt from version comparison; the manifest writes `0.0.0-workspace` | `F1` U5, `F3` U8 | `A14`: manifest writes `0.0.0`; `startup-check.js:243-254` compares |
| the bench's `keep` writes nothing | `F3` D3/U3, `F7` U6 | `A18`/`b905a9eb`: bench writes through the manager's `writeAnswer` and reads it back |
| the sync does not delete a dropped member's package directory | `F3` D1/U7 | `49b8a0bb`: `removeDroppedPackages` `rmSync`s it (`build-bundled.mjs:664-683`, called `:773`) |

**Why it violates the PRD.** A model is the oracle for a requirement; its stated reason for not observing part of that requirement is part of the oracle's claim. Three of them are false.

**Impact.** Three cells that *are* now observable stay unobserved, and the false reasons will be copied into the next round's models. The pattern is a process one: `A14`, `A18` and `49b8a0bb` each changed the tree *after* the model that described it was recorded, and nothing in the plan required a re-read.

**Repair.** Re-read the three models against the three commits and correct the reasons (not just the prose: `F3` can now assert the kept answer and the directory removal). Owned by `V01`/`V03`/`V07`; see R-F12 for the cells this unlocks.

### R-F10 · Two `k` declarations do not govern their own arrays

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V01`, `V05` |
| Requirement | `REQ-F-F1-1` / `REQ-F-F5-1` (the budget clause of each `V` task) |
| Severity | medium |
| Confidence | confirmed |

**What it is.** `F1.harness.mjs`'s `coveringArray()` (`:499-517`) computes `pairsOf(...)` and never reads `k` — running with `k = 3` generates byte-identical rows. `F5.harness.mjs`'s `judgeDecision()` (`:457-468`) iterates the terms' checks and never reads `decision.expect`, so flipping `D1.expect.kind` from `terminal` to `verb` leaves the run green at 8/8 with a generated row that declares the opposite of what happened.

**Why it violates the PRD.** The `V` tasks' budget clauses make `k` load-bearing (「不得降低 `k`」). A declared strength that cannot change the array is a label, and a table field the judge ignores is a second copy of the expectation with no owner — the failure mode the review method calls 認證空氣.

**Impact.** A model edited to be stricter (or looser) produces the same suite. `F5`'s `expect.kind` mismatch is silent; `F1`'s `k` cannot be raised.

**Repair.** `F1`: derive `k` from the array generator (or assert the array is strength-`k`). `F5`: make `judgeDecision` check that the decision's declared `expect.kind` matches what its terms judge — `RT5`'s patch does this and reddens the mutation while staying green on the model.

### R-F11 · Four models carry rows whose expected class is transcribed from the implementation rather than the PRD

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | plan |
| Task | `V01`, `V02`, `V03`, `V04` |
| Requirement | missing (the transcription's source) |
| Severity | medium |
| Confidence | confirmed |

**What it is.** The clearest single instance: `F4.md:105`'s term `every-deviation-listed` cites 「`startup-check.js:237-239`」 as its clause, and `RT4` showed that a refusal which still refuses correctly but names only the first failure reddens 13 rows — i.e. the row asserts the implementation's message shape, not the PRD's refusal class. Others: `F1`'s `D3` and `D9`–`D12` (a member removed from the selection, or a version mismatch, → refuse) have no PRD trigger sentence; `F2`'s `M1` (market load failure) is stated only in §8; `F3`'s `compatible × keep` is vacuous because §3's keep row presupposes a disabled plugin.

**Why it violates the PRD.** The method's one irreducible risk: 「a table generated from the code is a self-certification」. The PRD's only 校驗不通過 triggers are 「bundled 缺失」 and 「宣告依賴不合」 (§4 F4).

**Impact.** These rows pin the current implementation. A reasonable future refusal that names one failure instead of six breaks four models — and the repair will look like a test update rather than a product change.

**Repair.** Re-derive each row's expected class from a PRD sentence or record it as an implementation choice in the model's `U` table. Owned by the four `V` tasks.

### R-F12 · Cells declared untestable where the bench can express them

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V03` (five cells), `V06` (one cross) |
| Requirement | `REQ-F-F3-1`, `REQ-F-F6-2` |
| Severity | medium |
| Confidence | confirmed |

**What it is.** `F3`'s run reports `cellsReached 22 of 27`, and the plan's `RUN.md:136` records it as 「24 of 27」 — the 24 is the sample count. The five unreached cells are recorded as instrument limits, but three of them (`compatible × remove` on two shapes) are reachable: `RT3` built one through the bench (`writes: ["node_modules/acme-notes", "dependencies.acme-notes", "dsh.profile.bundles"]`, boot C `userRow: "absent"`). `F6`'s `D3` is walked only on the machine with no pre-existing record, so the cross that R-F1 lives on — `artifacts-gone × build-failed` — is absent although the bench's four checkout fields are independent.

**Why it violates the PRD.** `REQ-F-F3-1`'s 「在啟動前消失」 half and `REQ-F-F6-2`'s 必須永不發生 are exactly these cells.

**Impact.** Two requirements' most interesting states are outside their models, and one of them concealed R-F1 through a whole verification round.

**Repair.** Add the cells. Owned by `V03`/`V06`; `RT3` and `RT6` both demonstrate that the instrument suffices.

### R-F13 · The F4 model still records a defect that has been fixed, and cites the seam it no longer has

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V04` |
| Requirement | `REQ-F-F4-1` |
| Severity | medium |
| Confidence | confirmed |

**What it is.** `F4.md:16` records 「PTEST 13 列中 1 列紅；NTEST 10 列中 2 列紅；4 格紅；一個生產缺陷」, `:159` says 「`D17`–`D20` 四格是紅的」, `:209` says 「16 格 pass，4 格 fail」, and `:388` says the invariant 「帶著不齊備的 bundled 進入已啟動狀態」 **不成立**. Today's run is 20/20 pass, exit 0. The `D1` seam cited at `:379` (`startup-check.js:206-212`) is now the `member-not-a-bundle` branch; the patch-file refusal `A20` added is at `:230`.

**Why it violates the PRD.** `V04`'s report format requires the model to record the cells walked and the failing rows; the oracle in the tree asserts the rule is broken where it holds.

**Impact.** A reader of the model alone — which is what T03/V04 name as the oracle — is told to fix a live defect that is already fixed, and that the requirement fails when it passes. `RUN.md:151-152` says the opposite, so the ledger and the model contradict each other.

**Repair.** Re-record the run in `F4.md` and re-point the seam. Owned by `V04`.

### R-F14 · Arrays carry less than their own labels claim

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V01`, `V03`, `V05` |
| Requirement | `REQ-F-F1-1` / `REQ-F-F3-*` / `REQ-F-F5-1` (model construction) |
| Severity | low |
| Confidence | confirmed |

**What it is.** `F1`: four declared cells (`D3`, `D8`, `D10`, `D11`) appear in neither array — they are judged only by the separate `cells` block, so `12 / 12 格走過` and "the arrays carry 8 of 12" are both true of different instruments; PTEST rows 1–5 are five identical D1 judgements; NTEST row 1 lists `started` as negated while its decision expects a start. `F5`: the NTEST negation constraint is `if (invocation.id === 'bare')` (`:558`), a hard-coded id rather than the stated predicate 「期望是拒絕，或機器帶偏差」, so `bare-with-rest` stays in NTEST although it is a passing start. `F3`: 6 of 12 PTEST rows negate only 10 of 11 terms, and one `alsoHeld` pair sits at different machines.

**Why it violates the PRD.** The `V` task files' array rules (「每個詞一列，其餘詞取反」) and the review method's array-reconciliation check.

**Impact.** No claim is lost — the extra `cells` block judges the missing ones — but "the arrays are strength-`k`" is not true, and a future reader will trust the arrays.

**Repair.** Correct the generator or the labels. Owned by the three `V` tasks; low because the cells are still judged.

### R-F15 · Two flow budgets equal the model's own size, so adding a machine silently turns cells untested with exit 0

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V01`, `V06` |
| Requirement | `REQ-F-F1-1` / `REQ-F-F6-1` (budget clause) |
| Severity | low |
| Confidence | confirmed |

**What it is.** `F1.harness.mjs:60` declares `maxSamples: 6` — exactly the as-found machine count. `RT1` added the `own-unpinned` machine class and the run reported `12 / 16 格走過` with D13–D16 `untested` and **exit 0**. `F6`'s `maxSamples`/`modelMachines` had the same shape at 9.

**Why it violates the PRD.** 「每流程執行時間上限寫在 harness 檔裡」 — a ceiling, not an equality.

**Impact.** A model that grows loses coverage silently and still exits 0; the failure looks like a scope decision.

**Repair.** Raise the ceiling above the model size, or make an `untested` cell that the bench can sample a failure. Owned by `V01`/`V06`.

### R-F16 · A "did not rebuild" claim inferred from the verb's own message, not from the build entry

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | integration |
| Task | `V06` |
| Requirement | `REQ-F-F6-1` |
| Severity | medium |
| Confidence | confirmed |

**What it is.** The already-built rows assert absence of `building it from this checkout first` and presence of 「is present; launching it without a build」 — both the verb's own lines. The stand-in build entry prints `uniterra-desktop-build: …` into the same stdout, and no judge reads it. A verb mutated to spawn the build entry in the `state.built` branch while printing none of its own build lines passes all four judges; `RT6` demonstrated it.

**Why it violates the PRD.** 「已建置過再次執行（不重建，直接啟動）」 (§4 F6 邊界行為). The model certifies a claim from the product's self-report rather than from the event.

**Impact.** A silent rebuild — the expensive case — is invisible. `RT6` strengthened the four judges to assert the build entry's own line is absent; red on the mutant, green on the pristine verb.

**Repair.** Keep that strengthening. Owned by `V06`.

### R-F17 · The bench does not enforce its declared budget, and declares a second one outside it

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `T07` |
| Requirement | `REQ-A-C-3` (T07's own Budget clause) |
| Severity | medium |
| Confidence | confirmed |

**What it is.** `index.mjs:164-171` computes `remaining` and refuses only *before* a boot; `lib/boot.mjs:110` passes `timeout: 60000` to the compose pre-flight, outside `limits` and unavoidable through `options`. A sample that hangs in compose returns a **result** after 74 s against a declared 45 s budget (`RT8`'s probe), where the contract says 「超過即中止並回報，不重試」. `index.mjs:75` claims the budget is "written here at the entry point and nowhere else".

**Why it violates the PRD.** `T07`'s Budget clause, and the bench's own README promise that a sample that cannot be taken is a fault rather than a record.

**Impact.** A slow machine yields results that look complete; the timing claim every flow's ceiling rests on is not enforced.

**Repair.** Pass the deadline into `bootProfile` and bound both compose calls by the remaining budget; throw `budget-exhausted` when it is used up. Owned by `T07`.

### R-F18 · The bench reports a removal of a plugin the machine does not carry

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `T07` |
| Requirement | `REQ-A-C-3` (the `userAction` contract) |
| Severity | medium |
| Confidence | confirmed |

**What it is.** `lib/machine.mjs:205-211` calls `removeMember`, deletes the dependency and deselects — with no existence test — then unconditionally reports `writes: ['node_modules/<bundle>', 'dependencies.<bundle>', 'dsh.profile.bundles']`. `takeSample({ userAction: { bundle: 'never-installed', do: 'remove' } })` returns those three writes and runs a boot C. The `keep` branch by contrast returns `nothing-to-answer` when there is nothing to answer. The product's own manager refuses with `unknown-plugin` (`src/index.js:134`).

**Why it violates the PRD.** `T07` §Refusal: a sample's own failure must be distinguishable from a business failure, and the bench must not 「猜」.

**Impact.** A model that samples "remove something absent" records a removal that did not happen — the fabricated plausible record the bench exists to prevent.

**Repair.** Report `writes: []` and `answer.kind: 'nothing-to-remove'` when neither the package nor the dependency is present. Owned by `T07`.

### R-F19 · The bench reports a successful desktop launch as a failed start

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `T07` |
| Requirement | `REQ-A-C-3` (the result's start field) |
| Severity | low |
| Confidence | confirmed |

**What it is.** `lib/boot.mjs:249` is `const outcome = ready ? 'started' : 'failed'`, so the desktop verb — which launches and then exits 0 without the tree becoming ready — is reported `failed`, with `failure.message` set to pnpm's own line (`$ node desktop-launch.mjs`). `F6` documents a workaround for it, which is why it stayed invisible.

**Why it violates the PRD.** The README defines `failed` as "the launcher exited before ready" and `failure` as "the application's own last diagnostic"; for a successful launch both fields are wrong.

**Impact.** Every caller that reads `boots[].outcome` — the documented field — misreads a launch as a business failure. `F6` compensates with a bespoke reading of stdout.

**Repair.** Distinguish "exited 0 after a launch" from "failed to start". Owned by `T07`.

### R-F20 · The F2 model routed around the bench's own result and kept documenting the gap it had closed

| Field | Value |
| --- | --- |
| Axis | functional |
| Layer | intra-module |
| Task | `V02` |
| Requirement | `missing` (instrument hygiene, `A18`) |
| Severity | low |
| Confidence | confirmed |

**What it is.** `F2.harness.mjs` took every sample with `keep: true` and re-read the retained home because the bench did not return `dependencies`/`dsh.profile.bundles`; `A18` fixed the bench in `b905a9eb`, after `V02` was recorded, and `F2.md:60-62` still declares the gap. `RT2` rewired it to `boots.at(-1).installed` with identical results (14 passed, 2 untested).

**Why it violates the PRD.** `REQ-A-C-3`'s premise — one bench, no per-flow workarounds.

**Impact.** Two harnesses (F2, F7) each carried a private bypass with its own discard discipline; both are now unnecessary.

**Repair.** `RT2`'s rewire, plus the same for `F7` if it retains its own read. Owned by `V02`.

### R-A1 · The `REQ-A-C-3` check does not measure the rule: six hand-written violation shapes pass

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | intra-module |
| Task | `V10` |
| Requirement | `REQ-A-C-3` |
| Severity | high |
| Confidence | confirmed |
| Clause | 「每個流程模型的取樣都經由同一個測試台，沒有任何流程自行搭建 fixture」 (`REQ-A-C-3`) |

**What it is.** `scripts/check-bench-monopoly.mjs` classifies a call by a substring regex on the **source text of its first argument**, and matches fixture-building calls by **exported name**. I appended this to `testing/flows/F5.harness.mjs` — its own scratch root, its own `profiles/uniterra` directory, its own `dsh-profile.json` — and ran the check:

```
$ /opt/homebrew/bin/node scripts/check-bench-monopoly.mjs
  ok    testing/flows/F5.harness.mjs  821 lines  takeSample calls: 1  accepted: non-machine writes x5
[bench-monopoly] violations: 0 in 0 file(s)
[bench-monopoly] RESULT: PASS            exit 0
```

Three fixture-building calls, in the file, reported as "accepted". `RT11` added five more: an import alias (`mkdtempSync as makeTemp`) defeats every call-name detector; `process.getBuiltinModule('node:child_process')` + `child.spawn(...)` is invisible because the process pattern excludes a receiver; importing `testing/bench/lib/*` directly and calling `takeSample` once passes; a fabricated machine pointing at the developer's real home is counted as `machine reads x2`; and removing `F5.harness.mjs` + `F5.md` while adding `F8.harness.mjs` meets the seven-count threshold with `F5` unread.

**Why it violates the PRD.** `REQ-A-C-3`'s 違規樣貌 names exactly what I did — 「自己捏造插件集合」 — and the check answers PASS. The `accepted:` line is a set of token counts, not a comparison: nothing resolves a write destination or a machine's provenance.

**Impact.** The plan's whole assurance that the seven models share one bench is a name-matching filter that a two-line change defeats. The delivery genuinely does share one bench — I verified the seven harnesses sample through `takeSample` — so no `REQ-A` is violated *in the code*; what fails is the mechanism, and the plan's acceptance of it.

**Repair.** Resolve destinations instead of matching text (a write must land under `testing/generated`; a scratch root must be the one `takeSample` returned), expand detector names through their import aliases, and require the seven identities rather than a count. Owned by `V10`; `RT11` wrote five minimal patches that make the six shapes red while the tree stays green.

### R-A2 · The `REQ-A-C-2` check does not measure the rule: five hand-written violation shapes pass

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | intra-module |
| Task | `V09` |
| Requirement | `REQ-A-C-2` |
| Severity | high |
| Confidence | confirmed |
| Clause | 「啟動殼層只做「同步 bundled 列」與「轉交一個 profile」兩件事，不自行啟動應用程式」 (`REQ-A-C-2`) |

**What it is.** Two reproductions of mine, each a single line in `bin/uniterra`:

```
command node "$root/packages/uniterra-cli/src/main.mjs"   → ok … no application launch   exit 0
  '') exec dsh --profile="$1" ;;                          → ok … one handover            exit 0
  '') exec dsh --profile "$1" ;;                          → FAIL 1 violation             exit 1
```

The first is a real launch, executed before the handover, reported as 「tolerated 12 shell-state, self-location and refusal commands」 — because `command` is in the plumbing set and the check never looks at its inner command. The second and third are the **same target**; only the `=` spelling escapes, and `dsh` accepts it (`dsh --profile=nope` → `profile "nope" does not exist`). `RT10` adds three more: `trap 'node …' EXIT` passes, a sync moved after `esac` (never reached) passes as "one bundled sync", and repointing `package.json`'s `bin` to a launching copy leaves the check green because its path is hard-coded.

**Why it violates the PRD.** `REQ-A-C-2`'s 違規樣貌 is 「腳本裡出現啟動應用程式本身的行（直接呼叫 node、npx、electron 去跑產品），或出現第三件事」. `command node …` is both.

**Impact.** The rule the shell's whole design serves — two things, no launch — is decided by a token list and an exact-string `--profile` match. The delivered shell is correct; the proof of it is thin enough that a launch can be added without a red.

**Repair.** Judge the inner command of `command`/`builtin`, parse `trap` actions, accept `--profile=<name>`, require the declared `bin` to equal the file read, and require the sync to precede every handover. Owned by `V09`; `RT10` has all five patches and they keep the delivered shell green.

### R-A3 · The `REQ-A-C-1` check leaves five path classes unmeasured; one of them I reproduced

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | integration |
| Task | `V08` |
| Requirement | `REQ-A-C-1` |
| Severity | high |
| Confidence | confirmed |
| Clause | 「上游 harness 樹與其上游 archive 的差異，只有我方帳本記錄的那幾項」; Scope 「`vendor/dsh-harness/` 全部檔案，除帳本列出的例外」 (`REQ-A-C-1`) |

**What it is.** I retargeted a vendored symlink and ran the audit:

```
$ ln -sfn README.md vendor/dsh-harness/CLAUDE.md     # was -> AGENTS.md
$ /opt/homebrew/bin/node scripts/check-vendor-audit.mjs
  read 1:   rsync -rlcni --delete … exactly the 2 recorded differences
  [exit 0]
```

`rsync -c` does not compare the **target** of a symlink that already exists in the destination on this platform's `openrsync`; the ledger's claim that `-l` compares symlink targets is false for the repo's own rsync. Eleven of the tree's thirteen relative symlinks are unguarded for retargeting, and `CLAUDE.md` is the one that decides which agent instructions load. `RT9` added five more silent classes: an added `AGENTS.md` at an upstream-absent path (`python/AGENTS.md`) because read 2 only enumerates the archive's thirty; a mode-only change (`chmod 755 Makefile`); a `package.json` reformat or duplicate key that parses to the same JSON; a file under an `--exclude`d directory (`node_modules`); and a third exception added to the ledger's divergence **table** rather than its fenced block.

**Why it violates the PRD.** `REQ-A-C-1`'s Scope is every file under `vendor/dsh-harness/` except the ledger's exceptions. Four of these are inside that scope.

**Impact.** The rule that the vendored tree is untouched is the plan's most load-bearing architectural claim — every other task builds on it. It holds today (the audit is green and no upstream source refers to `uniterra`), but five classes of change can be made without a red, and one of them changes which instructions an agent reads.

**Repair.** Compare symlink targets explicitly (or pin the rsync implementation), bind the study-file globs to a measured set, add a mode check, count the ledger's table rows as well as the block, and decide whether `node_modules`/`.dsh-build` are inside the rule. Owned by `V08`.

### R-A4 · The generator's own account of the market exclusion denies the derivation it performs

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | intra-module |
| Task | `T02` |
| Requirement | `REQ-A-J-1` |
| Severity | high |
| Confidence | confirmed |
| Clause | 「bundled 的成員與版本只有一個權威宣告處，市場排除與打包寫入都由它派生」 (`REQ-A-J-1`) |

**What it is.** `scripts/build-bundled.mjs:17-25` says 「a bundled member must never be one [a dependency]」; `:494-496` writes every `origin === 'third-party'` member into `dependencies`, and the shipped profile carries six of them. The derivation is correct and single-sourced — the manifest is the only input to `planProfile`, the check, the installer, the manager and the bench (RC1 verified all four fields of both profiles against it) — but the sentence that states *what the derivation is* is false.

**Why it violates the PRD.** `REQ-A-J-1` makes the manifest the one authority the market exclusion and the build write both derive from. A reader who trusts the comment will "fix" the generator to match it, deleting the six entries pnpm needs for a first install and breaking `REQ-F-F1-1` and `REQ-F-F4-1`.

**Impact.** The next maintainer is pointed at the wrong repair. This is the code-side twin of R-F2's contradiction: the same six members, denied by the comment and required by the install.

**Repair.** Replace the comment with the real rule — 「exactly the third-party members are dependencies, because that is the only list the market's Installed tab renders and pnpm needs them installed」 — and decide R-F2 before the comment becomes an instruction. Owned by `T02`.

### R-A5 · The delivered orientation documents deny the structure the PRD declares

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | integration |
| Task | none |
| Requirement | missing |
| Severity | high |
| Confidence | confirmed |
| Clause | 「模組邊界與職責：啟動殼層…profile 定義…我方插件…打包清單…」 (PRD §5) |

**What it is.** `AGENTS.md:5,14` and `README.md:5,13` say the workspace 「currently holds no product packages」 and that `packages/*` is 「(none yet)」. The tree holds five packages, `bin/uniterra`, two profiles and a manifest. `AGENTS.md` is the file every agent is told to read first, and it is the one supplied to this review session.

**Why it violates the PRD.** §5 declares the three layers as this round's delivered shape; the document that orients every reader says they do not exist.

**Impact.** The next round reads a false map before it reads the code — and this review's own brief carried that text. It would send a reader looking for a structure that is already there, or worse, let them add a second one.

**Repair.** Rewrite the Layout table and the "What this repository is" paragraph to the delivered tree, in the same change that closes R-A4. Owned by nothing in the register — which is itself the defect; a task must own it.

### R-A6 · The one installed-plugin list has no rendering on the terminal entry — **refuted**

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | integration |
| Task | `T04` |
| Requirement | missing |
| Severity | high |
| Confidence | **refuted** |
| Clause | 「本專案對外只有兩個動詞與一個已安裝插件清單；其餘全部是內部」 (§5) |

**What it is.** The manager's page is a web client (`dsh.client.platform: "web"`, `packages/uniterra-plugin-manager/package.json:26-28`) and registers its routes only under `ctx.inject(['webServer'])` (`src/index.js:183`). The review's suspicion was that the `webserver` row comes only from `@deepseek-ai/dsh-web-app`, which `profiles/desktop/package.json` selects and `profiles/uniterra/package.json` does not — leaving the installed list desktop-only.

**Refuted by the experiment the review named.** A scratch home was installed (`scripts/install-uniterra.mjs --home …`) and the terminal profile composed:

```
$ DSH_HOME=<scratch> dsh --profile uniterra --dump-config | grep -n webserver
583:- id: dsh-tui-webserver
584:  name: '@deepseek-ai/dsh-host-webserver'

$ … | grep -n uniterra-plugin-manager
466:# == uniterra-plugin-manager
467:- id: uniterra-plugin-manager
468:  name: uniterra-plugin-manager
```

The third-party TUI bundle injects a `@deepseek-ai/dsh-host-webserver` row into the terminal profile, and the manager row is composed beside it with `disabled: !!js '!ctx.get(''profileContext'')'`. So the manager's `webServer` gate can be satisfied on the `uniterra` verb, and the installed list is **not** desktop-only. Judged from composition, not from an HTTP request: the review did not boot the terminal profile and `GET /uniterra/plugin-manager`, because the TUI takes the terminal. That is a weaker proof than a request, and it is enough to retire the finding rather than the risk.

**Why it would have violated the PRD.** §5 names the list as one of the project's three public surfaces; §8 gives it a row in the 對外介面 table with no profile qualification.

**Impact now.** None established. The residual worth keeping is only that the page is served by the TUI bundle's own webserver, so its availability depends on a third-party bundle's row — a dependency worth a line in §8's 出錯時 column, not a finding.

**Repair.** None required. If the next round wants the strong form, boot the terminal profile and issue the request.

### R-A7 · The old profile name survives the `A12` rename in a delivered README and in the register

| Field | Value |
| --- | --- |
| Axis | architectural |
| Layer | cross-module |
| Task | `T05` (`TASKS.md` for the register side) |
| Requirement | missing |
| Severity | low |
| Confidence | confirmed |
| Clause | 「profile 定義：一組插件的組合，兩個入口各一個」 (§5) |

**What it is.** `packages/uniterra-cli/README.md:9` says 「`uniterra-desktop` does not mount it」 — a profile that does not exist; the two are `uniterra` and `desktop`. `TASKS.md:121` still lists `profiles/uniterra-desktop/package.json` as T02's owned output.

**Why it violates the PRD.** The profile set is two named profiles; two documents name a third.

**Impact.** `RUN.md:110,140` already records it as a known doc defect. It survived because no task owned the README after the rename, which is the same ownership hole as R-F6.

**Repair.** Fix both; give the README an owner.

## Unproven

| Id | Risk | What would prove it |
| --- | --- | --- |
| `R-F2` | The market's Installed tab renders a remove control for the six third-party bundled members. | Render the market against a real home (or grep `dshmarket`'s client for the uninstall route on the Installed page) and observe the control. |
| `R-A6` | **Refuted** — the terminal profile does compose a `webServer` (the TUI bundle's `@deepseek-ai/dsh-host-webserver` row) beside the manager row, so the installed list is not desktop-only. See `R-A6`. | — |
| `R-F13` | The F4 model's recorded red may have been correct when written and is stale only now. | `git log -- testing/flows/F4.md` shows one commit (`1b7716f7`), before the `A20` fix (`757aae77`) — already checked; the risk is only whether anything else in the file is stale the same way. |
| `R-RT2-4` | A duplicate install that leaves a duplicate selection bricks the next start. | Install a plugin twice on a machine through the real market; the installer refuses `"dsh.profile.bundles" names … twice`. `dsh`'s own reconcile dedupes (`profile-plugins.ts:118`), so the state may be unreachable. |
| `R-RT10-1` | `command`/`builtin`/`trap` are also how a legitimate future helper would be written, so tightening them may false-positive. | Write the helper's shape as a sample and run the patched check against it. |

## Plan defects

| # | Defect | Where | Consequence |
| --- | --- | --- | --- |
| P1 | `REQ-F-F1-2` (no removal entry for bundled, any UI) and `REQ-F-F2-1` (third-party bundled **may** be removable) cannot both hold. `A15` resolved the conflict by rewriting the requirement to match observed behaviour. | `PRD.md:74`, `:154`, `:275`, `:285`; `AMENDMENTS.md` A12, A15 | The plan records a live `REQ-F` violation as 「已知且接受的殘餘」 and no longer has a requirement that forbids it. `R-F2`. |
| P2 | `A13`'s accepted residual names an owner that was never built. | `AMENDMENTS.md:152`; `T04`'s contract | Two requirements' presentation halves have no oracle, and the scope reduction reads as deferred. `R-F6`. |
| P3 | No requirement covers `T01`'s word→argv mapping. F5 sits below it; V09's rule is about shape, not mapping. | `PRD.md` §4 F5, §6.1 | A shell that boots the desktop verb from a bare `uniterra` passes everything. `R-F3`. |
| P4 | No task required re-reading a model after an amendment that changed the code it describes (`A14`, `A18`, `49b8a0bb`). | `TASKS.md` §2 DAG; the three `V` tasks | Three false premises persist in four models. `R-F9`. |
| P5 | The plan never required the A-class negative control to be recorded, though `pdd-decompose`'s method asks for it. | every `V01`–`V07`; `TASKS.md:178` records deliberate reds for C only | Six of seven models had no evidence that a mutated table would redden the suite until this review produced it. All seven bit, so nothing was lost — this round. |
| P6 | The two `REQ-A-J` walks live only inside construction-task *reports*, and no report files exist in the plan tree. | `TASKS.md:180`; `tasks/` holds contracts only | A `REQ-A-J`'s only acceptance is a walk nobody kept; this review performed the two walks itself (`RC1`). |
| P7 | Register and task-file drift: `profiles/uniterra-desktop` vs `desktop`; `src/index.ts` vs `.js` in five rows; `Covers: T06` for a retired task; `T01` carries two `Status` rows; `T09`'s Purpose names `uniterra-desktop`. | `TASKS.md:121-124,129-134`; `T02-manifest.md:42`; `T01-shell.md:11,16`; `T09-installer.md:23` | A reader of the index cannot reconcile it with the delivery without running `ls`. |
| P8 | Every C check was accepted on a deliberate red that covered one shape; nothing required it to be probed against the shapes its 違規樣貌 names. | `TASKS.md:174,178`; `V08`/`V09`/`V10` step 4 | All three checks pass hand-written violations of exactly the named shape. `R-A1`, `R-A2`, `R-A3`. |

## Unreviewed scope

- **The rendered popup and the manager page** (`A13` row 1, `V03`/`V07` U3–U5): the bench renders no window; `R-F6` reports that the check credited with it does not exist. Not observable here at all.
- **A real Electron build and a real window** (`V06` U6/U7): the build is a controllable stand-in; `R-F1` is the part of that branch that *is* observable and is broken.
- **A replacement `manifests/bundled.json`** (`V03` U2, `A13` row 3): the manifest belongs to the checkout; no sample carries another.
- **The real third-party packages on the market** (`V02`, `A13` row 4): synthetic stand-ins; `dshmarket` is not vendored.
- **The content-changed branch of `REQ-F-F4-1`** (`PRD` §10, still Open): recorded `unsupported`; `V04` U1.
- **The `desktop` profile through the CLI**: the launcher reserves the name (`profile "desktop" is managed exclusively by the Electron application`), so no flow can boot it. `F6` judges it structurally only.
- **`REQ-F-F2-1`'s market rendering**, `R-A6`'s web surface, and `R-RT2-4`'s duplicate-install reachability: named in Unproven with the experiment that would settle each.
- **The vendored tree's authenticity against GitHub**: the audit trusts the ledger's SHA-256 by the task file's own instruction; a consistently doctored ledger would audit a different archive. Recorded by `RT9` as a design boundary, not a defect.

## Closure

The verdict above describes `2656cc2e`. The fix round that followed is `1f1d7b88` plus the commit carrying this section. Every finding is closed, decided, refuted or listed as still open — none is dropped silently.

### Closed by a fix

Verified on the merged tree: `F1` 16/16 cells · `F2` 14 passed 2 untested · `F3` 24/27 · `F4` 20/20 · `F5` 8/8 · `F6` 6/6 · `F7` 9/9 · all three C checks · the client test 2/2.

| Finding | What changed | What shows it held |
| --- | --- | --- |
| `R-F1` | every build-failure branch in `desktop.js` deletes the record before returning, so `judgeBuildState` cannot answer `built: true` for a build that did not succeed | the torn-build sample now prints 「no completed desktop build is recorded …; building it from this checkout first」 and does not launch; `F6`'s `not-built/artifacts-gone/build-failed` row is green after and red on revert |
| `R-F3` | the bench gains `launch: 'profile' | 'shell'`, which spawns `bin/uniterra`; `F5` adds D5–D8 for the shell and `k` rises to 2 because `launch` is a real factor | the review's own mutation — a bare `uniterra` handing over the desktop verb — now reddens `D5` with four discriminating problems, and the restored shell is green |
| `R-F4` | `F1` asserts the manager's page model (`view.js`'s `rowOf`) **and** the record half; `rowOf`, not the record, decides `controls` | two separate red legs: record rows given `controls: ['remove']`, and `rowOf`'s bundled branch returning `['remove']` |
| `R-F5` | the `origin === 'own'` skip is gone; `own-unpinned` machines and D13–D16 added; the false `U5`/`U8` reasons deleted | with the pre-`A14` exemption injected, exactly D13–D16 redden; F1 is 16/16 on the real product |
| `R-F6` | `packages/uniterra-plugin-manager/client/client.test.mjs` — the assertion `A13` credited T04 with | red when a bundled row is given `['remove']`, green on the tree, no DOM library |
| `R-F7` | `F5`'s D3/D4 expectation weakened to the terms true on both checkout halves; the held dimension is documented and `V06` owns the other half | the two-machine probe that exposed it is now inside what the row admits |
| `R-F8` | the bench routes a remove through the plugin manager's own `decide()`/`removeBundle`, reporting `via` | `F7` asserts `via: 'manager'` **and** the three removal writes — red on a no-op `decide`, red on the bench fallback, because `via` alone was insufficient |
| `R-F9` | the three false premises retired: own-version comparison (`F1`, `F3`), the bench's `keep` writes nothing (`F3`, `F7`), the sync leaves the package directory (`F3`) | each corrected reason now has the assertion it was excusing where the cell is observable |
| `R-F10` | `F1`'s covering array takes `k` and verifies every required `k`-tuple; `F5` throws when a decision's declared `expect.kind` is not what its terms judge | raising `F1`'s `k` to 3 changes the array (8 → 14 rows) and `k = 4` throws; `F5` reddens on a one-literal `expect.kind` flip |
| `R-F11` | rows re-derived from the PRD or recorded as implementation choices with a named source (`F1` U9–U11, `F2` U1–U3, `F3` U8, `F7` U9–U11) | no PRD sentence invented; `F4`'s `every-deviation-listed` became `concurrent-deviation-refused`, which the PRD does state |
| `R-F12` | `F3`'s two reachable cells added (22 → 24 of 27) and the rest re-recorded as impossible by the shape, not by the instrument; `F6` gains the `artifacts-gone × build-failed` cross | `F3` reports 24/27 with the three named; the `F6` cross is `R-F1`'s row |
| `R-F13` | `F4` re-recorded: 20/20, no red rows, the `A20` defect marked fixed, the seam re-pointed to `startup-check.js:230` | the recorded numbers equal what the run prints |
| `R-F14` | `F1` PTEST is one row per cell (16), its `term`/`negated`/`held` are read by the judge, NTEST row 1 is a refusal; `F3`'s cross-machine `alsoHeld` claim removed; `F5`'s negation is a predicate, not an id | `F1` 16 rows for 16 cells; `F5` excludes 4 by predicate |
| `R-F15` | `F1` `maxSamples` 12 over 8 machines, `F6` 12 over 10; a model that exceeds the ceiling throws | setting it to 6 makes `F1` exit 1 naming the shortfall |
| `R-F16` | `F6`'s already-built rows assert the build entry's own line is absent | a silent rebuild reddens with the entry's line quoted |
| `R-F17` | the deadline is passed into `bootProfile`; the compose pre-flight is bounded by the remaining budget | a hung compose now ends as `budget-exhausted` at 10 s, not as a result at 74 s |
| `R-F18` | a remove of a plugin the machine does not carry reports `writes: []` and `nothing-to-remove` | probe returns the empty write list |
| `R-F19` | an exit-0 launch is `outcome: 'exited'`, `failure: null` | the desktop samples report `exited`; `F6`'s judges and the README follow |
| `R-F20` | `F2` and `F7` read `boots.at(-1).installed`; `F2` drops `keep: true` entirely | `F2`'s rows are identical before and after; `F7` keeps one named read because `uniterra.bundled` is genuinely absent from the result (see below) |
| `R-A1` | `V10` resolves write destinations instead of matching text, expands detector names through import aliases, detects `getBuiltinModule`/`createRequire`, bans bench-internal imports, and requires the seven identities | the review's own `mkdirSync` + `dsh-profile.json` probe, the alias probe, the `getBuiltinModule` probe, the bench-lib probe and the `F5`-swap probe all redden |
| `R-A2` | `V09` judges the inner command of `command`/`builtin`, parses `trap`, accepts both `--profile` spellings, validates the profile name against `profiles/`, requires the sync to precede every handover, and reads the declared `bin` | six probes redden; the delivered shell stays green |
| `R-A3` | `V08` compares symlink targets, mode bits and `package.json` bytes, binds the study-file class to the measured 391 files, fails on `node_modules` presence, and counts the ledger's divergence table | the review's symlink retarget and five further probes all redden; the untouched tree is green with eight reads |
| `R-A4` | the generator's comment states the rule it implements and warns against "fixing" the code to match the old sentence | comment-only diff, `node --check` green |
| `R-A5` | `AGENTS.md` and `README.md` describe the delivered three layers | this file's own instructions reload from the corrected `AGENTS.md` |
| `R-A7` | `packages/uniterra-cli/README.md` names `desktop`; the register and task files were reconciled in the same round | no `uniterra-desktop` left in the product docs or the register |

### Closed by decision

- **`R-F2`** — the owner ruled on 2026-12-01: keep the behaviour, rewrite the requirement. Recorded as `A23`. `REQ-F-F1-2` now states that our own and in-box members carry no control on any surface we own, and that a third-party member's removal on the market is not durable — the next start restores the declaration and refuses, naming the member and the rebuild route. The PRD's four contradictory sentences, §3's rows, `D3` and the invariant were reconciled to that one reading. The product is unchanged. The rejected alternative — strip the six from `dependencies` and let the installer place them — stays open in `A23`, with its cost.

### Refuted

- **`R-A6`** — the terminal profile does compose a `webServer` (the TUI bundle's `@deepseek-ai/dsh-host-webserver` row) beside the manager row, so the installed list is not desktop-only. See the finding.

### Still open, and why

- **The market's Installed tab still offers removal for the six third-party bundled members.** By `A23` this is the accepted behaviour, with restore-and-refuse as the guarantee. Its rendering remains unobservable here; the requirement no longer claims otherwise.
- **`F3` U7, the on-disk package deletion.** `removeDroppedPackages` does `rmSync` (corrected from a false claim), but a sample's `removed` list is always empty because the manifest cannot change, so this stays a code-read row rather than an assertion.
- **`F7`'s one remaining direct read.** `installed.bundles` is the selection, not the class splitter, and `uniterra.bundled` is genuinely absent from the bench result — so F7 keeps one `readProfileManifest`, named in its §2.1.
- **`F5`'s U2/U7/U8.** A non-flag word that the launcher rewrites to a profile, the shell's own installer failure, and the exact `exec` argv. The bench's shell shim cannot express them; each is recorded with its reason.
- **The presentation faces and the real build.** The popup's drawing, the real Electron build and window, the market's rendering, and `REQ-F-F4-1`'s content-changed branch (`PRD` §10) remain outside what any instrument here observes. The manager's `controls: []` rendering is the one of these now covered, by `client.test.mjs`.
- **`R-RT2-4`, duplicate-install reachability.** Unproven; `dsh`'s own reconcile dedupes, so the state may be unreachable.
