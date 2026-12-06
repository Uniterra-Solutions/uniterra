# pdd-study round plan — vendor/dsh-harness (dsh-v0.2.2-rc.5)

Project root: /Users/tszkinlai/uniterra
Studied tree: vendor/dsh-harness (vendored upstream deepseek-ai/deepseek-harness @ dsh-v0.2.2-rc.5, commit 9c2670d3bce5275e0d1610272958121af87787bb)
Recorded commit: 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 @ 2026-12-01

## Scope

Round 1: every pnpm workspace member of the vendored dsh tree that is a product package or app.
packages/_/_/package.json 374
apps/*/package.json 5
total 379

## Excluded from the round plan (workspace members that are not product packages)

| Path                                  | Kind                              | Why excluded                                                            |
| ------------------------------------- | --------------------------------- | ----------------------------------------------------------------------- |
| vendor/dsh-harness/vendor/*           | rescoped third-party Cordis repos | vendored upstream third-party binding layer; studied upstream, not ours |
| vendor/dsh-harness/native/system      | native addon (node-addon-system)  | Rust/C++ addon source, no TS entry point; build unit only               |
| vendor/dsh-harness/benchmarks         | private benchmark deps package    | measurement harness, no product entry point                             |
| vendor/dsh-harness/website            | VitePress documentation site      | docs projection, not product behaviour                                  |
| vendor/dsh-harness/python/sdk-runtime | python deploy manifest            | dependency manifest for the Python runtime distribution                 |

## Round 1

379 subagents, one per member. Each writes {member}/AGENTS.md and reports nested package roots.

## Rounds 2..N

Planned from round 1's reports only (a nested root is defined by its own entry point, not by a folder name).

## Round 2 candidates reported by round 1 (batch 0)

Ten nested package roots, each with its own entry point:

- apps/desktop/{scripts,renderer,src/client}
- packages/api/{gateway,job-controller,session-controller,workspace-files}/src/client
- packages/boot/app-boot/{profile-resolution,config-schema}
- packages/client/file-upload/src/client

Two reported roots were rejected by their own subagent as already covered, with the
rows named (client/connection/src/client, client/shortcuts/src/client). Those are
recorded here as decisions, not omissions.

## Partial coverage (large members)

apps/desktop (74k), apps/web (95k), packages/api/session-controller (32k) and the
other >20k members report explicit unknown lists instead of rows for uncovered
areas. Those are honest gaps recorded in each file's report; a deeper pass per
entry point is round 3 work and is listed in the root index as a known gap.

## Round 2 (executed)

Twelve nested package roots were studied, one subagent each: apps/desktop
scripts, renderer and src/client; the api client faces (gateway,
job-controller, session-controller, workspace-files); app-boot
profile-resolution and config-schema; client/file-upload and
client/ui-attachment client faces; test-support/client-runtime/src/assembly.

They produced 146 rows and 40 parent/child contradictions. A reconciliation pass
routed them back: 9 parent files were corrected (28 claims) and 5 child files
were corrected where the parent's code reading was right (6 claims).

## Acceptance

Every file passed the mechanical checker after every pass (391 files, zero hard
findings): required sections, 7-cell rows, every site resolves under the
repository root, a verbatim quoted predicate per trigger, provenance naming the
unit, every branch id reachable in a mermaid edge. Every mermaid block was
rendered with mermaid-cli (391 files, 0 failures after the syntax repairs).
