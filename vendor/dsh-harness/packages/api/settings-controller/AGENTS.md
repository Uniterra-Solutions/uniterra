# api/settings-controller

<!-- study:begin -->
## Scope

Host owner of the two Typert Remote namespaces a browser configuration page calls: `settings` — redacted reads of every profile plugin entry, the settings service's three write operations, and native opening of the provider-owned settings document — and `credentials` — batched credential-reference describe plus value set/unset, where no method ever returns a stored value. Every method is wire hygiene over a service this package does not own: validation the generated codecs cannot express, field-by-field projection of provider results, and classification of seam refusals into stable `RemoteError` codes. Both namespaces stay registered while their provider is absent, so a missing provider is an `gateway/internal` at invocation with a mount hint, never a missing namespace.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Loader plugin (Host composition) | `- id: settings-controller` / `name: '@deepseek-ai/dsh-api-settings-controller'` | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:146` |
| Exported class (direct construction) | `new SettingsController(ctx, { openTextFile })` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:85` |
| Remote `settings.describe` | `ctx.remote.settings.describe()` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:98` |
| Remote `settings.update` | `ctx.remote.settings.update(ns, patch, expectedRevision)` — merges fields into the stored user section | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:116` |
| Remote `settings.replace` | `ctx.remote.settings.replace(ns, section, expectedRevision)` — resets live fields, then sets the supplied section | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:133` |
| Remote `settings.mutate` | `ctx.remote.settings.mutate(ns, ops, expectedRevision)` — applies path ops in order | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:152` |
| Remote `settings.openSettingsDocument` | `ctx.remote.settings.openSettingsDocument()` — the call's abort signal is the final positional argument, not a wire field | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:167` |
| Remote `credentials.describe` | `ctx.remote.credentials.describe(refs)` | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:84` |
| Remote `credentials.set` | `ctx.remote.credentials.set(ref, value)` | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:101` |
| Remote `credentials.unset` | `ctx.remote.credentials.unset(ref)` | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:114` |

`settings.update`, `settings.replace`, and `settings.mutate` share one private `write` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:187`); their `mode` chain at `:200`-`:202` selects the seam operation and is excluded below. `credentials.set` and `credentials.unset` share one private `write` (`vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:143`).

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | construction registers both namespaces | `ctx.get('settingsController')` and `ctx.get('credentialsController')` are both defined; mount succeeds with no provider configured | no guard in the constructor body: `super(ctx, 'settingsController', { namespace: 'settings' })` and `ctx.plugin(CredentialsController)` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:86` | Web profile mounts the single `settings-controller` entry; both Remote namespaces resolve | default; the `credentials` namespace is a side effect of this constructor (`:88`), and `CredentialsController` is also independently mountable (`credentials.ts:70`) |
| `B02` | settings provider absent | any `settings` method throws `RemoteError` `gateway/internal` naming `@deepseek-ai/dsh-settings` and `@deepseek-ai/dsh-config-editor` as the mount fix | `if (settings === undefined)` — the true arm | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:218` | `new Context()` with no settings plugin, then `describe()` | cross: `@deepseek-ai/dsh-settings` owns the service registration read by `this.ctx.get('settings')` (`:217`); shared by all five `settings` methods |
| `B03` | describe: redacted namespace views | resolves `{ writable, hasDocument: true, namespaces }`, one redacted view per registered plugin entry | no refusal on this path (guard at `:218` false): `namespaces: settings.describe({ redactSecrets: true }).map(namespaceView)` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:103` | profile with a settings provider: `describe()` resolves with `hasDocument: true` | default; `hasDocument` is hardcoded, see traps. cross: `@deepseek-ai/dsh-settings` supplies `writable` and `describe({ redactSecrets: true })` |
| `B04` | describe row omits an absent layer | the namespace row has no `base` key (and independently no `user` key) when the provider left that layer undefined | `...descriptor.base === undefined ? {} : { base: descriptor.base as JsonValue }` (and the same ternary for `user` at `:55`) | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:54` | entry with no user override: row serializes as `{ns, schema, value, autoGenerate, applies, revision, secrets: []}` | data shape; one response can carry both kinds of row. cross: `@deepseek-ai/dsh-settings` decides whether the layer exists |
| `B05` | write: invalid namespace rejected | `RemoteError` `gateway/bad-request` with `details.issues`, before any provider work | `if (!parsed.success)` over `z.object({ ns: z.string().min(1) })` (`:27`) | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:194` | `update('', {}, undefined)` | precedence: parse runs before the provider lookup, so `update('', {}, undefined)` with no provider is `gateway/bad-request`, not `gateway/internal` |
| `B06` | write: stale revision | `RemoteError` `settings/conflict` with `details {ns, expected, actual}` | `if (conflict !== undefined)`, where `conflict` is the `SETTINGS_CONFLICT` shape matched at `:242`-`:245` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:259` | `update(ns, {model: 'stale'}, revisionReadEarlier)` after a concurrent write | cross: `@deepseek-ai/dsh-settings` owns `SETTINGS_CONFLICT`; detection is structural (`code`, `expected`, `actual`), never `instanceof` |
| `B07` | write: any other seam refusal | `RemoteError` `settings/rejected` carrying the seam's own message | the false arm of `if (conflict !== undefined)`; the `settings/rejected` error is built at `:267` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:259` | `update('missing', {}, undefined)` — provider throws `No configurable plugin entry "missing"` | default refusal; a non-`Error` throw is stringified by `messageOf` (`:230`) |
| `B08` | write committed but namespace vanished | `RemoteError` `gateway/internal` `settings namespace "<ns>" was disposed after the <mode>` | `if (descriptor === undefined)` on the post-write re-read | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:207` | a registrant disposes the entry while `settings.update` is in flight | only concurrent disposal reaches it; the write itself succeeded |
| `B09` | write committed | resolves the namespace's redacted view, re-read after the write | no guard on this path (guard at `:207` false): `const descriptor = settings.describe({ redactSecrets: true }).find(candidate => candidate.ns === namespace)`; view built at `:212` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:206` | `mutate('default-model', [{op: 'set', path: ['model'], value: 'next'}], revision)` resolves with `value.model === 'next'` | default for `update`, `replace`, and `mutate` |
| `B10` | document open cancelled | `RemoteError` `gateway/cancelled`; the native opener is not invoked when the abort lands before or during preparation | `if (isAborted(signal))` — true arm, at `:169` (before preparation), `:174` (preparation threw after an abort), `:177` (before open), `:182` (open threw after an abort) | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:169` | abort the controller's signal while `prepareDocument()` is pending: rejection is `gateway/cancelled` and the opener is never called | cross: `@deepseek-ai/dsh-api-gateway` puts the call signal in the final positional slot (`vendor/dsh-harness/packages/api/gateway/src/access.ts:51`) |
| `B11` | document preparation failed | `RemoteError` `gateway/internal` `settings document preparation failed: <message>` | the false arm of `if (isAborted(signal))` in the `prepareDocument` catch (`:173`); throws at `:175` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:174` | `settings.prepareDocument()` rejects with `Error('unreadable profile')` | the `cause` is attached in-process only (`:175`) |
| `B12` | native open failed | `RemoteError` `gateway/internal` `path open failed: <message>` | the false arm of `if (isAborted(signal))` in the opener catch (`:181`); throws at `:183` | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:182` | the editor command rejects with `Error('no editor')` | cross: `@deepseek-ai/dsh-native-command` owns `openNativeTextFile` (`:11`-`:13`) |
| `B13` | document opened | resolves `{ opened: true }` (`:180`) after the native editor accepts the document | `internals.openTextFile ?? openNativeTextFile` — the right-hand default | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:87` | Loader-mounted controller: `openSettingsDocument()` opens the profile patch in the platform editor | default; `hasDocument: true` (B03) advertises this path even when no document exists |
| `B14` | injected opener used | the supplied `openTextFile(path, signal)` runs instead of the native editor; still resolves `{ opened: true }` | `internals.openTextFile ?? openNativeTextFile` — the left-hand arm | `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:87` | `new SettingsController(ctx, { openTextFile })` in a host unit test; the spy receives the prepared path and the call signal | constructor-only seam: the Loader passes no `internals`, so production always takes B13 |
| `B15` | credentials: invalid payload | `RemoteError` `gateway/bad-request` with `details.issues`, before any provider work | `if (!parsed.success)` over `describeRequestSchema` / `setRequestSchema` / `unsetRequestSchema` (`:23`-`:27`) | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:32` | `set('not a var', 'sk-live')`, or `set('DEEPSEEK_API_KEY', '')` | cross: `@deepseek-ai/dsh-credentials` owns the reference grammar; the regex at `:22` restates it and must stay in sync |
| `B16` | credentials: batch over the fan-out bound | `RemoteError` `gateway/bad-request` for the whole batch | `refs: z.array(credentialRefSchema).max(MAX_DESCRIBE_REFS)` with `MAX_DESCRIBE_REFS = 64` (`:20`) | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:24` | `describe` with 65 valid names rejects; 64 names answer | policy limit; fixed, not profile configurable (README Known Limitations). Both this and the grammar check surface through the one `safeParse` at `:32` |
| `B17` | credentials provider absent | all three methods throw `RemoteError` `gateway/internal` naming the credential provider mount fix | `if (credentials === undefined)` | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:124` | controller mounted with no `@deepseek-ai/dsh-credentials` provider: `describe`, `set`, `unset` all fail the same way | cross: `@deepseek-ai/dsh-credentials`; shared by all three methods. Parse runs first, so an invalid payload still yields B15 |
| `B18` | describe answers the batch | resolves one map keyed by the requested names, values projected field by field | no refusal on this path (guards at `:32` and `:124` false): `const entries = await Promise.all(` fans out one provider read per reference; both optional fields present (`:48`) | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:88` | `describe(['DEEPSEEK_API_KEY', 'OPENAI_API_KEY'])` → `{DEEPSEEK_API_KEY: {configured: true, ...}, OPENAI_API_KEY: {configured: false, writable: true}}` | default; the fan-out is concurrent (`Promise.all`) |
| `B19` | credential row omits absent optional fields | the row has no `source` key (and independently no `masked` key) when the provider omitted it | `...info.source === undefined ? {} : { source: info.source }` (and the same ternary for `masked` at `:50`) | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:48` | unconfigured reference answers `{configured: false, writable: true}` with neither optional key | data shape; also what strips a provider's extra properties before they reach the wire |
| `B20` | set committed | resolves `void`; a later describe for the reference reports it configured | no throw on this path (catch at `:146` not taken): `await this.write(request.ref, () => credentials.set(branded, request.value))` | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:105` | `set('DEEPSEEK_API_KEY', 'sk-live')` | default for `set`; the value never returns on any path |
| `B21` | unset committed | resolves `void`; a later describe reports the reference unconfigured | no throw on this path (catch at `:146` not taken): `await this.write(request.ref, () => credentials.unset(branded))` | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:118` | `unset('DEEPSEEK_API_KEY')` | default for `unset` |
| `B22` | credential write refused | `RemoteError` `credential/rejected` with `details {ref}` and the provider's message | `catch (error: unknown)` around one branded write | `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:146` | a provider whose stored document no longer parses rejects `set` with `Error('the stored document no longer parses')` | cross: `@deepseek-ai/dsh-credentials` raises the refusal; a thrown non-`Error` is stringified (`:149`), and the details name only the reference |

Excluded, because the caller cannot observe a different outcome:

- the `if (mode === 'update')` / `else if (mode === 'replace')` / `else` chain (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:200`-`:202`) — it selects the seam operation by the exported method name, so the caller picks the arm by calling `update`, `replace`, or `mutate` (the Entry points table names each operation); it is not a predicate the caller can be surprised by;
- `error instanceof Error` in `messageOf` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:230`, mirrored at `credentials.ts:149`) — it changes only the text of a failure already covered by B07 and B22;
- `isAborted`'s body (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:31`) — a plain `signal.aborted` read; the decisions are its call sites, B10;
- `(descriptor.secrets ?? [])` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:57`) — normalizes an absent list to `[]`, the only legal value of a required view field;
- `credentialRef` branding (`vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:86`, `:103`, `:116`) — cannot throw after the schema narrowed the name, so it adds no caller-visible arm;
- `Promise.all` in `credentials.describe` (`vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:88`) — concurrency only; one failing read rejects the whole call (see traps), there is no partial map.

## Selection paths

```mermaid
flowchart TD
  E0(["Loader entry settings-controller / new SettingsController(ctx, { openTextFile })"])
  E1(["ctx.remote.settings.describe()"])
  E2(["ctx.remote.settings.update(ns, patch, expectedRevision)"])
  E3(["ctx.remote.settings.replace(ns, section, expectedRevision)"])
  E4(["ctx.remote.settings.mutate(ns, ops, expectedRevision)"])
  E5(["ctx.remote.settings.openSettingsDocument()"])
  P1A{"if (settings === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:218"}
  P1B{"if (settings === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:218"}
  P1C{"if (settings === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:218"}
  P2{"descriptor.base === undefined?<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:54"}
  P3{"if (!parsed.success)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:194"}
  P4{"catch (error: unknown)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:203"}
  P5{"if (conflict !== undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:259"}
  P6{"if (descriptor === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:207"}
  P7{"if (isAborted(signal))<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:169"}
  P8{"prepareDocument throws?<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:173"}
  P9{"if (isAborted(signal))<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:174"}
  P10{"if (isAborted(signal))<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:177"}
  P11{"openTextFile throws?<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:181"}
  P12{"if (isAborted(signal))<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:182"}
  P13{"internals.openTextFile supplied?<br/>vendor/dsh-harness/packages/api/settings-controller/src/index.ts:87"}
  B01["B01 construction registers both namespaces"]
  B02["B02 settings provider absent: gateway/internal"]
  B03["B03 describe: redacted views, hasDocument true"]
  B04["B04 describe row omits absent base/user"]
  B05["B05 gateway/bad-request: empty ns"]
  B06["B06 settings/conflict"]
  B07["B07 settings/rejected"]
  B08["B08 gateway/internal: namespace disposed"]
  B09["B09 write committed: new redacted view"]
  B10["B10 gateway/cancelled"]
  B11["B11 gateway/internal: preparation failed"]
  B12["B12 gateway/internal: path open failed"]
  B13["B13 document opened by the native editor"]
  B14["B14 document opened by the injected opener"]
  E0 -- "always" --> B01
  E1 --> P1A
  P1A -- "no" --> B02
  P1A -- "yes" --> P2
  P2 -- "yes, that layer absent" --> B04
  P2 -- "no, both present" --> B03
  E2 --> P1B
  E3 --> P1B
  E4 --> P1B
  P1B -- "no" --> B02
  P1B -- "yes" --> P3
  P3 -- "no" --> B05
  P3 -- "yes" --> P4
  P4 -- "no, write returns" --> P6
  P4 -- "yes" --> P5
  P5 -- "yes" --> B06
  P5 -- "no" --> B07
  P6 -- "no" --> B08
  P6 -- "yes" --> B09
  E5 --> P1C
  P1C -- "no" --> B02
  P1C -- "yes" --> P7
  P7 -- "yes" --> B10
  P7 -- "no" --> P8
  P8 -- "yes" --> P9
  P8 -- "no" --> P10
  P9 -- "yes" --> B10
  P9 -- "no" --> B11
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes" --> P12
  P11 -- "no" --> P13
  P12 -- "yes" --> B10
  P12 -- "no" --> B12
  P13 -- "yes" --> B14
  P13 -- "no, default" --> B13
