# @deepseek-ai/dsh-settings (`packages/settings/settings`)

<!-- study:begin -->
## Scope

`ctx.settings` is the Host-side user-settings service. From every active profile entry's schemastery
`Config` it derives a form descriptor — serialized form schema, resolved value, inherited base, raw user
section, monotonic revision, and (on request) secret slots — and it accepts field edits that are merged,
reset, or path-addressed into the active profile's Cordis patch through `configEditor`. Its callers are the
remote settings controller and configuration UIs; business plugins keep reading their own `Config`
references, so this unit owns validation, defaulting, and persistence ordering, not the values' meaning.
The same directory ships the structural `redactSecrets` walker that removes `role('secret')` fields before a
value crosses the wire, plus the schema projection helpers the descriptors are built from.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| service read | `ctx.settings.describe({ redactSecrets: true })` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:302` |
| merge write | `ctx.settings.update('first', { count: 5 })` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:348` |
| reset write | `ctx.settings.replace('first', {})` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:358` |
| path write | `ctx.settings.mutate('first', [{ op: 'set', path: ['count'], value: 5 }])` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:368` |
| page policy | `ctx.settings.configure({ auto: false }, ctx.fiber)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:266` |
| document surface | `ctx.settings.prepareDocument()` / `ctx.settings.documentPath` / `ctx.settings.writable` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:296` |
| event `app-boot/config-reload` | app-boot emits the event; handler calls `invalidate()` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:234` |
| boot-time legacy import | mounting the plugin runs `importLegacyDocument()` after the Loader settles | `vendor/dsh-harness/packages/settings/settings/src/index.ts:235` |
| exported walker | `redactSecrets(schema, value)` | `vendor/dsh-harness/packages/settings/settings/src/redact.ts:106` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | entry not describable | entry is absent from the returned list; it gains no revision and emits nothing | `schema === undefined \|\| entry.fiber === undefined` (continues `\|\| entry.fiber.runtime === null \|\| entry.fiber.state !== FiberState.ACTIVE` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:307`) | `vendor/dsh-harness/packages/settings/settings/src/index.ts:306` | entry `first` disabled by `disabled: true` before `describe()` | `schema` is `entry.fiber?.runtime?.Config` narrowed to `schema !== undefined && 'toJSON' in schema` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:428` |
| `B02` | namespace without live fields | active entry with no `.volatile()` field is absent from the list | `if (form === undefined) return []` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:309` | plugin whose `Config` is `z.object({ ordinary: z.string() })` | `volatileForm` returns `undefined` when no field is live (`vendor/dsh-harness/packages/settings/settings/src/schema.ts:44`) |
| `B03` | revision bumped | revision is `0` on the first read and `+1` on every changed raw config or page policy; `settings/document-updated` is emitted | `previous?.raw !== raw \|\| previous.autoGenerate !== autoGenerate` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:316` | second `describe()` after `update('first', { count: 5 })` | formula at `vendor/dsh-harness/packages/settings/settings/src/index.ts:314`, emit at `vendor/dsh-harness/packages/settings/settings/src/index.ts:317` |
| `B04` | unchanged re-read (default) | revision stays the same and no event fires | `if (previous?.raw !== raw \|\| previous.autoGenerate !== autoGenerate)` is false — neither inequality holds, so no `settings/document-updated` event and the revision is unchanged | `vendor/dsh-harness/packages/settings/settings/src/index.ts:316` | two consecutive `describe()` calls with no write between them | default read path, also taken by `describe({ redactSecrets: true })` |
| `B05` | redacted view | `value`, `base`, `user` carry no `role('secret')` field and `secrets` sidecar is present | `options?.redactSecrets ? redacted.value : value` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:328` | `describe({ redactSecrets: true })` on an entry whose `token` is set | base/user redacted at `vendor/dsh-harness/packages/settings/settings/src/index.ts:329-330`; sidecar at `vendor/dsh-harness/packages/settings/settings/src/index.ts:331` |
| `B06` | plain view (default) | raw values including secrets, and no `secrets` key | `options?.redactSecrets` is `undefined` (negation of `vendor/dsh-harness/packages/settings/settings/src/index.ts:328`) | `vendor/dsh-harness/packages/settings/settings/src/index.ts:328` | `describe()` | default; the remote controller always passes `true` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:103`) |
| `B07` | base is raw inherited | `base` shows the inherited layer's raw values when they cannot resolve | `} catch (_error) {` around `return resolveConfig(runtime, inherited)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:216` | profile override supplies a required field the inherited layers lack | `return inherited` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:218` |
| `B08` | base is resolved inherited (default) | `base` is the inherited layer with schema defaults and runtime hooks resolved | `return resolveConfig(runtime, inherited)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:215` | ordinary inherited layer that resolves cleanly | default whenever the catch above does not fire |
| `B09` | autoGenerate policy | `autoGenerate` follows the owning instance's registered policy and is `true` when none is registered | `this.presentations.get(entry.fiber.ctx.fiber)?.auto ?? true` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:312` | plugin calls `configure({ auto: false })` for its own fiber | default `true`; keyed by `entry.fiber.ctx.fiber`, not `entry.fiber` |
| `B10` | form projection | returned values hold only form fields; a single-key `__jsExpr` object is kept whole instead of being flattened | `schema.type === 'object' && value !== null && typeof value === 'object' && !isExpression(value)` | `vendor/dsh-harness/packages/settings/settings/src/schema.ts:60` | `{ nested: { __jsExpr: 'ctx.live' } }` | `isExpression` at `vendor/dsh-harness/packages/settings/settings/src/schema.ts:51`; `plainConfig` detaches volatile references at `vendor/dsh-harness/packages/settings/settings/src/schema.ts:11` |
| `B11` | secret schema envelope | serialized form schema carries no default and no required flag for a `role('secret')` field | `if (node.meta.role === 'secret') { delete node.meta.default; delete node.meta.required }` | `vendor/dsh-harness/packages/settings/settings/src/schema.ts:23` | `z.string().role('secret').default('hidden').required()` | keeps a client from learning a secret's default |
| `B12` | unknown namespace | write rejects with `No configurable plugin entry "<ns>"`; the patch file keeps its bytes | `if (entry === undefined \|\| schema === undefined) throw new Error(\`No configurable plugin entry "${ns}"\`)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:385` | `update('missing', {})` | lookup is `configEditor.entries().find(row => row.options.id === ns)` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:383`); duplicate ids and nested Includes are excluded upstream (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:39-44`) |
| `B13` | no live fields | write rejects with `Plugin entry "<ns>" has no volatile fields` | `if (form === undefined) throw new Error(\`Plugin entry "${ns}" has no volatile fields\`)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:387` | `update('first', {})` against a schema with only ordinary fields | occurs after the entry resolves, so `B12` wins when the entry is missing |
| `B14` | explicit path not volatile | `mutate` rejects with `Config field "<path>" is not volatile` | `if (path.length && !isVolatilePath(schema, path)) throw new Error(\`Config field "${path.join('.')}" is not volatile\`)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:389` | `mutate('first', [{ op: 'unset', path: ['ordinary'] }])` | `isVolatilePath` walks `schema.dict` to a `.volatile()` ancestor (`vendor/dsh-harness/packages/settings/settings/src/schema.ts:74-78`); update/replace pass no paths |
| `B15` | namespace vanished mid-write | write rejects with `Plugin entry "<ns>" is no longer configurable` after the lock is taken | `if (descriptor === undefined) throw new Error(\`Plugin entry "${ns}" is no longer configurable\`)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:393` | entry disabled by an external patch edit between `describe()` and the write | the callback re-runs `describe()`, whose filters (`vendor/dsh-harness/packages/settings/settings/src/index.ts:306`) hide it |
| `B16` | stale revision | rejects with `SettingsConflictError` carrying `code = 'SETTINGS_CONFLICT'`, `expected`, `actual` | `if (expected !== undefined && descriptor.revision !== expected) {` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:394` | two concurrent `update('first', ..., revision)` calls with the same `revision` — one wins, one rejects | class at `vendor/dsh-harness/packages/settings/settings/src/index.ts:45-64`; checked inside `configEditor.edit`'s file lock (`vendor/dsh-harness/packages/settings/settings/src/index.ts:391`) |
| `B17` | non-plain write root | `TypeError` `Config $ contains a non-plain root` | `if (!isPlainObject(root)) throw reject('a non-plain root', '$')` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:136` | `update('first', [])` | runs before persistence: `cloneJsonShaped` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:349`, `:359`, `:399` |
| `B18` | non-JSON write value | `TypeError` `Config <path> contains <label>`; nothing is written | `if (!Number.isFinite(value)) throw reject('a non-finite number', path)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:141` | `update('first', { count: NaN })` | circular `vendor/dsh-harness/packages/settings/settings/src/index.ts:145`; Date/BigInt/`undefined` array entry through `vendor/dsh-harness/packages/settings/settings/src/index.ts:163`; object `undefined` entries are skipped at `vendor/dsh-harness/packages/settings/settings/src/index.ts:157` |
| `B19` | update merges | patch merges recursively into the current section; arrays and scalars replace wholesale | `mergeLayers(current, input)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:350` | `update('first', { nested: { live: 8 } })` keeps the sibling `ordinary` | default `update` path; recursion/replacement predicate at `vendor/dsh-harness/packages/settings/settings/src/index.ts:176` |
| `B20` | replace resets | every volatile field returns to the inherited base and the supplied section is merged on top | `mergeLayers(base, input)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:360` | `replace('first', {})` after `update('first', { count: 7 })` | default `replace` path; `base` is the inherited layer (`vendor/dsh-harness/packages/settings/settings/src/index.ts:398`), so a reset cannot pin inherited defaults; the patch row is removed when the result equals inherited (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:119-125`) |
| `B21` | mutate set | value written at the path; missing plain-object containers are created | `if (op.op === 'set') return applyPathOp(value, op, schema)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:370` | `mutate('first', [{ op: 'set', path: ['list', '0', 'name'], value: 'renamed' }])` | default `mutate` op; walker at `vendor/dsh-harness/packages/settings/settings/src/index.ts:86-110` |
| `B22` | mutate unset on an array element | the element is removed and later indexes shift down | `if (Array.isArray(parent)) return applyPathOp(value, op, schema)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:372` | `mutate('first', [{ op: 'unset', path: ['list', '1'] }])` | splice only at the array leaf: `if (rest.length === 0 && op.op === 'unset') result.splice(index, 1)` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:97`); a deeper path edits inside the element |
| `B23` | mutate unset on an object field | field returns to its inherited value when one exists, otherwise the key is deleted | `inherited === undefined ? op : { op: 'set', path: op.path, value: inherited }` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:374` | `mutate('first', [{ op: 'unset', path: ['count'] }])` where the inherited layer has `count: 2` | inherited lookup is own-property only (`member(..., true)` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:373`); the empty path resolves to `base`, so `unset []` resets the section |
| `B24` | array index out of range | `TypeError` `Config array index "<head>" is out of range` | `if (!/^(0\|[1-9][0-9]*)$/.test(head) \|\| (Number(head) > value.length \|\| Number(head) === value.length && (rest.length > 0 \|\| op.op === 'unset')))` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:92` | `mutate('first', [{ op: 'set', path: ['list', '2'], value: 'x' }])` on a one-element list | append at `index === length` is allowed for `set` and rejected for `unset` (`rest.length > 0` also rejects) |
| `B25` | result root not an object | `TypeError` `Config root must be a plain object` | `if (!isPlainObject(result)) throw new TypeError('Config root must be a plain object')` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:108` | `mutate('first', [{ op: 'set', path: [], value: [] }])` | `set []` replaces the whole section; only a plain object survives |
| `B26` | missing intermediate defaults | a path through an absent container starts from the schema default at that node | `const value: unknown = input === undefined ? node?.meta.default : input` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:90` | `set ['providers', 'one', 'endpoint']` with `providers` absent | child schema picked at `vendor/dsh-harness/packages/settings/settings/src/index.ts:102` (`node?.dict?.[head] ?? node?.inner`) |
| `B27` | raw siblings preserved | ordinary fields and `!!js` expressions already in the raw config survive the write | `return mergeLayers(strip(raw, form), next) as Record<string, unknown>` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:421` | raw `ordinary: !!js "'expression-value'"` alongside a `count` write | `strip` deletes only volatile subtrees (`vendor/dsh-harness/packages/settings/settings/src/index.ts:411-419`) |
| `B28` | non-volatile key in the result | write rejects with `Config field "<path>" is not volatile` before persisting | `if (isPlainObject(child) && field !== undefined) validatePaths(child, field, target)` with `else throw new Error(...)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:406` | `update('first', { ordinary: 'changed' })` | throw at `vendor/dsh-harness/packages/settings/settings/src/index.ts:407`; volatile subtrees skip the loop at `vendor/dsh-harness/packages/settings/settings/src/index.ts:403` |
| `B29` | duplicate page policy | second `configure` for the same fiber throws `Settings presentation is already configured for this plugin instance` | `if (this.presentations.has(fiber)) throw new Error('Settings presentation is already configured for this plugin instance')` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:268` | `configure({ auto: true })` after a successful `configure({ auto: false })` | policy is keyed by `owner.ctx.fiber` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:267`) |
| `B30` | disposer removes only its policy | an older disposer is a no-op after re-registration, so the current policy stays | `if (this.presentations.get(fiber) !== policy) return` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:273` | call the first `dispose()` after a second `configure({ auto: false })` | every accepted configure returns its own disposer (`vendor/dsh-harness/packages/settings/settings/src/index.ts:272-276`) |
| `B31` | reload schedules a refresh | `app-boot/config-reload` queues one coalesced `describe()` on a microtask, which emits `settings/document-updated` for changed entries | `ctx.on('app-boot/config-reload', () => { this.invalidate() })` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:234` | profile patch edited externally, app-boot emits the reload | queue at `vendor/dsh-harness/packages/settings/settings/src/index.ts:282` |
| `B32` | refresh skipped | no `describe()` and therefore no event while a refresh is already queued, after disposal, or when the service fiber is not `ACTIVE` | `if (this.scheduled \|\| this.closed) return` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:280` | emit the reload, then dispose the settings fiber before the microtask runs | second guard at `vendor/dsh-harness/packages/settings/settings/src/index.ts:284`; `closed` set by the effect at `vendor/dsh-harness/packages/settings/settings/src/index.ts:233` |
| `B33` | document surface | `writable` is always `true`; `documentPath`/`prepareDocument()` return the config-editor patch path without creating it | `get writable(): boolean { return true }` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:290` | `prepareDocument()` on a profile whose patch file does not exist yet | default document surface; `documentPath` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:292`, `prepareDocument` at `vendor/dsh-harness/packages/settings/settings/src/index.ts:296`; the controller hardcodes `hasDocument: true` (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:105`) |
| `B34` | no legacy document | nothing renamed, written, or logged | `if (!existsSync(path)) return` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:244` | harness home without `settings.yaml` | default for a fresh profile |
| `B35` | legacy section imported | section written into the entry named by the map, and the remaining sections continue | `const ns = LEGACY_SECTION_ENTRIES[section] ?? section` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:249` | `settings.yaml` with `ui-onboarding: {...}` → entry `ui-settings-general` | map at `vendor/dsh-harness/packages/settings/settings/src/index.ts:201-206`; `shell` maps to `pwsh-sandbox` on `win32` and `bash-sandbox` elsewhere (`vendor/dsh-harness/packages/settings/settings/src/index.ts:205`); the file is renamed before the loop (`vendor/dsh-harness/packages/settings/settings/src/index.ts:246`) |
| `B36` | legacy section rejected | warning logged, section stays only in `<path>.imported`, later sections still import | `} catch (error) {` around `await this.update(ns, values)` | `vendor/dsh-harness/packages/settings/settings/src/index.ts:252` | `first: { ordinary: rejected }` — `ordinary` is not volatile | warnings at `vendor/dsh-harness/packages/settings/settings/src/index.ts:253-254`; the import writes through `update()` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:251`), so every write gate above applies |
| `B37` | legacy import aborted | error logged, boot continues, no section imported | `.catch((error: unknown) => { ctx.logger.error(error) })` on the Loader-settled promise | `vendor/dsh-harness/packages/settings/settings/src/index.ts:235` | `<home>/settings.yaml.imported` exists as a directory, so `rename` fails | rename at `vendor/dsh-harness/packages/settings/settings/src/index.ts:246`; an empty document renames with no writes (`sections ?? {}` loop at `vendor/dsh-harness/packages/settings/settings/src/index.ts:248`) |
| `B38` | secret slot stripped | secret field absent from the value and one `{ path, set }` recorded | `if (node.meta?.role === 'secret') {` | `vendor/dsh-harness/packages/settings/settings/src/redact.ts:53` | `{ apiKey: 'sk-live' }` against `z.string().role('secret')` | `set: value !== undefined` at `vendor/dsh-harness/packages/settings/settings/src/redact.ts:54` |
| `B39` | union/intersect/transform walked | every branch is visited, so a secret declared by one alternative is still removed | `case 'union':` | `vendor/dsh-harness/packages/settings/settings/src/redact.ts:87` | value under `z.union([z.object({ token: secret }), z.object({ token })])` | intersect/transform at `vendor/dsh-harness/packages/settings/settings/src/redact.ts:88-91` |
| `B40` | malformed container passes through | non-container value returned unchanged and no secret slots are invented for it | `if (!isRecord(value)) return value` | `vendor/dsh-harness/packages/settings/settings/src/redact.ts:75` | `{ providers: 'not-a-dict' }` | default walk outcome; array equivalent at `vendor/dsh-harness/packages/settings/settings/src/redact.ts:84` |
| `B41` | duplicate secret positions merged | one `secrets` entry per path; `set` is `true` when any visit saw a value | `positions.set(key, { ...secret, set: secret.set \|\| previous?.set === true })` | `vendor/dsh-harness/packages/settings/settings/src/redact.ts:113` | a union branch declaring the same `token` path twice, one branch holding a value | map keyed by `JSON.stringify(secret.path)` (`vendor/dsh-harness/packages/settings/settings/src/redact.ts:111`), result at `vendor/dsh-harness/packages/settings/settings/src/redact.ts:115` |

Conditionals deliberately not given a row: `schema !== undefined && 'toJSON' in schema`
(`vendor/dsh-harness/packages/settings/settings/src/index.ts:428`) only narrows the Config schema, whose
effect is `B01`; `Object.hasOwn(merged, key)` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:180`)
is how `B19` merges, not a separate outcome; the second invalidate guard
(`vendor/dsh-harness/packages/settings/settings/src/index.ts:284`) has the same observable as `B32`;
`visiting.has(value)` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:145`) and the
`entry === undefined` skip (`vendor/dsh-harness/packages/settings/settings/src/index.ts:157`) are the JSON
walk rules behind `B18`; `rest.length === 0 && op.op === 'unset'`
(`vendor/dsh-harness/packages/settings/settings/src/index.ts:97`) is the splice rule behind `B22`;
`key in properties` (`vendor/dsh-harness/packages/settings/settings/src/redact.ts:64`) preserves keys the
schema does not declare and changes no secret outcome; `node === undefined`
(`vendor/dsh-harness/packages/settings/settings/src/redact.ts:52`) is the same passthrough as `B40`; and
`node.meta.default !== undefined` (`vendor/dsh-harness/packages/settings/settings/src/schema.ts:24`)
redacts an ordinary default without changing its value.

