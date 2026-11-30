# @deepseek-ai/dsh-tool-fs

<!-- study:begin -->
## Scope

This package registers the model-facing filesystem tools (`read`, `read_image`, `write`, `edit`, `apply_patch`) over the `ctx.fs` filesystem seam, and owns everything between the model's JSON arguments and the provider call: argument validation, read windows and envelopes, result presentation metadata, the optional `fs/write-intent` / `fs/edit-intent` / `fs/delete-intent` policy waterfalls, the shared sandbox-escalation API, and the `fs/observed` events an observation policy turns into read-before-write enforcement. It never owns a concrete filesystem, sandbox, attachment store, or policy: every capability is an injected service, so what a caller gets is one of five tool registrations plus the observation events they emit.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Plugin `apply` | `ctx.plugin(@deepseek-ai/dsh-tool-fs, { readLimit: 2000, applyPatch: true })` | `vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:71` |
| Tool `read` | `read {"file_path":"src/a.ts","offset":1,"limit":2000}` | `vendor/dsh-harness/packages/fs/tool-fs/src/read.ts:77` |
| Tool `read_image` | `read_image {"file_path":"shot.png"}` | `vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:287` |
| Tool `write` | `write {"file_path":"a.txt","content":"x"}` | `vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:73` |
| Tool `edit` | `edit {"file_path":"a.ts","old_string":"a","new_string":"b"}` | `vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:85` |
| Tool `apply_patch` | `apply_patch {"input":"*** Begin Patch ... *** End Patch"}` | `vendor/dsh-harness/packages/fs/tool-fs/src/apply-patch.ts:26` |
| Event `fs/observed` | consumed by a mounted observation policy, not called by the model | `vendor/dsh-harness/packages/fs/tool-fs/src/mutation-result.ts:19` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | `apply_patch` hidden | the tool is absent from the model's tool list; an `apply_patch` call fails as an unknown tool | `resolved.applyPatch` + config `applyPatch` default `false` (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:53`) | `vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:101` | a `tool-fs` composition row that never sets `applyPatch` | default; shipped compositions opt in on their own row (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:36`) |
| `B02` | bad read cap refuses load | plugin load throws `tool-fs: <name> must be a positive integer` and registers no tool at all | `!Number.isInteger(value) \|\| value < 1` | `vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:65` | `tool-fs` row with `readMaxBytes: 0` | all four caps are asserted before the first `apply*Tool` call (`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:74`-`vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:77`) |
| `B03` | `read` default window | text envelope `<path>…<content>` with lines 1..`readLimit`, numbered `n: text`, plus a continuation or `(End of file - total N lines)` footer | `args.offset === undefined ? 1 : parsePositiveInteger(args.offset, 'offset')` + config `readLimit` default `2000` (`vendor/dsh-harness/packages/fs/tool-fs/src/read.ts:15`) | `vendor/dsh-harness/packages/fs/tool-fs/src/read.ts:57` | `read {"file_path":"a.ts"}` on a 10-line file | default; `limit` defaults to the same cap and may not exceed it (`vendor/dsh-harness/packages/fs/tool-fs/src/read.ts:58`) |
| `B04` | `read` target absent | error `cannot read "<p>": not found` with code `FS_NOT_FOUND`, and `fs/observed` fires with `{ kind: 'absent' }` | `info === undefined` | `vendor/dsh-harness/packages/fs/tool-fs/src/read-target.ts:26` | `read` a path deleted since the last write | the absent observation is what lets a later `write` create the file |
| `B05` | `read` output capped | scan stops early, footer becomes `(Output capped. Showing lines a-b. Use offset=b+1 to continue.)`, `totalLines` stays exact | `acc.outputBytes + bytes > request.maxBytes` + config `readMaxBytes` default `50 * 1024` (`vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:14`) | `vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:83` | `read` a 200 KiB file with `readMaxBytes: 1024` | lines are counted before the cap (`vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:79`), so the footer's total exceeds the returned count |
| `B06` | `read` offset past EOF | error `offset <n> is out of range for "<p>" (<total> lines)` with code `FS_NOT_FOUND`; no content block | `!acc.truncatedByBytes && request.offset > acc.totalLines && !(acc.totalLines === 0 && request.offset === 1)` | `vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:96` | `read {"file_path":"a.ts","offset":10}` on a 5-line file | a byte-capped read never raises it; an empty file at `offset:1` is allowed |
| `B07` | `read` long line truncated | that returned line ends with `... (line truncated to <n> chars)` | `line.length > maxLineLength` + config `readMaxLineLength` default `2000` (`vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:11`) | `vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:70` | a minified 5000-char line | the line buffer itself is capped at `maxLineLength + 1` (`vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:118`) |
| `B08` | `write` unconditional replace | file replaced atomically with no stat and no prior-read requirement; envelope says `Created file` or `Updated file` | `ctx.waterfall('fs/write-intent', target, exec, () => undefined)` — the default arm is `() => undefined` | `vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:121` | `write` over an existing file in a composition with no observation policy | default; `cross:` `@deepseek-ai/dsh-fs-observation-policy` supplies the listener that turns this into a guarded write |
| `B09` | unread target refused | error `cannot modify "<p>": file has not been read — read the file, then retry`, code kept as `FS_NOT_OBSERVED` | `error.code === 'FS_NOT_OBSERVED'` | `vendor/dsh-harness/packages/fs/tool-fs/src/error.ts:31` | `write` an existing file the model never read, with the policy mounted | shared by `write`, `edit`, `apply_patch`; `cross:` the intent waterfall itself throws it (`vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:133`) |
| `B10` | sandbox denial and escalation | a denied mutation reads as the shared `[sandbox: <mode>]` marker plus the same-turn escalation hint; `sandbox_permissions`/`justification` exist in the schema only under a confining backend | `error.code !== 'FS_SANDBOX_DENIED'` + advertisement gated by `defaultMode === undefined ? [] : ESCALATION_TARGETS` (`vendor/dsh-harness/packages/fs/tool-fs/src/sandbox.ts:46`) | `vendor/dsh-harness/packages/fs/tool-fs/src/sandbox.ts:139` | `write` outside the workspace with `sandbox_permissions: "danger-full-access"` declined by the approver | `cross:` `@deepseek-ai/dsh-sandbox` owns the marker vocabulary and approval sequence; an unconfined composition rejects the field in the schema (`vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:83`, `vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:97`) |
| `B11` | `edit` wording by `replace_all` | `replace_all: true` yields `The file <p> has been updated. All occurrences were successfully replaced.`; the default `false` yields `The file <p> has been updated successfully.` | `return replaceAll` | `vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:66` | `edit {"replace_all":true}` on a file with three matches | default arm is single unique-match; the arg defaults via `args.replace_all ?? false` (`vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:55`) |
| `B12` | `read_image` route cannot see images | `IMAGE_UNSUPPORTED_MODEL` refusal naming the model, before any filesystem or attachment work | `active.inputModalities === undefined \|\| !active.inputModalities.includes('image')` | `vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:133` | `read_image` while the session route is a text-only model | `cross:` `@deepseek-ai/dsh-llm` resolves the route; an unresolvable route raises `ToolContextUnavailableError` instead (`vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:129`) |
| `B13` | `read_image` declared media type | the extension picks PNG/JPEG/WebP/GIF and no signature sniff happens; a downscaled read adds `(downscaled from WxH px; …)` coordinate advice | `declared ?? sniffImageMediaType(data)` + table `IMAGE_EXTENSIONS` (`vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:27`) | `vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:345` | `read_image {"file_path":"shot.png"}` | default; an extension-less path falls to signature sniffing, and a wrong signature becomes `IMAGE_TYPE_MISMATCH` guidance (`vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:253`) |
| `B14` | `apply_patch` refused whole | error `Patch rejected before any change (N problems):` listing every refused operation; no file written | `first !== undefined` | `vendor/dsh-harness/packages/fs/tool-fs/src/patch/index.ts:34` | a patch whose `*** Update File` hunk does not match, beside a valid `*** Add File` | refusals are collected across operations and sorted by patch index (`vendor/dsh-harness/packages/fs/tool-fs/src/patch/index.ts:30`) |
| `B15` | `apply_patch` sequential commit | operations run in patch order; each reports `completed`/`failed`/`unknown`/`skipped`, completed ones keep their changes; the first failure stops the rest and nothing is rolled back | `return commitPatch(ctx, sandbox, exec, request.sandboxPolicy, plan.operations)` | `vendor/dsh-harness/packages/fs/tool-fs/src/patch/index.ts:35` | a 3-file patch whose second `*** Delete File` target is gone: the add lands, the delete fails, the third is `skipped` | default; cancellation yields `cancelled: true` with `skipped` successors (`exec.signal.aborted`, `vendor/dsh-harness/packages/fs/tool-fs/src/patch/execute.ts:47`); an aborted or I/O-uncertain mutation becomes `unknown` (`vendor/dsh-harness/packages/fs/tool-fs/src/patch/execute.ts:111`) |