```

```mermaid
flowchart TD
  E6(["ctx.remote.credentials.describe(refs)"])
  E7(["ctx.remote.credentials.set(ref, value)"])
  E8(["ctx.remote.credentials.unset(ref)"])
  P1{"if (!parsed.success)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:32"}
  P2{"refs.length over MAX_DESCRIBE_REFS, 64?<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:24"}
  P3{"if (credentials === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:124"}
  P4{"info.source and info.masked present?<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:48"}
  P5{"if (!parsed.success)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:32"}
  P6{"if (credentials === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:124"}
  P7{"catch (error: unknown)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:146"}
  P8{"if (!parsed.success)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:32"}
  P9{"if (credentials === undefined)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:124"}
  P10{"catch (error: unknown)<br/>vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:146"}
  B15["B15 gateway/bad-request: invalid payload"]
  B16["B16 gateway/bad-request: batch over 64 refs"]
  B17["B17 credentials provider absent: gateway/internal"]
  B18["B18 per-reference map, values excluded"]
  B19["B19 row omits absent source/masked"]
  B20["B20 set committed"]
  B21["B21 unset committed"]
  B22["B22 credential/rejected"]
  E6 --> P1
  P1 -- "no" --> P2
  P2 -- "yes" --> B16
  P2 -- "no" --> B15
  P1 -- "yes" --> P3
  P3 -- "no" --> B17
  P3 -- "yes" --> P4
  P4 -- "either absent" --> B19
  P4 -- "both present" --> B18
  E7 --> P5
  P5 -- "no" --> B15
  P5 -- "yes" --> P6
  P6 -- "no" --> B17
  P6 -- "yes" --> P7
  P7 -- "yes" --> B22
  P7 -- "no, write returns" --> B20
  E8 --> P8
  P8 -- "no" --> B15
  P8 -- "yes" --> P9
  P9 -- "no" --> B17
  P9 -- "yes" --> P10
  P10 -- "yes" --> B22
  P10 -- "no, write returns" --> B21