## Selection paths

Terminals are the independent observable outcomes of one entry point: several are produced by one call
(`describe` returns one descriptor that is projected, redacted, and revised), so a path is the conjunction
that decides that outcome, not an exclusive branch of a request router.

```mermaid
flowchart TD
  E1(["ctx.settings.describe(options?)"])
  P1{"schema === undefined || entry.fiber === undefined<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:306"}
  P2{"form === undefined<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:309"}
  P3{"previous?.raw !== raw || previous.autoGenerate !== autoGenerate<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:316"}
  P4{"options?.redactSecrets<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:328"}
  P5{"catch around resolveConfig(runtime, inherited)<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:216"}
  B01["B01 entry omitted from the result"]
  B02["B02 namespace without live fields omitted"]
  B03["B03 revision bumped and event emitted"]
  B04["B04 unchanged revision, no event (default)"]
  B05["B05 redacted values and secrets sidecar"]
  B06["B06 raw values, no sidecar (default)"]
  B07["B07 base is raw inherited"]
  B08["B08 base is resolved inherited (default)"]
  B09["B09 autoGenerate = policy.auto ?? true (default)"]
  B10["B10 declared form fields only, !!js kept whole"]
  B11["B11 secret default and required stripped from schema"]
  E1 --> P1
  P1 -- "no" --> B01
  P1 -- "yes" --> P2
  P2 -- "no" --> B02
  P2 -- "yes" --> P3
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
  P2 -- "yes, included entry and options.redactSecrets" --> P4
  P4 -- "yes" --> B05
  P4 -- "no" --> B06
  P2 -- "yes, included entry" --> P5
  P5 -- "yes, resolveConfig threw" --> B07
  P5 -- "no" --> B08
  P2 -- "yes, policy lookup" --> B09
  P2 -- "yes, projection" --> B10
  P2 -- "yes, schema envelope" --> B11
```

