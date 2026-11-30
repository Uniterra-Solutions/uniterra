# spill-local

<!-- study:begin -->
## Scope

The host-filesystem provider of the `@deepseek-ai/dsh-spill` storage seam: a caller hands over oversized text and gets back a locator path, a byte count, and a retrieval hint, with the text written to a private (0700 root / 0600 file), session-scoped, unpredictable filename on the same machine the agent runs on. The same directory also owns the one best-effort startup sweep that deletes expired spill files and reclaims empty directories, so retention is a property of this backend rather than of the spill policy above it. Decisions are: where a file lands, what its name segment may contain, how failures surface, and what the startup sweep is allowed to delete or prune.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin default export `LocalSpillStore` (registers `ctx.spillStore`) | `- name: '@deepseek-ai/dsh-spill-local'` in `cordis.yml`, optional `config.root` / `config.cleanupPeriodDays` | `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:65` |
| `saveText(input)` | `ctx.spillStore.saveText({ owner: { sessionId }, suggestedName, content })` | `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:149` |
| `saveTextFile(options)` (exported, Cordis-free) | `saveTextFile({ root, sessionId, suggestedName, content })` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:108` |
| `privateRoot()` (exported) | `privateRoot()` — lazily creates `<tmpdir>/dsh-spill-<6 chars>` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:36` |
| `encodeSegment(raw)` (exported) | `encodeSegment('../../etc/passwd')` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:55` |
| `sessionDir(root, sessionId)` (exported) | `sessionDir(root, 'sess-1')` → `<root>/session-<12 hex>` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:78` |
| `sweepSpillRoots(options)` (exported) | `sweepSpillRoots({ roots, cutoffMs, warn })` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:274` |
| `gatherSweepRoots(activeRoot, warn, base?)` (exported) | startup path only, via `gatherRoots` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:418` |
| `discoverDefaultRoots(warn, base?)` (exported) | `discoverDefaultRoots(warn, '/tmp')` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:404` |
| `isErrno(error, code)` (exported) | `isErrno(error, 'ENOENT')` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:25` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | root selection | locator is `<root>/session-<hash>/<random>-<name>`; a relative `root` resolves from the process cwd, an omitted `root` lands in a lazily created private `dsh-spill-*` temp dir | `config.root !== undefined ? resolve(config.root) : privateRoot()` | `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:88` | mount with no `config.root` → `/var/folders/…/dsh-spill-AbC123/session-…` | default; root is fixed at construction, and `privateRoot()` is a module-level memo (`src/store.ts:29`), so two unconfigured instances share one root |
| `B02` | startup sweep enabled | `> 0` launches exactly one sweep at activation and disposal awaits it; `0` deletes nothing and yields a no-op disposer | `this.config.cleanupPeriodDays > 0` | `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:96` | `cleanupPeriodDays: 0` with a 40-day-old spill file → file still on disk after mount | default `30` (`src/index.ts:68`); activation never blocks on the sweep, disposal does (`src/index.ts:100`) |
| `B03` | config validation | a negative or fractional `cleanupPeriodDays` fails plugin load; unset becomes `30` | `z.number().step(1).min(0).default(30)` | `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:68` | `cleanupPeriodDays: -1` → Loader reports a load failure instead of mounting the service | cross: `@deepseek-ai/schemastery` applies the default before the constructor casts it (`src/index.ts:87`) |
| `B04` | spill-file write | success resolves `{ locator, bytes, retrievalHint }` for the written path; a non-`ENOENT` open failure rejects `saveText` with no local swallow | `isErrno(error, 'ENOENT')` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:120` | root under a read-only parent → `EACCES` from `open(…, 'wx', 0o600)` rejects `saveText` | default: no arm fires, write completes; `ENOENT` re-runs `mkdir`+`open` in an unbounded `for (;;)` (`src/store.ts:112`) |
| `B05` | whole-segment name tokens | an empty suggested name yields leaf segment `~` (never an empty segment); `.` and `..` become the literal segments `~002E` / `~002E~002E` | `raw.length === 0` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:56` | `suggestedName: '..'` → `…-~002E~002E`, no directory traversal | dot-token arms at `src/store.ts:57` and `src/store.ts:58` |
| `B06` | name-segment escaping | characters outside `[A-Za-z0-9._-]`, and `~` itself, become `~XXXX`, so separators and NUL stay inside one path segment | `ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)` | `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:63` | `suggestedName: '../../etc/passwd'` → `~002E~002E~002F~002E~002E~002Fetc~002Fpasswd` | escaping `~` keeps the mapping injective and reversible |
| `B07` | age cutoff | a regular file strictly older than `now - cleanupPeriodDays` days is unlinked; a file exactly at the cutoff survives | `stats.mtimeMs >= cutoffMs` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:256` | mtime 40 days old with `cleanupPeriodDays: 30` → deleted; mtime equal to the cutoff → kept | cutoff derived at `src/index.ts:114`; only regular files are candidates (`B08`) |
| `B08` | non-regular entry | symlinks, sockets, fifos and nested directories are left in place and counted as remaining, so the session dir is not pruned | `!stats.isFile()` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:255` | `session-0123456789ab/link -> /tmp/target` survives the sweep and keeps its directory | the scan uses `lstat`, never `stat` (`src/cleanup.ts:243`) |
| `B09` | session-dir name filter | a child that is not `session-<12 hex>` (`session-backup`, a stray file) is untouched and blocks pruning of its root | `!SESSION_DIR_RE.test(name)` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:306` | `session-backup/` under a discovered root → survives, root not removed | the regex (`src/cleanup.ts:23`) must stay in step with the 12-hex hash in `sessionDir` (`src/store.ts:79`) |
| `B10` | untrusted session dir | the entry is skipped with a warning and its contents are untouched; a `session-*` symlink is never followed, so nothing in its target is deleted | `!isTrustedDirectory(stats)` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:322` | `session-0123456789ab -> /tmp/foreign` → every file under `/tmp/foreign` survives | trust = real directory + current uid + no group/other write (`src/cleanup.ts:48`, `src/cleanup.ts:53`); Windows admits every real directory (`src/cleanup.ts:50`) |
| `B11` | untrusted root | an unsafe root is skipped with a warning, so its expired files survive; a discovered root that is a symlink is rejected outright | `!isTrustedDirectory(initial)` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:121` | configured root mode `0775` → skipped, 40-day-old files inside remain | discovery passes `allowSymlink=false` (`src/cleanup.ts:120`), the active root passes `true` (`src/cleanup.ts:425`); a missing or unsafe active root is simply omitted from the sweep |
| `B12` | ancestor protection | a root under a group/other-writable non-sticky ancestor is skipped, so its expired files survive and a warning is emitted | `writableByOthers && !sticky` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:88` | configured root `/tmp/shared/sub` where `/tmp/shared` is `0777` without the sticky bit → skipped | a sticky writable ancestor such as `/tmp` is admitted; `src/cleanup.ts:91` additionally rejects a writable sticky parent whose child is not current-uid owned; Windows returns early (`src/cleanup.ts:74`) |
| `B13` | active root overriding discovery | the active root is swept but never pruned, even when a discovered `dsh-spill-*` alias resolves to the same device/inode | `active !== undefined` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:429` | configured root `/tmp/dsh-spill-AbC123` that discovery also finds → one sweep entry, `pruneWhenEmpty: false` | a second dedup keeps non-prunable (`src/cleanup.ts:283`); identity is `dev:ino` (`src/cleanup.ts:63`) |
| `B14` | prune emptied default root | a discovered, fully reclaimed `dsh-spill-*` root is removed from disk; the active root is kept even when empty | `root.pruneWhenEmpty && rootEmptiable` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:346` | prior-process root holding only expired files → the `dsh-spill-*` directory itself is gone | `rootEmptiable` is cleared by any child the sweep did not reclaim (`B08`, `B09`, `B10`) |
| `B15` | default-root name shape | only `dsh-spill-` plus exactly 6 alphanumerics under the scan base is adopted; fixtures and foreign lookalikes are never swept | `!DEFAULT_ROOT_RE.test(name)` | `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:389` | `/tmp/dsh-spill-loader-xA1b2c` (7-char suffix) → ignored, files inside survive | regex at `src/cleanup.ts:15`; the base is `tmpdir()` unless `defaultRootsBase()` is overridden (`src/index.ts:146`) |

