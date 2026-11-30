# @deepseek-ai/dsh-mcp-manager

<!-- study:begin -->
## Scope

The manager turns a server list into a live fleet: one `dsh-mcp-client` instance per enabled entry, from two sources (the volatile `config.servers` map the Loader/Settings owns, and entries plugins register for their own lifetime). Callers get (a) write-time refusal of entries the manager could not act on, (b) an aggregated per-server status registry published as the `mcp-manager/status` event and as `list()`/`watch()` views, (c) `restart`/`probe`/`watch` operations for a management surface through Remote, and (d) a fixed invariant that disposing the manager disposes every instance and its tools. Connection, reconnect, templates, and credentials stay in `dsh-mcp-client`; this package owns entry validation, instance lifecycle, and status aggregation only.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Config row `servers` (cordis.yml / profile patch / Settings write) | `- id: mcp` + `name: '@deepseek-ai/dsh-mcp-manager'` + `config.servers.{name}…` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:195` |
| Loader volatile update (Settings persisted a write) | `ctx.on('loader/volatile-update', …)` → reconcile | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:252` |
| `ctx.mcpManager.register(name, entry)` (plugin contribution, returns disposer) | `mcpManager.register('github', { transport: 'stdio', command: 'npx' })` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:288` |
| `ctx.mcpManager.list()` (local consumers; also the body of `watch`) | `mcpManager.list()` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:269` |
| `watch(signal)` — Remote `mode: 'stream'` | Remote subscribe; frames are `McpManagedServerView[]` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:313` |
| `restart(name)` — Remote | `mcpManager.restart('github')` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:347` |
| `probe(name, options)` — local; `probeFromClient(name, signal)` — Remote `probe` | `mcpManager.probe('github', { timeoutMs: 5000 })` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:379` |
| Event `mcp-manager/status` (`name`, `status`), parallel mode | `ctx.on('mcp-manager/status', (name, status) => …)` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/types.ts:46` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | entry field rules by transport | the write is refused with the offending field named; no instance is created | `z.union(['stdio', 'streamable-http']).required()` — `enabled` default `true`, `startupTimeoutMs` default `30_000` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:88` | `servers.x = { transport: 'stdio', command: '', url: '' }` → `servers.x: a stdio server requires "command"` | `transport` has no default and a third value is a schema error; stdio arm `:133` requires `command` (`:134`) and refuses `url`/`headers` (`:137`,`:140`); http arm `:143` requires `url` (`:144`) and refuses `command`/`args`/`env`/`cwd` (`:147`,`:150`,`:153`,`:156`); checked at construction (`:223`), per settings write (`:244`) and at `register` (`:290`); entry key must match `SERVER_NAME_PATTERN` (`:130`, pattern `vendor/dsh-harness/packages/mcp/mcp-client/src/index.ts:52`) |
| `B02` | `stdio` instance mounts a child process | a child is spawned from `command`/`args`/`env`/`cwd`, with `${credential:…}` templates expanded by the client | `entry.transport === 'stdio'` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:587` | `{ transport: 'stdio', command: 'npx', args: ['-y', '@modelcontextprotocol/server-github'], env: { GITHUB_TOKEN: '${credential:GITHUB_TOKEN}' } }` → one child process, tools under namespace `x` | default path for stdio; the `else` arm `:597` builds the streamable-http client from `url`/`headers` with no child process; `expandTemplates: true` and `failOnStartupError: false` are fixed for both arms (`:577`–`:578`); `closeTimeoutMs`/`toolCallTimeoutMs` are forwarded only when present (`:579`–`:580`), otherwise mcp-client defaults apply |
| `B03` | malformed template token | the write is refused; the entry never reaches the client | `!TOKEN_EXACT.test(occurrence[0])` | `vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:45` | `env.GITHUB_TOKEN: '${credential:}` → `servers.x.env.GITHUB_TOKEN: "${credential:}" is not a template token — use ${credential:REF}` | cross: `dsh-mcp-client` carries the predicate (`!TOKEN_EXACT.test(occurrence[0])`); local call site `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:160` iterates `command`, each `args[i]`, each `env` value, `cwd` (`:106`–`:112`), else `url` and each header (`:114`–`:117`) |
| `B04` | invalid reconnect policy | the write is refused; the instance is never mounted with a policy that would fail at mount | `resolveReconnectPolicy(entry.reconnect, `${path}.reconnect`)` | `vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:87` | `servers.x.reconnect = { initialDelayMs: 5000, maxDelayMs: 1000 }` → `servers.x.reconnect.initialDelayMs must be less than or equal to maxDelayMs` | cross: `dsh-mcp-client` carries the predicate; local call site `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:163`; also refuses unknown keys (`connection.ts:73`), out-of-range delays (`:81`,`:84`) and `maxAttempts` (`:90`) |
| `B05` | unchanged entry keeps its live instance | tools and connection status stay exactly as they were; no unmount, no remount, no event | `!record.retired && entry !== undefined && deepEqualJson(entry, record.entrySnapshot)` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:462` | re-save Settings with no edit to `github`, add a new server `slack` → `slack` mounts, `github`'s tools never drop | the default path of every reconcile; this is what makes a fleet-wide re-reconcile cheap |
| `B06` | changed or removed entry is retired | that one instance unmounts (its tools disappear), its in-flight probes abort, and a changed entry is re-mounted | `!deepEqualJson(record.entrySnapshot, entries[name])` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:426` | edit `servers.github.command` and commit → `github` tools vanish and re-register; `slack` untouched | runs on every config write and `loader/volatile-update` before the queued reconcile (`:423`–`:430`); probe cancellation is `retire` (`:405`–`:409`) |
| `B07` | disabled entry | entry stays listed, no instance, status `{ state: 'disabled' }` | `!entry.enabled` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:472` | `servers.github.enabled = false` → `list()` still contains `github` with `status.state === 'disabled'` | `enabled` defaults `true` (`:95`); `restart` on a disabled entry also just publishes `disabled` (`:488`); `list()` synthesizes the same status for an entry that never mounted (`:275`) |
| `B08` | activation failure | status becomes `{ state: 'failed', reason: 'load', lastError }` and the instance is removed | `await this.unmount(name, record)` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:521` | an entry whose `serverName` collides with a statically composed `mcp-client` still fails activation → `status.reason === 'load'` | the failed/load status is published only when cleanup confirmed; otherwise `unmount` already published `failed`/`cleanup` (`:534`); `failOnStartupError: false` (`:577`) keeps ordinary connection errors out of this path — they arrive on the status cell instead |
| `B09` | incomplete cleanup is retained forever | status `{ state: 'failed', reason: 'cleanup', result }`, the record is kept, and no remount or `restart` succeeds until the Host restarts | `record.failure !== undefined` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:534` | a stdio server that never confirms closure on dispose → `restart('github')` keeps throwing `cleanup for "github" is incomplete; restart the Host` (`:484`) | mount skips such records (`:471`); the first diagnostic wins and unconfirmed closure sticks (`:543`–`:545`); `mcp-client`'s `failed`/`unclosed-generation` status is mapped into exactly this status (`:509`–`:512`); a removed entry with this failure stays in `list()` with `configured: false` |
| `B10` | registration refused | `register` throws; nothing is registered and the disposer is never returned | `Object.hasOwn(this.config.servers.get(), name) \|\| this.registrations.has(name)` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:293` | `register('github', …)` while `servers.github` exists → `mcp-manager: server "github" is already configured or registered` | a disposed manager throws first (`:292`); the entry is validated before the name check, so an invalid entry throws too (`:289`–`:290`); registration installs under `ctx.effect` (`:291`) |
| `B11` | settings write takes a registered name | the whole config write is refused; the document keeps its previous servers | `name => registrations.has(name)` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:245` | a plugin has registered `slack`; Settings adds `servers.slack` → write rejected `servers.slack: a plugin already registers this server name — rename the entry key` | only for the manager's own entry (`fiber !== owner` returns early, `:242`); the two guards (`:245`, `:293`) are what keep `entries()`'s merge (`:419`) collision-free — remove either and a registered entry silently shadows the configured one |
| `B12` | probe refused | `probe` rejects; no connection attempt is made and the live instance is untouched | `record.retired \|\| !deepEqualJson(entry, record.entrySnapshot)` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:388` | `probe('github')` immediately after an edit but before reconcile settles → `configuration for "github" is changing` | other refusals: disposed (`:380`), unknown name (`:382`), retained cleanup failure (`:389`); caller abort ends only that probe (`:392`); a disabled entry can be probed by design (`:370`–`:372`); probe results also write status — cleanup failure publishes `failed`/`cleanup` (`:396`) |
| `B13` | restart of an unknown server | throws; no instance is disposed | `this.entries()[name] === undefined` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:350` | `restart('nope')` → `mcp-manager: unknown server "nope" — it is neither configured nor registered` | default path: the record is unmounted then a fresh instance mounted with a fresh reconnect budget (`:481`–`:492`), serialized behind every queued lifecycle operation (`:349`); cleanup-incomplete throws instead of rebuilding (`:484`) |
| `B14` | `watch` stream | first frame is the complete list, every later status/entry change re-sends the complete list, the stream ends on caller abort or manager dispose | `while (!aborted())` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:327` | subscribe, then disable a server → two frames: the full list before and after | `dirty = true` makes the first frame immediate (`:319`); wake is per subscriber (`:324`) and the manager's lifetime abort ends every stream (`:209`,`:413`) |
| `B15` | `list()` for a server with no recorded status | an enabled entry reports `{ state: 'connecting', attempt: 0 }`, a disabled one reports `{ state: 'disabled' }` | `entries[name]?.enabled ? { state: 'connecting', attempt: 0 } : { state: 'disabled' }` | `vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:275` | fresh Host, `servers.github` enabled, no status yet → `list()[0].status.state === 'connecting'` | default path of `list()`; the name set is entries plus retained instance records (`:271`), so a removed server with an incomplete cleanup appears with `configured: false`; a configured or registered name shadows nothing here because duplicates are refused at `:245` and `:293` |