## Selection paths

```mermaid
flowchart TD
  EA(["ctx.plugin(@deepseek-ai/dsh-tool-fs, config)"])
  ER(["read {file_path, offset?, limit?}"])
  EW(["write {file_path, content}"])
  EE(["edit {file_path, old_string, new_string, replace_all?}"])
  EI(["read_image {file_path}"])
  EP(["apply_patch {input}"])

  EA --> PA{"resolved.applyPatch<br/>vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:101"}
  EA --> PB{"!Number.isInteger(value) || value < 1<br/>vendor/dsh-harness/packages/fs/tool-fs/src/index.ts:65"}
  PA -- "true" --> EP
  PA -- "false (default)" --> B01["B01 apply_patch hidden"]
  PB -- "true" --> B02["B02 bad read cap refuses load"]
  PB -- "false, every cap" --> ER

  ER --> R1{"args.offset === undefined ? 1 : parsePositiveInteger(args.offset, 'offset')<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read.ts:57"}
  ER --> R2{"info === undefined<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read-target.ts:26"}
  ER --> R3{"acc.outputBytes + bytes > request.maxBytes<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:83"}
  ER --> R4{"!acc.truncatedByBytes && request.offset > acc.totalLines && !(acc.totalLines === 0 && request.offset === 1)<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:96"}
  ER --> R5{"line.length > maxLineLength<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:70"}
  R1 -- "no offset, no limit" --> B03["B03 read default window"]
  R2 -- "true" --> B04["B04 read target absent"]
  R3 -- "true" --> B05["B05 read output capped"]
  R4 -- "true, not capped" --> B06["B06 read offset past EOF"]
  R5 -- "true" --> B07["B07 read long line truncated"]

  EW --> W1{"ctx.waterfall('fs/write-intent', target, exec, () => undefined)<br/>vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:121"}
  EW --> W2{"error.code === 'FS_NOT_OBSERVED'<br/>vendor/dsh-harness/packages/fs/tool-fs/src/error.ts:31"}
  EW --> W3{"error.code !== 'FS_SANDBOX_DENIED'<br/>vendor/dsh-harness/packages/fs/tool-fs/src/sandbox.ts:139"}
  W1 -- "no listener, undefined" --> B08["B08 write unconditional replace"]
  W2 -- "true" --> B09["B09 unread target refused"]
  W3 -- "false" --> B10["B10 sandbox denial and escalation"]

  EE --> W2
  EE --> E1{"return replaceAll<br/>vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:66"}
  E1 -- "true" --> B11["B11 edit wording by replace_all"]
  E1 -- "false (default)" --> B11

  EI --> I1{"active.inputModalities === undefined || !active.inputModalities.includes('image')<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:133"}
  EI --> I2{"declared ?? sniffImageMediaType(data)<br/>vendor/dsh-harness/packages/fs/tool-fs/src/read-image.ts:345"}
  I1 -- "true" --> B12["B12 read_image route cannot see images"]
  I2 -- "extension maps to PNG/JPEG/WebP/GIF" --> B13["B13 read_image declared media type"]

  EP --> P1{"first !== undefined<br/>vendor/dsh-harness/packages/fs/tool-fs/src/patch/index.ts:34"}
  P1 -- "true" --> B14["B14 apply_patch refused whole"]
  P1 -- "false" --> B15["B15 apply_patch sequential commit"]
```

