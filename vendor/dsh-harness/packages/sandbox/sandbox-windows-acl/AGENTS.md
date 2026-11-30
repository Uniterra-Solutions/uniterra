# sandbox-windows-acl

<!-- study:begin -->
## Scope

The Windows confinement backend behind `ctx.sandbox`: a caller gets a child process whose **write-class**
access is limited to a capability allowlist, or a loud failure instead of an unrestricted child. Two faces:
`AclSandbox`/`AclWriteGrant` for direct embedding (restricted token + capability-SID ACEs + Low-integrity
label, then spawn), and the argv-prefix runner (`./runner`) that `dsh-sandbox-local` spawns in place of the
caller's command and whose exit code and stderr signature the seam reads. `registerAclDiagnosisSkill` adds the
bundled ACL-diagnosis skill to a skill registry. The write identities are derived, not random, per workspace
(`workspaceWriteSid`) and per private temp directory (`tempWriteSid`) — they are the units the token's
restricting list and the on-disk ACEs agree on. Reads, network and process visibility are **not** confined; the
package never spawns a child it could not restrict.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `AclSandbox` constructor + `init()` | `new AclSandbox({ writableDirs, tempDir, writeSid, tempWriteSid, mode }).init()` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:163` |
| `AclSandbox.spawn()` | `sandbox.spawn({ command: 'pwsh', args: [], stdio: 'pipe' })` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:358` |
| `AclSandbox.dispose()` | `sandbox.dispose()` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:409` |
| `AclWriteGrant` (server-side grant) | `AclWriteGrant.create(writeSid).add(dir, standing)` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/grant.ts:32` |
| CLI runner `@deepseek-ai/dsh-sandbox-windows-acl/runner` | `node runner.js --workspace <dir> --temp <dir> --mode <read-only\|workspace-write> [--write-sid <S-1-4-…> --temp-write-sid <S-1-4-…>] -- <argv...>` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:116` |
| plugin contribution `registerAclDiagnosisSkill(ctx)` | `ctx.inject(['skills'], (c) => registerAclDiagnosisSkill(c))` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl-skill.ts:44` |