Excluded, because the caller cannot tell them apart: `isErrno`'s code comparison (`src/store.ts:26`) is the predicate carrier folded into `B04`; the identity merge at `src/cleanup.ts:283` restates `B13`'s rule and is recorded in its notes; the silent `ENOENT` branch when reading a root (`src/cleanup.ts:295`), the `warnSafely` try/catch (`src/cleanup.ts:37`), and the `privateRoot` memo (`src/store.ts:29`) are logging/caching/containment, with their only observable consequences already noted under `B01`, `B02` and `B04`.

## Selection paths

```mermaid
flowchart TD
  E1(["mount @deepseek-ai/dsh-spill-local / ctx.spillStore.saveText"])
  P0{"`z.number().step(1).min(0).default(30)`<br/>vendor/dsh-harness/packages/spill/spill-local/src/index.ts:68"}
  B03["B03 config rejected or defaulted"]
  P1{"`config.root !== undefined ? resolve(config.root) : privateRoot()`<br/>vendor/dsh-harness/packages/spill/spill-local/src/index.ts:88"}
  B01["B01 configured root or private default"]
  P2{"`this.config.cleanupPeriodDays > 0`<br/>vendor/dsh-harness/packages/spill/spill-local/src/index.ts:96"}
  B02["B02 sweep launched or cleanup disabled"]
  P3{"`isErrno(error, 'ENOENT')`<br/>vendor/dsh-harness/packages/spill/spill-local/src/store.ts:120"}
  B04["B04 ENOENT retry or saveText rejected"]
  P4{"`raw.length === 0`<br/>vendor/dsh-harness/packages/spill/spill-local/src/store.ts:56"}
  B05["B05 whole-segment token escaped"]
  P5{"`ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)`<br/>vendor/dsh-harness/packages/spill/spill-local/src/store.ts:63"}
  B06["B06 char escaped as ~XXXX or kept literal"]
  E1 --> P0
  P0 -- "rejected or unset" --> B03
  P0 -- "accepted" --> P1
  P1 -- "root chosen" --> B01
  P1 -- "name encoded" --> P4
  P4 -- "empty or dot token" --> B05
  P4 -- "other name" --> P5
  P5 -- "one segment" --> B06
  E1 --> P2
  P2 -- "greater than zero" --> B02
  E1 --> P3
  P3 -- "open attempted" --> B04

  E2(["startup sweep: gatherSweepRoots / sweepSpillRoots"])
  P6{"`!DEFAULT_ROOT_RE.test(name)`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:389"}
  B15["B15 lookalike ignored"]
  P7{"`!isTrustedDirectory(initial)`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:121"}
  B11["B11 root skipped"]
  P8{"`writableByOthers && !sticky`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:88"}
  B12["B12 unsafe ancestry skipped"]
  P9{"`active !== undefined`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:429"}
  B13["B13 active root non-prunable"]
  P10{"`!SESSION_DIR_RE.test(name)`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:306"}
  B09["B09 foreign child untouched"]
  P11{"`!isTrustedDirectory(stats)`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:322"}
  B10["B10 session dir skipped"]
  P12{"`!stats.isFile()`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:255"}
  B08["B08 non-regular entry kept"]
  P13{"`stats.mtimeMs >= cutoffMs`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:256"}
  B07["B07 expired or kept"]
  P14{"`root.pruneWhenEmpty && rootEmptiable`<br/>vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:346"}
  B14["B14 default root pruned or kept"]
  E2 --> P6
  P6 -- "exact shape" --> P7
  P6 -- "no match" --> B15
  P7 -- "trusted so far" --> P8
  P7 -- "untrusted" --> B11
  P8 -- "protected ancestors" --> P9
  P8 -- "writable non-sticky ancestor" --> B12
  P9 -- "roots gathered" --> P10
  P9 -- "no active root" --> B13
  P10 -- "session dir shape" --> P11
  P10 -- "foreign child" --> B09
  P11 -- "trusted dir" --> P12
  P11 -- "untrusted or symlink" --> B10
  P12 -- "regular file" --> P13
  P12 -- "special entry" --> B08
  P13 -- "compared to cutoff" --> B07
  P13 -- "eligible file" --> P14
  P14 -- "empty discovered root" --> B14
```

