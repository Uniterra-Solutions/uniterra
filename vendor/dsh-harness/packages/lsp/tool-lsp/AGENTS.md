# @deepseek-ai/dsh-tool-lsp

<!-- study:begin -->
## Scope

The model-facing `lsp` tool. It registers one read-only tool over the `ctx.lsp` capability seam, plus the system-prompt paragraph that tells the model when to reach for it. Callers get: four operations (`goToDefinition` / `findReferences` / `goToImplementation` / `hover`) selected by the `operation` argument; one-based UTF-16 cursor coordinates converted to the seam's zero-based positions; a hard requirement for a session workspace (no process-cwd fallback); a text result whose rendered size is capped without shrinking the structured value; and a tool-call timeout budget that `dsh-tool-call-timeout-policy` enforces. It hosts no language server — provider selection, server lifecycle, and failure codes belong to `dsh-lsp` and `dsh-lsp-stdio`.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `apply` | `ctx.plugin(ToolLsp, { maxLocations?, maxResultChars?, timeoutMs? })` | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:96` |
| Model tool `lsp` | `{ operation, file_path, line, character }` dispatched by the tool executor | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:108` |
| Tool `execute` | the executor calls `execute(args, exec)` with `exec.agent` and `exec.signal` | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:182` |
| System-prompt section `tool:lsp` | assembled prompt includes `LSP_PROMPT_TEXT` | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:102` |
| UI pending card | `presentCall(args)` → generic `search` card | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:186` |
| Exported helpers | `parseLspArgs`, `formatLocations`, `formatHover`, `renderUri`, `presentLspCall`, `LSP_OPERATIONS`, `DEFAULT_MAX_*` | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:31` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | config defaults | caps and timeout fall back to 100 locations, 16000 chars, 60000 ms | `maxLocations: z.number().default(DEFAULT_MAX_LOCATIONS)` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:66`); same default for `maxResultChars` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:67`) and `timeoutMs` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:68`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:66` | `ctx.plugin(ToolLsp, {})` | default path of `apply`; `timeoutMs` is also capped by `.max(MAX_TIMER_DELAY_MS)` |
| `B02` | invalid config | plugin load throws `tool-lsp: maxLocations must be a positive integer`; no `lsp` tool is registered | `!Number.isInteger(value) \|\| value < 1` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:235`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:235` | `ctx.plugin(ToolLsp, { maxLocations: 0 })` | timer variant at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:242` rejects `timeoutMs > MAX_TIMER_DELAY_MS`; the schemastery `.max` at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:68` runs earlier |
| `B03` | locations result | value `{kind:'locations', locations, resolvedWorkspaceUri}` with every acquired location; text is one `path:line:character` per location, grouped by file | `case 'locations':` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:195`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:195` | `{operation:'goToDefinition', file_path:'a.ts', line:1, character:1}` → text `a.ts:1:1` | default path of `execute` (3 of the 4 operations land here); `cross: dsh-lsp` owns `LSP_UNAVAILABLE` / `LSP_SERVER_EXITED`, raised inside `ctx.lsp.query` at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:188` and surfaced unchanged |
| `B04` | hover result | value `{kind:'hover', hover}` — `null` stays `null`; `range` present only when the provider sent one | `case 'hover':` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:207`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:207` | `{operation:'hover', …}` with provider `{kind:'hover', hover:{contents:'number'}}` | B12 renders the null case, B15 the absent range |
| `B05` | unknown operation | tool error `ToolArgsError` / `INVALID_ARGS`, message `operation must be one of …`; the seam is never queried | `!isOperation(args.operation)` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:49`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:49` | `{operation:'rename', …}` | the schema `enum` at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:116` is advisory; this check is the enforcement |
| `B06` | blank `file_path` | `INVALID_ARGS`, message `file_path must be a non-empty string` | `args.file_path.trim().length === 0` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:52`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:52` | `{file_path:'  ', …}` | whitespace-only counts as blank |
| `B07` | bad coordinate | `INVALID_ARGS`, message `line\|character must be a positive integer (one-based)`; no query issued | `!Number.isInteger(value) \|\| value < 1` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:70`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:70` | `{line:0, …}` or `{character:1.5, …}` | also rejects `NaN`/`Infinity`; the zero-based conversion runs only after this guard |
| `B08` | no session workspace | tool error `LspError` / `LSP_WORKSPACE_REQUIRED`; no cwd fallback | `workspaceRoot === undefined` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:185`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:185` | a call with no agent, so `exec.agent === undefined` at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:184` | `cross: dsh-working-directory` — the root comes from `ctx.workingDirectory.ensure`; relativization later uses the provider's `resolvedWorkspaceUri`, not this root |
| `B09` | empty locations | text `No results.`, `isError:false` | `locations.length === 0` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:93`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:93` | provider returns `{kind:'locations', locations: []}` | `findReferences` on an off-symbol position is the common trigger |
| `B10` | location count cap | text keeps the first `maxLocations` entries and appends `… N more location(s) omitted (limit M).`; the canonical value still holds every location | `omitted > 0` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:107`), with `omitted = locations.length - shown.length` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:95`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:107` | `maxLocations: 1` over two locations → `a.ts:1:1` plus the omission line | cap is presentation-only: `execute` maps all locations at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:198`, `formatLocations` slices at `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:94` |
| `B11` | result char cap | text longer than `maxResultChars` is cut and ends with `… locations\|hover truncated (limit N characters).`; at or under the cap it is returned verbatim | `text.length <= maxChars` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:126`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:126` | `maxResultChars: 5` with a long hover | checked before slicing: when the notice alone would exceed the cap the body is dropped entirely (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:128`) |
| `B12` | null hover | text `No hover information.`; value keeps `hover: null` | `hover === null` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:120`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:120` | provider returns `{kind:'hover', hover:null}` | null is a distinct result, not an error |
| `B13` | non-`file:` URI | location printed as the raw URI string | `!uri.startsWith('file:')` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:141`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:141` | a `jdt://contents/…` location | malformed `file:` URIs also stay verbatim, via the `new URL` throw at `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:147` and the decode guard at `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:159` |
| `B14` | URI outside workspace | inside the provider's workspace → workspace-relative path; outside → absolute path; the workspace root itself → `.` | ``relative === '..' \|\| relative.startsWith(`..${path.sep}`) \|\| path.isAbsolute(relative)`` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:163`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:163` | location `/other/b.ts` while `resolvedWorkspaceUri` is `/ws` → `/other/b.ts` | a target in a different path world renders as its own absolute path (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:160`); Windows worlds render `/`-separated (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:165`) |
| `B15` | hover range omitted | the returned `hover` object has no `range` key | `result.hover.range === undefined` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:214`) | `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:214` | provider `{kind:'hover', hover:{contents:'number'}}` → value without `range` | the output schema leaves the field optional at `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:160` |

Excluded, because the caller cannot tell which way they went: the two `assertNever` defaults (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:176`, `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:225`) are unreachable over closed unions; the `\0` guard in `filePath` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:172`) is display-only on URIs no provider emits; the `grouped` Map's insertion order (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:96`) fixes line ordering with no predicate; the `ctx.systemPrompt.section` and `ctx.tools.register` calls (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:102`, `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:108`) are unconditional effects, not branches.

## Selection paths

```mermaid
flowchart TD
  E1(["apply(ctx, config) — plugin load"])
  P1{"!Number.isInteger(value) || value < 1<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:235"}
  B01["B01 config defaults 100 / 16000 / 60000"]
  B02["B02 invalid config: load throws"]
  E1 --> P1
  P1 -- "true" --> B02
  P1 -- "false" --> B01

  E2(["lsp tool call — execute(args, exec)"])
  P3{"!isOperation(args.operation)<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:49"}
  P4{"args.file_path.trim().length === 0<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:52"}
  P5{"!Number.isInteger(value) || value < 1<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:70"}
  P6{"workspaceRoot === undefined<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:185"}
  P7{"switch (result.kind)<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:194"}
  B05["B05 unknown operation: INVALID_ARGS"]
  B06["B06 blank file_path: INVALID_ARGS"]
  B07["B07 bad coordinate: INVALID_ARGS"]
  B08["B08 no workspace: LSP_WORKSPACE_REQUIRED"]
  B03["B03 locations result"]
  B04["B04 hover result"]
  E2 --> P3
  P3 -- "true" --> B05
  P3 -- "false" --> P4
  P4 -- "true" --> B06
  P4 -- "false" --> P5
  P5 -- "true" --> B07
  P5 -- "false" --> P6
  P6 -- "true" --> B08
  P6 -- "false" --> P7
  P7 -- "case 'locations':" --> B03
  P7 -- "case 'hover':" --> B04
```

```mermaid
flowchart TD
  E3(["locations value from execute()"])
  P9{"locations.length === 0<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:93"}
  P10{"omitted > 0<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:107"}
  P11{"text.length <= maxChars<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:126"}
  B09["B09 No results."]
  B10["B10 count cap + omission marker"]
  B11["B11 result char cap"]
  N1["text returned verbatim"]
  E3 --> P9
  P9 -- "true" --> B09
  P9 -- "false" --> P10
  P10 -- "true" --> B10
  P10 -- "false" --> P11
  P11 -- "false" --> B11
  P11 -- "true" --> N1

  E4(["hover value from execute()"])
  P12{"hover === null<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:120"}
  P13{"result.hover.range === undefined<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:214"}
  B12["B12 No hover information."]
  B15["B15 hover range omitted"]
  N3["hover value with range"]
  E4 --> P12
  P12 -- "true" --> B12
  P12 -- "false" --> P13
  P13 -- "true" --> B15
  P13 -- "false" --> N3

  E5(["one location URI inside formatLocations"])
  P14{"!uri.startsWith('file:')<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:141"}
  P15{"relative === '..' || relative.startsWith('..${path.sep}') || path.isAbsolute(relative)<br/>vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:163"}
  B13["B13 URI kept verbatim"]
  B14["B14 absolute path outside workspace"]
  N4["workspace-relative path"]
  E5 --> P14
  P14 -- "true" --> B13
  P14 -- "false" --> P15
  P15 -- "true" --> B14
  P15 -- "false" --> N4
```

## Invariants and traps

- **The render caps never shrink the value.** `execute` maps every acquired location into the result (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:198`); only `formatLocations` slices for text (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:94`). Capping in `execute` would silently change the structured tool result.
- **Coordinates invert exactly once per direction.** Model one-based → zero-based at `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:59`; zero-based → one-based for display at `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:99` and `vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:100`. An off-by-one in either place is silent and yields a plausible neighbouring symbol.
- **Relativization uses the provider's `resolvedWorkspaceUri`, not the session cwd** (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:98`, fed from `vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:172`). A symlinked session cwd resolves to a different real path, so relativizing against the cwd would misclassify in-workspace locations as external.
- **Namespace plugin shape is load-bearing.** `inject` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:46`) survives only because there is no default export; adding one makes the Loader's `unwrapExports` collapse the module to `apply` (`vendor/dsh-harness/packages/lsp/tool-lsp/tests/load-path.spec.ts:1`).
- **Failures pass through typed, not caught.** `ToolArgsError` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/render.ts:50`) and `LspError` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:186`) are thrown; the executor preserves `{name, code}` on the tool result. Nothing in this directory handles them — not enforced locally.
- **`timeoutMs` must stay inside Node's timer range.** A larger value is rejected at load (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:242`) because Node clamps instead of scheduling the configured budget; the schema cap and this runtime assert both guard it.
- **Model-visible text is pinned verbatim:** `LSP_PROMPT_TEXT` (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:52`) and the tool description (`vendor/dsh-harness/packages/lsp/tool-lsp/src/index.ts:110`) reach every request; reword them only together with the snapshots that record them.

## Verify

```
pnpm vitest run packages/lsp/tool-lsp
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `locale/` is data and `tests/` holds the specs that pin the behaviours above.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only {base} HEAD -- vendor/dsh-harness/packages/lsp/tool-lsp`
<!-- study:end -->