`workspaceWriteSid`/`tempWriteSid` (`src/workspace-sid.ts:35`, `:49`) are imported by callers as identity
derivations, not as decision points — see Invariants for what their agreement enforces.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | caller-owned DACLs | `init()` applies no ACE and `dispose()` revokes none, so the caller's security-descriptor edits outlive the instance; with `true` init grants the workspace ACEs standing and the temp ACE revocable, and `dispose()` revokes only the temp one | `this.manageDacls` (default `options.manageDacls ?? true`) | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:268` | `new AclSandbox({ …, manageDacls: false })` — the seam's grant-reuse path | default `true` resolved at `src/index.ts:185`; the dispose gate repeats it at `src/index.ts:413`; `manageDacls: false` via the runner at `src/runner.ts:168` |
| `B02` | constructor rejects a missing write SID | `new AclSandbox` throws before `init()`; no token and no ACE ever exist | `this.mode === 'workspace-write' && this.writeSid === undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:196` | `{ mode: 'workspace-write', writableDirs: [cwd], tempDir: null }` with no `writeSid` | sibling gates throw the same way: `src/index.ts:199` (explicit temp dir), `:202` (read-only rejects a temp dir), `:205` (read-only rejects write SIDs), `:208` (temp SID with a temp dir), `:212`, `:214` (workspace and temp SIDs must differ) |
| `B03` | private temp not disjoint | `init()` throws and the writable root never receives a temp-carrying ACE | `containsDirectory(writableDir, tempDir) \|\| containsDirectory(tempDir, writableDir)` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/path-boundary.ts:47` | `writableDirs: ['C:\\ws']`, `tempDir: 'C:\\ws\\tmp'` | local call site `src/index.ts:252`; the runner's coarser sibling check is `isTempRootInsideWorkspace(workspaceRoot, tempRoot)` at `src/path-boundary.ts:34`, reached from `src/runner.ts:131` and applied only under workspace-write |
| `B04` | init fails closed | `init()` rejects with `AggregateError([cause, ...cleanupFailures])` when cleanup also failed, otherwise rethrows the cause; the revocable temp grant is revoked, standing workspace ACEs are left | `cleanupFailures.length > 0` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:338` | grant applied, then a `LocalFree` failure in the same `init()` | standing workspace ACEs are deliberately not revoked (`src/index.ts:308`–`312`); a successful init stores `this.api` last (`src/index.ts:307`) |
| `B05` | inherited stdio | child shares the caller's stdio (bytes pass straight through) and sits in a kill-on-close job; `wait()` resolves empty `stdout`/`stderr` plus the exit code and closes the job | `options.stdio === 'inherit'` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:368` | the runner's own `sandbox.spawn({ …, stdio: 'inherit' })` at `src/runner.ts:182` | `controlFileDescriptor` is legal only here — `options.controlFileDescriptor !== undefined && options.stdio !== 'inherit'` throws at `src/index.ts:362` |
| `B06` | piped stdio (default) | `wait()` resolves captured `stdout`/`stderr` buffers and the exit code; the exit wait starts only after both drains settle | `'pipe' (default)` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:385` | `sandbox.spawn({ command: 'cmd', args: ['/c','dir'] })` with no `stdio` | the field is optional at `src/index.ts:118`; waiting first would starve the drains and deadlock on a full pipe buffer (`src/index.ts:388`) |
| `B07` | read-only restricting list | restricted token carries only `[logon SID, Everyone]`, so a standing workspace ACE from an earlier workspace-write period stays inert and every write/delete is denied | `mode === 'read-only'` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/token.ts:224` | runner `--mode read-only` | token is also lowered to Low integrity at `src/index.ts:290`; the list literal is `[logonSid, known.world]` at `src/token.ts:225` |
| `B08` | workspace-write restricting list (default for its mode) | list is `[logon SID, Everyone, workspace SID, optional temp SID]`, so writes pass pass-2 only where a capability ACE stands | `[logonSid, known.world, ...writeSids]` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/token.ts:228` | `--mode workspace-write --write-sid S-1-4-…` | the arm taken when the mode is `workspace-write`; at least one write SID is required — `writeSids.length === 0` throws at `src/token.ts:226`; the token's default DACL then carries a granting SID (`src/index.ts:304`, `src/token.ts:112`) |
| `B09` | exact-grant skip | the directory's DACL and label stay byte-identical: no `SetNamedSecurityInfoW`, no eager re-propagation of the descriptor over the tree; otherwise one merge applies the allow ACE, the world `FILE_DELETE_CHILD` deny and the Low label | `oldAcl !== null && labelAcl !== null` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl.ts:386` | a second provision of the same workspace root | the three conjuncts `hasExactGrant(...)`, `hasExactDeny(...)`, `hasExactLabel(...)` continue at `src/acl.ts:387`–`388`; the whole get-merge-set runs under the per-path `LockFileEx` lock (`src/acl.ts:93`) |
| `B10` | revoke keeps the shared label | capability-SID ACEs are removed; the Low mandatory label is left standing while another capability grant names the directory, and cleared when none remains | `hasForeignGrant(oldAcl, sidPtr)` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl.ts:443` | temp revoke on a directory that still carries the workspace grant | clearing it early would strip the surviving grant's child of write authority (`src/acl.ts:418`–`420`); a directory with no explicit DACL returns `false` without an edit (`src/acl.ts:434`) |
| `B11` | grant path is revocable by default | `add(path)` records the path revocable and `dispose()` removes its ACE; `add(path, true)` records it standing and `dispose()` leaves the edit in place | `standing = false` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/grant.ts:105` | `grant.add(tempDir)` → ACE revoked; `grant.add(workspaceRoot, true)` → ACE kept | the path is recorded before the grant (`src/grant.ts:106`) so a post-apply throw still revokes; `get paths` returns standing before revocable (`src/grant.ts:111`) |
| `B12` | bundled diagnosis skill | `diagnose-windows-sandbox-acl` becomes listable and invocable (model and user) against an extracted private copy; an unparseable packaged asset throws, so registration fails and no provider exists | `typeof description !== 'string' \|\| description.length === 0` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl-skill.ts:33` | packaged `SKILL.md` whose `description:` is empty | also throws when the frontmatter regex misses (`src/acl-skill.ts:28`); registration is a `ctx.effect` whose disposal removes the extracted directory (`src/acl-skill.ts:46`, `:48`) |
| `B13` | seam-managed grant pair | the runner neither grants nor revokes (`manageDacls: false`), verifies each supplied SID against its owning path, and fails 127 on a mismatch; the seam's standing/revocable ACEs are used as they are | `seamManaged` — `parsed.writeSid !== undefined \|\| parsed.tempWriteSid !== undefined` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:123` | seam argv carrying both `--write-sid` and `--temp-write-sid` | gate `if (seamManaged)` at `src/runner.ts:151`; the checks are `src/runner.ts:152` and `:155`; cross: `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:405` builds that argv |
| `B14` | agentless runner (default) | `--temp` is treated as a root: a random `dsh-*` child is created, granted with its own derived SID, TMP/TEMP are rewritten for the child, and that directory is removed after the child exits; the child's exit code is mirrored | `} else {` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:156` | `node runner.js --workspace C:\ws --temp C:\Temp --mode workspace-write -- cmd /c dir` | default when neither SID flag is passed; `mkdtempSync` at `src/runner.ts:157`, removal at `src/runner.ts:200`, mirroring at `src/runner.ts:221` |
| `B15` | runner argument failure | stderr gets `windows-acl-run: unknown mode: readwrite` and the process exits 127 before any token or child exists | `mode !== 'read-only' && mode !== 'workspace-write'` | `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:103` | `--mode readwrite` | every runner-side failure shares that signature and code: `fail` writes it at `src/runner.ts:62`, `RUNNER_FAILURE_EXIT` is `127` at `src/runner.ts:56`, applied at `src/runner.ts:227`; cross: the seam classifies it at `vendor/dsh-harness/packages/sandbox/sandbox-local/src/index.ts:259` |