```

## Invariants and traps

- `describe()` hardcodes `hasDocument: true` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:102`); the settings provider exposes no such fact, and the browser client gates its "open document" control on the field (`vendor/dsh-harness/packages/client/ui-settings-general/src/client/settings-document-store.ts:94`). A profile with no document still advertises one; the failure surfaces later as B11.
- Every read is redacted at the source and re-projected field by field (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:48`, `:103`, `:206`; `vendor/dsh-harness/packages/api/settings-controller/src/credentials.ts:45`). The Gateway returns a business result without decoding it, so the projector is the only thing stopping a provider's extra enumerable properties from reaching the wire; a field added to a view type but not to the projector is silently dropped.
- Write order is parse, provider, seam op, re-read (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:194`, `:197`, `:200`, `:206`). An empty `ns` with no provider mounted is `gateway/bad-request` (B05), never `gateway/internal` (B02). The same precedence holds for credentials: parse (`credentials.ts:32`), brand (`:86`), provider (`:124`).
- Abort state is re-read after every await (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:174`, `:177`, `:182`) because the signal can fire while `prepareDocument` or the opener is pending; without those re-reads the failure would be classified `gateway/internal`. The opener only ever receives `settings.prepareDocument()`'s path (`:172`, `:179`) — no browser-supplied filesystem target reaches it.
- Conflict detection is structural, not `instanceof` (`settingsConflictOf`, `vendor/dsh-harness/packages/api/settings-controller/src/index.ts:240`-`:246`): the refusal is matched on `code === 'SETTINGS_CONFLICT'` plus numeric `expected` and `actual`, so an error object from another copy of the settings package still classifies. A refusal that carries the code but not both numbers degrades to B07.
- Read failures are unclassified. `describe()` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:99`) and `credentials.describe` (`credentials.ts:85`) wrap nothing, so a provider throw escapes as a raw error; only writes map refusals (B06, B07, B22). `credentials.describe` also rejects the whole batch when one reference's `describe` fails (`credentials.ts:88`).
- New failure codes must be declared where the wire types them: `gateway/*` belongs to `@deepseek-ai/dsh-typert-protocol` (`vendor/dsh-harness/packages/typert/protocol/src/types.ts:105`-`:109`), while `settings/rejected`, `settings/conflict`, and `credential/rejected` are augmented in `vendor/dsh-harness/packages/api/settings-controller/src/types.ts:16`, `:21`, `:27`. A code thrown without an augmentation entry fails to type at the `RemoteError` constructor.
- The `./remote` and `./typert` subpath exports in `package.json` resolve to build artifacts (`lib/typert.remote-client.*`, `lib/typert.host.*`) produced by the typert generator; they do not exist in a source-only checkout, so the caller-side proxy is only inspectable after `build:artifacts` — not enforced by this package.
- Mounting the default export registers `credentialsController` as a side effect (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:88`); a profile that disables the credentials provider must expect that service key to exist and fail at invocation (B17), not to be absent.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/api/settings-controller/tests
pnpm run typecheck
```

`tests/settings-controller.host.spec.ts` and `tests/credentials-controller.host.spec.ts` boot the controllers through real Cordis contexts; they cover every branch above except B08's disposed-namespace race, which the spec induces by removing the entry inside a mocked `settings.update`. The CI coverage gate is per-file 100% on `packages/*/*/src`, so a new arm here needs a test at the same time.

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point. `vendor/dsh-harness/packages/api/settings-controller/src/types.ts` declares only wire types and the module augmentation for the three package-owned failure codes, and the generated `lib/` artifacts are build output, not a unit.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/api/settings-controller`
<!-- study:end -->
