# tool-office

<!-- study:begin -->
## Scope

This package gives the model three tools — `office_render`, `office_convert`, `office_recalculate` — that are absent from every step's tool set until an Office skill has loaded successfully, and then delegate all document work to the `officeKit` service. A call resolves its input through the filesystem backend's read authority, reads one source byte before the kit may answer from its cache, and returns either bound-sized image attachments (render) or the absolute path of a temporary file in the kit's private output store (convert, recalculate); the package itself writes no workspace file, and the model copies the temporary file with the shell.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis function plugin `apply` (`name`, `inject`, `Config`) | `- name: '@deepseek-ai/dsh-tool-office'` plus `config:` in `cordis.yml` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:142` |
| Tool `office_render` | model tool call `office_render {"input": "deck.pptx", "pages": [2]}` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:162` |
| Tool `office_convert` | model tool call `office_convert {"input": "book.xlsx", "format": "pdf"}` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:190` |
| Tool `office_recalculate` | model tool call `office_recalculate {"input": "book.xlsx", "format": "xlsx"}` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:205` |
| Config schema `Config` | `config: { maxImages: 20 }` under the plugin entry | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:52` |
| Result projection `output.render` | `renderImagesContent` / `renderFileContent` for a successful result | `vendor/dsh-harness/packages/document/tool-office/src/content.ts:74` |
| Exported argument rules | `inputFamily`, `checkRenderArguments`, `checkConversionArguments` imported through the `./src/*` export | `vendor/dsh-harness/packages/document/tool-office/src/formats.ts:95` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | hidden until activated | the tool is not in the step's tool set; a call fails with `isError` and code `UNKNOWN_TOOL` | both activation clauses false: `marked.has(agent)` (`src/index.ts:160`) and `OFFICE_TOOL_NAMES.includes(tool.name)` (`src/index.ts:161`) | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:160` | fresh session; model calls `office_render` before any Office skill load | default; a resumed/forked PTC session lands here because its header lists only `run_code` |
| `B02` | activation by skill result | all three tools enter the calling Agent's set from the next step | `typeof args === 'object' && args !== null && 'name' in args && typeof args.name === 'string' && skills.has(args.name)` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:148` | model calls `skill {"name": "office-xlsx"}` and the result is not an error | guard at `:146` also requires `exec.name === 'skill'`, a defined `exec.agent`, and `result.isError` false; `activationSkills` default `['office', 'office-docx', 'office-xlsx', 'office-pptx']` (`:54`) |
| `B03` | activation by direct invocation | a user-invoked `/office` marks the Agent; the tools appear from the step after the invocation | `agent?.session === session` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:155` | user sends `/office` and then asks to render a file | filter at `:153` requires `event.type === 'user/message'` and `event.data.source.kind === 'skill-invocation'` with a name in `activationSkills`; the current step's set was already fixed |
| `B04` | activation loss | the tools drop out of the next step's set; a native header restores them, a PTC header does not | `marked.delete(agent)` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:157` | plugin hot reload or disable/enable mid-conversation, then a PTC step | the mark is a plugin-owned `WeakSet` (`:144`), so a reload starts empty |
| `B05` | config rejected at load | the plugin fails to load; no tool is registered at all | `z.array(z.string().pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)).min(1)` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:53` | `activationSkills: ['Office']`, `activationSkills: []`, or `maxImages: 0` | bounds `maxImages` 1..10_000, `maxImagePixels` 1..16_777_216, `maxImageDimension` 1..16_777_216, `maxImageBytes` 1..`Number.MAX_SAFE_INTEGER` (`:55`-`:58`); asserted at `tests/activation.spec.ts:197` |
| `B06` | Office kit absent | failure `cannot <op> "<path>": The document converter is unavailable.` plus the "Tell the user … do not substitute system soffice, npx, or another converter." hint; the path is the argument as given | `kit === undefined` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:230` | mount `tool-office` without `@deepseek-ai/dsh-office-kit` | fails before any filesystem access: `:230` precedes `workingDirectory.ensure` at `:233` |
| `B07` | unreadable input | failure `cannot read "<displayPath>": not found`, or `… not a regular file` for a directory | `info === undefined` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:247` | `office_render {"input": "missing.docx"}` | `info.type !== 'file'` at `:248` is the second arm; the path is the resolved `displayPath`, not the argument |
| `B08` | source changed | failure `cannot <op> "<path>": The source changed.` before and after the deferred read | `current.version !== info.version` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:255` | another process rewrites the workbook between the authorizing stat and `kit.recalculate` | the read-authority probe `readByteRange` at `:263` runs before the kit's cache is consulted, so a call without read access fails instead of being answered from cache; `:279` repeats the check after the read |
| `B09` | render succeeds | `images[]` of attachment refs (`image/png`, `image/jpeg`, or `image/webp`), plus `pageCount`, `dpi`, `missingFonts`; content is one summary text, then a location label and an image block per image | `Math.min(config.maxImages, limits.maxImagesPerMessage)` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:334` | `office_render {"input": "deck.pptx", "pages": [2], "dpi": 96}` on an image-capable route | default for `office_render`; all four bounds are clamped against `attachments.imageLimits` (`:334`-`:337`), so a config value above the store limit silently loses |
| `B10` | route cannot view images | failure `cannot render "<path>": model "<model>" does not accept images`, before any rendering work | `!inputModalities.includes('image')` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:312` | `office_render` on a text-only model route | an unresolvable route fails at `:308` with `the current model route could not be resolved`; the route is the latest request header, else the agent options (`:305`-`:307`) |
| `B11` | render selection rejected | failure `pages does not apply to spreadsheets; select sheet and range instead` | `family === 'spreadsheet'` | `vendor/dsh-harness/packages/document/tool-office/src/formats.ts:117` | `office_render {"input": "book.xlsx", "pages": [1]}` | same guard set: `sheet` on a non-spreadsheet (`:123`), `range` without `sheet` (`:124`), blank `sheet` (`:125`), `dpi` outside 24..600 (`:126`), non-distinct or non-positive `pages` (`:118`-`:119`) |
| `B12` | file result | `file` is the absolute temporary path in the kit's output store, with `format`, `bytes`, optional `pageCount`, `missingFonts`; the content text tells the model to copy it with the shell now | `operation === 'convert'` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:404` | `office_convert {"input": "book.xlsx", "format": "pdf"}` | default for both `office_convert` and `office_recalculate`; the else arm is `kit.recalculate` (`:412`), and the dispatch is on the tool, never on `format` |
| `B13` | format not available for this input | failure `cannot convert "<input>" to <format>: this file converts to <list>` naming that family's formats | `!accepted.includes(args.format)` | `vendor/dsh-harness/packages/document/tool-office/src/formats.ts:139` | `office_convert {"input": "notes.docx", "format": "xlsx"}` → `this file converts to pdf, docx, odt, txt` | table `CONVERSION_OUTPUTS` (`formats.ts:22`); the schema admits all nine formats (`src/index.ts:103`), so only this runtime check narrows them; `inputFamily` refuses PDF for convert (`formats.ts:102`) |
| `B14` | remote workspace refusal | failure `cannot <op> "<path>": converted files are not available when the workspace is on a remote host`, before the kit runs | `ctx.fs.processPathFromHostPath(kit.outputDirectory) === undefined` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:396` | SSH workspace calling `office_convert` | rendering still works on a remote workspace; only the file-producing tools need a readable Host output store |
| `B15` | output owner falls back to the caller | the temporary file is owned by the calling Session, so it is deleted when that conversation ends instead of when the subagent tree root ends | `error instanceof SubagentError && error.code === 'UNAUTHORIZED'` | `vendor/dsh-harness/packages/document/tool-office/src/index.ts:385` | a subagent whose tree root was already disposed converts a file | normal owner is `subagents.rootOf(agent)` (`:382`); without a `subagents` service every Agent owns its own output (`:380`) |

Excluded from the table, with reason:

- `if (agent === undefined)` (`src/index.ts:228`) — defensive: the registration is conditional, so `execute` only runs inside a step tool set; the message is a guard, not a path a caller selects.
- `if (!(error instanceof OfficeKitError)) return error` (`src/index.ts:291`) — pass-through with no Office-specific behaviour; the caller sees the underlying service's text.
- `codeOf(cause) !== 'FS_TOO_LARGE'` (`src/index.ts:276`) — re-labelled into the same `cannot <op> "<path>"` failure class as `B06`; only the reason text differs.
- `image.png.byteLength > limits.maxImageBytes` (`src/index.ts:340`) — the per-image second bound of `B09`'s clamp; same failure class and same selection advice.
- `mediaType === 'image/gif'` (`src/index.ts:361`) — unreachable on the public surface: attachment normalization stores only PNG, JPEG, or WebP (`src/content.ts:15`).

## Selection paths

```mermaid
flowchart TD
  E1(["cordis.yml mounts the plugin"]) --> P1{"z.array(z.string().pattern(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)).min(1)<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:53"}
  P1 -- "rejects" --> B05["B05 config rejected at load"]
  P1 -- "accepts" --> E2(["office tool call"])
  E2 --> P2{"marked.has(agent)<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:160"}
  P2 -- "false, and no Office tool in the request header" --> B01["B01 hidden: UNKNOWN_TOOL"]
  P2 -- "true" --> P3{"kit === undefined<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:230"}
  P3 -- "true" --> B06["B06 unavailable failure"]
  P3 -- "false" --> P4{"info === undefined<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:247"}
  P4 -- "true" --> B07["B07 not found / not a regular file"]
  P4 -- "false" --> P5{"current.version !== info.version<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:255"}
  P5 -- "true" --> B08["B08 source-changed"]
  P5 -- "false, office_render" --> P6{"!inputModalities.includes('image')<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:312"}
  P6 -- "true" --> B10["B10 route cannot view images"]
  P6 -- "false" --> P7{"family === 'spreadsheet'<br/>vendor/dsh-harness/packages/document/tool-office/src/formats.ts:117"}
  P7 -- "true" --> B11["B11 render selection rejected"]
  P7 -- "false" --> B09["B09 render succeeds, bounds clamped"]
  P5 -- "false, office_convert / office_recalculate" --> P8{"ctx.fs.processPathFromHostPath(kit.outputDirectory) === undefined<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:396"}
  P8 -- "true" --> B14["B14 remote workspace refused"]
  P8 -- "false" --> P9{"!accepted.includes(args.format)<br/>vendor/dsh-harness/packages/document/tool-office/src/formats.ts:139"}
  P9 -- "true" --> B13["B13 format not available"]
  P9 -- "false" --> P10{"error instanceof SubagentError && error.code === 'UNAUTHORIZED'<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:385"}
  P10 -- "true" --> B15["B15 caller owns the output"]
  P10 -- "false" --> B12["B12 file result, default"]
  E3(["skill tool result"]) --> P11{"skills.has(args.name)<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:148"}
  P11 -- "true" --> B02["B02 activated by skill result"]
  E4(["user/message with kind skill-invocation"]) --> P12{"agent?.session === session<br/>vendor/dsh-harness/packages/document/tool-office/src/index.ts:155"}
  P12 -- "true" --> B03["B03 activated by direct invocation"]
  E5(["agent/disposed"]) --> B04["B04 activation lost"]