```mermaid
flowchart TD
  E2(["ctx.settings.update / ctx.settings.replace / ctx.settings.mutate"])
  P1{"entry === undefined || schema === undefined<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:385"}
  P2{"form === undefined<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:387"}
  P3{"path.length && !isVolatilePath(schema, path)<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:389"}
  P4{"descriptor === undefined<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:393"}
  P5{"expected !== undefined && descriptor.revision !== expected<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:394"}
  P6{"!isPlainObject(root)<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:136"}
  P7{"!Number.isFinite(value)<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:141"}
  P8{"isVolatilePath(schema, target) for every key<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:403"}
  P9{"array index in range?<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:92"}
  B12["B12 unknown namespace rejected"]
  B13["B13 namespace without live fields rejected"]
  B14["B14 explicit path not volatile"]
  B15["B15 namespace gone mid-write"]
  B16["B16 stale revision (SETTINGS_CONFLICT)"]
  B17["B17 non-plain write root"]
  B18["B18 non-JSON write value"]
  B19["B19 update merged"]
  B20["B20 replace reset onto inherited base"]
  B21["B21 mutate set"]
  B22["B22 mutate unset removed array element"]
  B23["B23 mutate unset restored or deleted object field"]
  B24["B24 array index out of range"]
  B25["B25 result root not a plain object"]
  B26["B26 missing intermediate from schema default"]
  B27["B27 raw ordinary fields and !!js preserved"]
  B28["B28 non-volatile key in the result rejected"]
  E2 --> P1
  P1 -- "no" --> B12
  P1 -- "yes" --> P2
  P2 -- "no" --> B13
  P2 -- "yes" --> P3
  P3 -- "no" --> B14
  P3 -- "yes" --> P4
  P4 -- "no" --> B15
  P4 -- "yes" --> P5
  P5 -- "no" --> B16
  P5 -- "yes" --> P6
  P6 -- "no" --> B17
  P6 -- "yes" --> P7
  P7 -- "no" --> B18
  P7 -- "yes" --> P8
  P8 -- "no, a key outside every volatile subtree" --> B28
  P8 -- "yes, update: mergeLayers(current, input) at :350" --> B19
  P8 -- "yes, replace: mergeLayers(base, input) at :360" --> B20
  P8 -- "yes, mutate op=set at :370" --> B21
  P8 -- "yes, mutate unset on an array at :372" --> P9
  P9 -- "out of range" --> B24
  P9 -- "in range" --> B22
  P8 -- "yes, mutate unset on an object at :374" --> B23
  P8 -- "yes, intermediate input undefined at :90" --> B26
  P8 -- "yes, result not a plain object at :108" --> B25
  P8 -- "yes, strip(raw, form) then merge at :421" --> B27
```