Excluded, because the caller cannot tell which way they went: the stale-entry mount guard (`vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:496`) and the late-activation guards (`:502`, `:518`, `:520`) only decide whether the next reconcile does the work again; the failure logging in `schedule` (`:439`) and in the status-listener catch (`:563`) change no field; the `retired` early returns in `publish` (`:507`) suppress callbacks for an instance that is already gone from every view.

## Selection paths

```mermaid
flowchart TD
  E1(["Config entry servers key: cordis.yml row, profile patch, or Settings write"])
  E2(["plugin: ctx.mcpManager.register(name, entry)"])
  P1{"z.union(['stdio', 'streamable-http']).required()<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:88"}
  P2{"assertTemplateSyntax(value, where)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/templates.ts:45"}
  P3{"resolveReconnectPolicy(entry.reconnect, ...)<br/>vendor/dsh-harness/packages/mcp/mcp-client/src/connection.ts:87"}
  P4{"name => registrations.has(name)<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:245"}
  P5{"!entry.enabled<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:472"}
  P6{"!record.retired && entry !== undefined && deepEqualJson(entry, record.entrySnapshot)<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:462"}
  P7{"!deepEqualJson(record.entrySnapshot, entries[name])<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:426"}
  P8{"entry.transport === 'stdio'<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:587"}
  P9{"await this.unmount(name, record)<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:521"}
  P10{"record.failure !== undefined<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:534"}
  P11{"Object.hasOwn(this.config.servers.get(), name) || this.registrations.has(name)<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:293"}
  B01["B01 field rules refused"]
  B02["B02 stdio child process"]
  B03["B03 template token refused"]
  B04["B04 reconnect policy refused"]
  B05["B05 unchanged entry keeps instance"]
  B06["B06 changed entry rebuilt"]
  B07["B07 disabled, no instance"]
  B08["B08 failed / load"]
  B09["B09 failed / cleanup retained"]
  B10["B10 registration refused"]
  B11["B11 settings name collision refused"]
  E1 --> P1
  P1 -- "field set violated" --> B01
  P1 -- "fields legal" --> P2
  P2 -- "not a token" --> B03
  P2 -- "token" --> P3
  P3 -- "out of bounds" --> B04
  P3 -- "valid" --> P4
  P4 -- "yes" --> B11
  P4 -- "no" --> P5
  P5 -- "yes" --> B07
  P5 -- "no" --> P6
  P6 -- "yes: keep it live" --> B05
  P6 -- "no: retire, then reconcile" --> P7
  P7 -- "yes" --> B06
  P7 -- "no" --> P8
  P8 -- "yes" --> B02
  P8 -- "no: streamable-http client" --> P9
  B02 --> P9
  P9 -- "activation rejected, cleanup confirmed" --> B08
  P9 -- "cleanup incomplete" --> P10
  P10 -- "yes" --> B09
  E2 --> P11
  P11 -- "yes" --> B10
  P11 -- "no: enabled true" --> P8
```