## Invariants and traps

- A failed `read` leaves no `present` observation: only the absent case emits `{ kind: 'absent' }`, and the regular-file check throws without any event — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/read-target.ts:27` and `vendor/dsh-harness/packages/fs/tool-fs/src/read-target.ts:30`.
- `apply_patch` preflight reads are deliberately invisible to the observation policy: it calls `ctx.fs.stat` / `ctx.fs.readText` directly and never emits observations, so preflighting a patch does not authorize that patch's writes — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/patch/preflight.ts:33` and `vendor/dsh-harness/packages/fs/tool-fs/src/patch/preflight.ts:67`.
- The mutation result never carries the new version: `mutationResult` destructures `version` out, emits it on `fs/observed`, and returns only `path` plus provider fields — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/mutation-result.ts:18`.
- Read-before-write is not built in: with no listener on the intent waterfall the guard is `undefined` and the mutation is unconditional — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:121` and `vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:133`.
- Escalation fields are omitted from the schema when `ctx.fs.sandboxMode` is undefined, so `sandbox_permissions` is an argument error, not a silently ignored field, in an unconfined composition — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/write.ts:83` and `vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:97`.
- A confining filesystem without a `sandboxPolicy` service fails plugin construction (`tool-fs: the mounted filesystem confines but ctx.sandboxPolicy is missing`), so the misconfiguration never reaches a tool call — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/sandbox.ts:48`.
- `apply_patch` commits are not transactional: operations stop at the first failure with no rollback, and the model-facing guidance promises exactly that — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/patch/execute.ts:117` and stated at `vendor/dsh-harness/packages/fs/tool-fs/src/apply-patch.ts:24`.
- `edit` rejects an empty `old_string` and `old_string === new_string` before any filesystem call (`vendor/dsh-harness/packages/fs/tool-fs/src/edit.ts:49`); a `limit` above `readLimit` is rejected the same way (`vendor/dsh-harness/packages/fs/tool-fs/src/read.ts:59`).
- Presentation metadata must stay JSON-serializable because the session log validates it at `append`; `presentResult` narrows opaque `meta` and declines to `undefined` on malformed replay instead of throwing — enforced at `vendor/dsh-harness/packages/fs/tool-fs/src/read-render.ts:230` and `vendor/dsh-harness/packages/fs/tool-fs/src/diff.ts:76`.

## Verify

```
pnpm exec vitest run packages/fs/tool-fs/tests/tools.spec.ts packages/fs/tool-fs/tests/read-render.spec.ts
pnpm exec vitest run packages/fs/tool-fs/tests/patch
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `src/patch/` is an internal executor module set (`plan` → `preflight` → `commit`) with no `package.json`, and `tests/` and `locale/` own no entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/fs/tool-fs`
<!-- study:end -->