```mermaid
flowchart TD
  E3(["ctx.settings.configure(presentation, owner?)"])
  E4(["event app-boot/config-reload"])
  E5(["ctx.settings.writable / documentPath / prepareDocument()"])
  E6(["boot: SettingsForms mounted"])
  E7(["redactSecrets(schema, value)"])
  P1{"this.presentations.has(fiber)<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:268"}
  P2{"this.scheduled || this.closed<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:280"}
  P3{"!existsSync(join(profile.home, 'settings.yaml'))<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:244"}
  P4{"update() rejects?<br/>vendor/dsh-harness/packages/settings/settings/src/index.ts:252"}
  P5{"node.meta?.role === 'secret'<br/>vendor/dsh-harness/packages/settings/settings/src/redact.ts:53"}
  P6{"case 'union' / 'intersect' / 'transform'<br/>vendor/dsh-harness/packages/settings/settings/src/redact.ts:87"}
  P7{"!isRecord(value)<br/>vendor/dsh-harness/packages/settings/settings/src/redact.ts:75"}
  B29["B29 duplicate page policy rejected"]
  B30["B30 disposer bound to its own policy"]
  B31["B31 reload schedules a coalesced describe"]
  B32["B32 refresh skipped (queued or disposed)"]
  B33["B33 writable true and document path returned"]
  B34["B34 no legacy document, no-op"]
  B35["B35 legacy section imported into mapped entry"]
  B36["B36 legacy section rejected and logged"]
  B37["B37 legacy import aborted and logged"]
  B38["B38 secret slot stripped and recorded"]
  B39["B39 union, intersect, transform walked"]
  B40["B40 malformed container passed through"]
  B41["B41 duplicate secret positions merged"]
  E3 --> P1
  P1 -- "yes" --> B29
  P1 -- "no, registration accepted, disposer guard at :273" --> B30
  E4 --> P2
  P2 -- "no" --> B31
  P2 -- "yes, queued, closed, or fiber not ACTIVE" --> B32
  E5 --> B33
  E6 --> P3
  P3 -- "yes" --> B34
  P3 -- "no" --> P4
  P4 -- "no" --> B35
  P4 -- "yes" --> B36
  E6 -- "rename or Loader-await failure at :235" --> B37
  E7 --> P5
  P5 -- "yes" --> B38
  P5 -- "no" --> P6
  P6 -- "yes" --> B39
  P6 -- "no" --> P7
  P7 -- "yes" --> B40
  P7 -- "no" --> B41
```