Excluded, because the caller cannot tell them apart from a row above (or cannot reach them):
`src/index.ts:361` (`api === undefined || token === undefined` — "call init() first", same observable as B02's
class of misuse); `src/index.ts:247` (`tempDir === undefined`, a `v8 ignore` on a constructor-guaranteed state —
unreachable); `src/acl.ts:289`/`:294`/`:340`/`:344` (malformed-ACL reads return "no exact entry", which lands
on B09's merge path); `src/ffi.ts:306` (`GetTempPathW` length overflow — error text only); `src/acl.ts:93`
(the per-path lock serializes writers but exposes no caller-visible ordering); and the pure derivations
`workspaceWriteSid`/`tempWriteSid` (`src/workspace-sid.ts:35`, `:49`) — they contain no conditional; their only
observable difference is the fixed third subauthority `-1` that domain-separates temp from workspace identities
(`src/workspace-sid.ts:53`).

## Selection paths

```mermaid
flowchart TD
  E1(["new AclSandbox(options) + init()"])
  E2(["sandbox.spawn({ command, args, stdio? })"])
  E3(["sandbox.dispose()"])
  E4(["AclWriteGrant.add(path, standing?)"])
  E5(["node runner.js --workspace --temp --mode -- argv"])
  E6(["registerAclDiagnosisSkill(ctx)"])
  P1{"this.manageDacls<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:268"}
  B01["B01 caller-owned DACLs<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:268"]
  P2{"this.mode === 'workspace-write' && this.writeSid === undefined<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:196"}
  B02["B02 missing write SID rejected<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:196"]
  P3{"containsDirectory(writableDir, tempDir) || containsDirectory(tempDir, writableDir)<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/path-boundary.ts:47"}
  B03["B03 temp not disjoint<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/path-boundary.ts:47"]
  P4{"cleanupFailures.length > 0<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:338"}
  B04["B04 init fails closed<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:338"]
  P7{"mode === 'read-only'<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/token.ts:224"}
  B07["B07 read-only restricting list<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/token.ts:224"]
  B08["B08 workspace-write restricting list<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/token.ts:228"]
  P5{"options.stdio === 'inherit'<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:368"}
  B05["B05 inherited stdio<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:368"]
  B06["B06 piped stdio (default)<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/index.ts:385"]
  P8{"standing = false<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/grant.ts:105"}
  B11["B11 reversibly granted path<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/grant.ts:105"]
  P9{"mode !== 'read-only' && mode !== 'workspace-write'<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:103"}
  B15["B15 runner argument failure<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:103"]
  P10{"seamManaged<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:123"}
  B13["B13 seam-managed grant pair<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:123"]
  B14["B14 agentless runner (default)<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/runner.ts:156"]
  B12["B12 bundled diagnosis skill<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl-skill.ts:33"]
  B09["B09 exact-grant skip: oldAcl !== null && labelAcl !== null<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl.ts:386"]
  B10["B10 revoke keeps the shared label: hasForeignGrant(oldAcl, sidPtr)<br/>vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/src/acl.ts:443"]
  E1 --> P1
  E3 --> P1
  P1 -- "true (default)" --> P2
  P1 -- "false" --> B01
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> P4
  P4 -- "yes" --> B04
  P4 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> B08
  E2 --> P5
  P5 -- "yes" --> B05
  P5 -- "no" --> B06
  E4 --> P8
  P8 -- "yes (default)" --> B11
  E5 --> P9
  P9 -- "yes" --> B15
  P9 -- "no" --> P10
  P10 -- "yes" --> B13
  P10 -- "no" --> B14
  E6 --> B12
  E4 --> B09
  E3 --> B10
```

## Invariants and traps

- **Workspace ACEs are standing; only the temp ACE is revocable.** `dispose()` iterates the recorded grants
  (temp only) and never the workspace roots — enforced by what is recorded at `src/index.ts:277` versus the
  absent record for `writableDirs` (`src/index.ts:271`), and stated at `src/index.ts:34`–`38`. Revoking a
  workspace ACE would force the next session to re-propagate the whole tree.
- **One grant = one `SetNamedSecurityInfoW`.** The capability allow ACE, the world `FILE_DELETE_CHILD` deny and
  the Low label are applied together (`src/acl.ts:255`–`259`). Splitting them leaves a window (or an end state)
  where a file inside one granted root is deletable through a parent right — the exact gap the deny closes.
- **The deny inherits to containers only** (`CONTAINER_INHERIT_ACE`, `src/acl.ts:408`). `FILE_DELETE_CHILD`
  (`0x40`) is a member of `FILE_ALL_ACCESS` (`src/win32-abi.ts:28`), so a file-level copy would refuse every
  `FullControl`/`GENERIC_ALL` open by the user, Administrators and SYSTEM — the pinned trade described at
  `src/acl.ts:355`–`361`.
- **The exact-ACE skip is the cost model.** `grantWrite` returns without applying when the ACE, deny and label
  already stand (`src/acl.ts:386`–`395`); removing that skip turns every provision into an eager full-tree
  propagation (minutes on large workspaces, `src/acl.ts:363`–`367`).
- **The restricted token must carry a restricting SID in its *default* DACL.** Without it, every anonymous
  pipe a confined grandchild creates fails pass-2 with `ERROR_ACCESS_DENIED` (Node `EPERM`) — enforced at
  `src/index.ts:304` and `src/token.ts:112`. The chosen SID is the temp SID first, so default-DACL objects in
  one session's temp tree do not acquire the shared workspace capability.
- **`manageDacls: false` makes the caller the owner of live ACL state.** The instance applies and revokes
  nothing (`src/index.ts:268`, `src/index.ts:413`), so revoking under a live child silently removes its
  remaining write allowance — the contract stated at `src/index.ts:352`–`354`. Not enforced.
- **Temp and workspace capabilities must be distinct identities**, both directions: different SID values
  (`src/index.ts:214`) and disjoint directories (`src/path-boundary.ts:47`). A single violated direction lets a
  sibling session use the standing workspace capability inside another session's temp tree.
- **A direct `AclSandbox` caller does not get the runner's temp-root check.** The `--temp` inside-workspace
  rejection runs only for `workspace-write` argv (`src/runner.ts:130`–`132`); an embedder gets only the
  private-temp disjointness check at `src/index.ts:252`. Not enforced for embedders.
- **`init()` is once per instance** (`this.api !== undefined` throws, `src/index.ts:226`); the SID pointers it
  parses are process-lifetime allocations whose lifetime `dispose()` owns (`src/index.ts:327`–`332`).

## Verify

```
pnpm vitest run packages/sandbox/sandbox-windows-acl/tests   # Win32-only suites; other hosts self-skip (tests/runner.spec.ts:18)
pnpm run typecheck
```

The ABI the bindings encode is checked separately by compiling `verify/abi-probe.cpp` against Windows headers
(`README.md:137`); that probe is not part of the unit test run.

## Nested package roots

| Path | Why it is a separate unit | Round |
| --- | --- | --- |
| `vendor/dsh-harness/packages/sandbox/sandbox-windows-acl/assets/diagnose-windows-sandbox-acl/` | owns the unconfined PowerShell diagnosis/repair entry point `scripts/diagnose-windows-sandbox-acl.ps1`, with its own report/repair/rollback contract; this package only extracts and registers it (`src/acl-skill.ts:50`) | 2 |

`verify/` is not a nested unit: `abi-probe.cpp` is a compile-time header check with no runtime entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/sandbox/sandbox-windows-acl`
<!-- study:end -->