```

## Invariants and traps

- `officeKit`, `attachments`, `llm`, and `subagents` are read with `ctx.get(...)` at each call, not through the injected proxy — enforced at `vendor/dsh-harness/packages/document/tool-office/src/index.ts:229`, `:320`, `:304`, `:379`. `inject` names only `['tools', 'fs', 'workingDirectory', 'agents']` (`:35`), so adding a required service without a `ctx.get` guard turns a missing service into a registration crash.
- The source read is one byte through `ctx.fs.readByteRange` before the kit can answer from cache (`src/index.ts:263`); removing it lets a cached result answer a call that has no read authority.
- Cache identity is `OfficeSourceKey(JSON.stringify([agent.session.id, ctx.fs.processPath(target)]))` (`src/index.ts:270`) — a change here collides two callers onto one cached result or splits one caller across two.
- `assertUnchanged` brackets the deferred read (`src/index.ts:274`, `:279`), and the compared `info.version` is the authorizing stat's from `:246`; a read that skips the second check can return bytes from a replaced file.
- All four render bounds are `Math.min(config.*, limits.*)` (`src/index.ts:334`-`:337`); a config value above the attachment store's limit is silently narrowed, and a selection beyond the resulting bound fails rather than truncating (`:340`).
- `office_render` alone is `isConcurrencySafe: () => true` (`src/index.ts:181`); the two file-producing tools are `false` (`:195`, `:210`) because they queue on the kit's foreground queue.
- Rendered images are committed through `attachments.saveImages` before the result returns (`src/index.ts:347`), so the `tool/result` event carries durable references that resume, fork, and replay restore.
- Content order is fixed: summary text, then one label and one image block per image, in document order (`src/content.ts:76`-`:87`); the conversion text is two lines with the copy instruction second (`src/content.ts:99`-`:100`).
- Every contribution goes through `ctx.on(...)` or `ctx.tools.register(...)` (`src/index.ts:145`, `:152`, `:157`, `:162`), so disposing the plugin fiber removes the tools.
- This package writes no workspace file: converted output exists only under `kit.outputDirectory` (`src/index.ts:396`) and reaches the workspace only through the model's shell call.

## Verify

From `vendor/dsh-harness`:

```
pnpm exec vitest run packages/document/tool-office/tests/activation.spec.ts
pnpm exec vitest run packages/document/tool-office
pnpm exec tsc -b packages/document/tool-office
```

## Nested package roots

None — this directory is a leaf: `src/` holds `index.ts`, `formats.ts`, and `content.ts`, and no deeper unit owns an entry point. The `officeKit` service this package delegates to is the sibling package `vendor/dsh-harness/packages/document/office-kit/`, which owns the conversion queue, limits, and output store.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/document/tool-office`
<!-- study:end -->