```mermaid
flowchart TD
  E3(["Remote restart(name)"])
  E4(["Remote probe(name, options)"])
  E5(["Remote watch(signal)"])
  E6(["ctx.mcpManager.list()"])
  P12{"this.entries()[name] === undefined<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:350"}
  P13{"record.retired || !deepEqualJson(entry, record.entrySnapshot)<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:388"}
  P14{"!aborted()<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:327"}
  P15{"entries[name]?.enabled ? connecting : disabled<br/>vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:275"}
  B12["B12 probe refused"]
  B13["B13 restart: unknown server"]
  B14["B14 watch stream"]
  B15["B15 list synthesizes a status"]
  R1["unmount then mount a fresh instance (:481)"]
  R2["probeServer on a separate client (:393)"]
  R3["stream ends (:329)"]
  R4["the recorded status"]
  E3 --> P12
  P12 -- "yes" --> B13
  P12 -- "no" --> R1
  E4 --> P13
  P13 -- "yes" --> B12
  P13 -- "no" --> R2
  E5 --> P14
  P14 -- "yes" --> B14
  P14 -- "no" --> R3
  E6 --> P15
  P15 -- "no recorded status" --> B15
  P15 -- "status recorded" --> R4
```

## Invariants and traps

- Statuses are published only on change and only while the manager is live: dropping the dedupe (`vendor/dsh-harness/packages/mcp/mcp-manager/src/index.ts:559`) floods every `watch` subscriber, and dropping the stop guard (`:561`) emits after teardown. A status for a server that has no entry and no retained instance is silently dropped (`:557`) — that is why a cleanly removed server disappears from `list()`/`watch` instead of lingering.
- A retained cleanup failure is not clearable in-process: mount skips it (`:471`), `remount` throws (`:484`), so the only recovery is a Host restart. Do not "fix" that by clearing `record.failure` before unmount confirms, because `retainCleanupFailure` (`:543`) is also what keeps the *first* diagnostic and a sticky `closeConfirmed: false`.
- Every lifecycle operation runs on one promise tail (`:446`–`:455`) and the tail never rejects (`:453`), so one failed reconcile cannot wedge the queue. Probes deliberately run outside the tail (`:390`–`:402`) and are aborted by `retire` (`:408`) before `unmount` awaits them (`:528`) — a probe that resolves after `retire` still writes status through `setStatus` (`:397`), which is why probe failures survive later connection updates.
- `entries()` merges configured then registered, registered last (`:419`). The two write-time guards (`:245`, `:293`) are the only thing preventing a registered entry from silently shadowing a configured one; the merge has no conflict handling of its own.
- Children mount under the manager's own context (`:500`), so disposing the manager fiber unwinds every instance and its registered tools — and `static inject = ['tools']` (`:199`) means the manager cannot load without a tool service; a composition without one fails at load rather than degrading.
- `failOnStartupError: false` (`:577`) is load-bearing: it keeps an unreachable server out of the `failed`/`load` path and lets the connection status cell report it. Flipping it to `true` routes every unreachable enabled entry through `:517`–`:521`, unmounting the instance instead of reporting it.
- Entry validation happens at construction (`:223`), per settings write (`:244`), and at `register` (`:290`) — never at mount. `toClientConfig` therefore assumes its input already passed (`:585`–`:586`); a caller that constructs entries some other way gets a mcp-client schema error at mount, not a manager diagnostic.
- The `servers` map is `volatile` (`:195`–`:197`), so the manager is not remounted on a Settings write: reconciliation must be driven by `loader/volatile-update` (`:252`) and the `internal/config` listener (`:240`–`:248`). Any new entry source must call `entriesChanged` itself (`:297`, `:301`) or its servers never mount.
- `watch` has no per-subscriber snapshot cache: it re-reads `this.list()` on every wake (`:332`), so a slow subscriber coalesces frames but can never see a partial fleet.

## Verify

From the project root; all commands run inside the vendored workspace:

```
cd vendor/dsh-harness
pnpm exec vitest run packages/mcp/mcp-manager/tests/manager.spec.ts      # mocked client: lifecycle, probe, registration, teardown
pnpm exec vitest run packages/mcp/mcp-manager/tests/composition.spec.ts  # real Loader + ConfigEditor profile: Settings write, hot-add, invalid edit refused
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; `tests/` holds fixtures and specs and owns no entry point. The behaviour behind `B02`, `B03`, `B04`, `B08` and `B09` lives in the sibling `vendor/dsh-harness/packages/mcp/mcp-client/`, which owns its own branch inventory.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/mcp/mcp-manager`
<!-- study:end -->