## Invariants and traps

- A spill write never overwrites: `open(path, 'wx', 0o600)` fails if the leaf exists, and the leaf carries 6 random bytes, so two saves of the same suggested name yield distinct paths — `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:110`, `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:115`.
- Permissions are set by the calls that create the objects: the session dir is created `0o700` and the file `0o600`; a pre-existing directory's mode is not re-asserted — `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:113`.
- `sessionDir` and `SESSION_DIR_RE` are a matched pair; changing the hash algorithm or the `slice(0, 12)` length silently makes every existing session directory unsweepable (it becomes a "foreign child" under `B09` and blocks root pruning) — `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:79`, `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:23`.
- `encodeSegment` is injective over all UTF-16 strings and escapes `~` itself, so a decoded segment cannot be confused with a literal name and no output contains a separator or NUL — `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:63`.
- The sweep never follows a symlink: root resolution `lstat`s before `realpath`, session entries are `lstat`ed, and non-regular entries are skipped — `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:108`, `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:313`, `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:255`.
- The sweep never rejects, and a throwing `warn` sink is contained, so cleanup cannot fail activation or a concurrent spill write — `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:37`, `vendor/dsh-harness/packages/spill/spill-local/src/cleanup.ts:274`.
- Activation does not await the sweep but disposal does: the effect launches the promise and the disposer awaits the same one, so an unload reaches quiescence — `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:98`, `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:100`.
- The ENOENT retry around `mkdir`+`open` is unbounded — `not enforced`: a directory removed on every attempt spins forever; only an external process racing the same directory can reach it — `vendor/dsh-harness/packages/spill/spill-local/src/store.ts:112`.
- `cleanupPeriodDays` is read once at construction, so a config change takes effect only by remounting the plugin; there is no reschedule — `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:87`.
- The retrieval hint is a fixed literal that names `read` and `grep`; a consumer renders it to the model verbatim — `vendor/dsh-harness/packages/spill/spill-local/src/index.ts:159` (not enforced locally; the policy package owns display).

## Verify

```
cd vendor/dsh-harness && pnpm exec vitest run packages/spill/spill-local/tests/spill-local.spec.ts
cd vendor/dsh-harness && pnpm exec vitest run packages/spill/spill-local/tests/loader-composition.spec.ts   # real Loader mount through cordis.yml
cd vendor/dsh-harness && pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `src/` holds one service class plus two Cordis-free modules, and no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/spill/spill-local`
<!-- study:end -->