## Invariants and traps

- The stale-revision check runs inside `configEditor.edit`'s file-locked callback — `vendor/dsh-harness/packages/settings/settings/src/index.ts:391` and `vendor/dsh-harness/packages/settings/settings/src/index.ts:394`. Moving it before `edit` reopens the lost-update race: two callers would both pass the check against the revision they read.
- `write` calls `describe()` only after `configEditor.edit` resolves (`vendor/dsh-harness/packages/settings/settings/src/index.ts:423`), so `settings/document-updated` is published at the commit point. Emitting before the edit advertises a revision the patch file does not hold.
- `replace` derives its reset from `base`, never `current` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:360`), which is why a reset cannot pin inherited defaults into the user layer; persistence then deletes the form's config row when the result deep-equals the inherited layer (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:119-125`).
- `strip(raw, form)` runs before `mergeLayers` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:421`); that ordering is the only reason an ordinary `!!js` expression survives a volatile-field edit. Replacing `raw` with `next`, or validating before stripping, drops it.
- `cloneJsonShaped` runs before persistence for `update`, `replace`, and the write of `mutate` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:349`, `:359`, `:399`); a rejected input therefore never reaches the patch file. Admitting Dates or BigInts would let the YAML round-trip change the value silently.
- Redaction is caller opt-in: `describe()` without `{ redactSecrets: true }` returns secrets (`vendor/dsh-harness/packages/settings/settings/src/index.ts:328`). The remote surface must pass it (`vendor/dsh-harness/packages/api/settings-controller/src/index.ts:103`); nothing inside this service enforces that for local callers.
- `writable` is always `true` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:290`) while the wire type documents a `false` read-only state (`vendor/dsh-harness/packages/settings/settings/src/types.ts:58-59`). No implementation produces `false` — a documented state without a branch (finding, not enforced).
- The page policy is stored under `owner.ctx.fiber` in `configure` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:267`) but read under `entry.fiber.ctx.fiber` in `describe` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:312`); registering from a fiber that does not own the entry silently leaves `autoGenerate` at `true`.
- The legacy import renames the document before the first write (`vendor/dsh-harness/packages/settings/settings/src/index.ts:246`) and logs, rather than rethrows, a rename or Loader failure (`vendor/dsh-harness/packages/settings/settings/src/index.ts:235`); a retry needs the original file name restored by hand.
- `unset` of an object field restores the inherited value instead of only deleting the user override (`vendor/dsh-harness/packages/settings/settings/src/index.ts:374`); `unset []` therefore resets the whole section to the inherited layer rather than clearing it.
- Entries whose profile id is not unique are excluded from every read and write because `configEditor.entries()` filters duplicates (`vendor/dsh-harness/packages/boot/config-editor/src/index.ts:39-44`); a duplicate id is silently unconfigurable instead of erroring.

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/settings/settings/tests
pnpm run typecheck
```

The suite covers persistence and restart (`tests/configuration.spec.ts`), inheritance and composition
(`tests/configuration-inheritance.spec.ts`), form projection (`tests/schema.spec.ts`), redaction
(`tests/redact.spec.ts`), and file failures between validation and commit (`tests/editor-failures.spec.ts`).
`tests/configuration-fixture.ts` boots a real profile; no test mutates the vendored sources.

## Nested package roots

None — this directory is a leaf. `src/` is four modules behind one exports map entry, `locale/` is
translated display strings only, and `tests/` is the suite; no child owns an entry point of its own.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/settings/settings`
<!-- study:end -->
