# @deepseek-ai/dsh-http-proxy

<!-- study:begin -->
## Scope

This library answers one question per process — which outbound proxy, if any, a request URL goes through — and installs that answer where Node's built-in `fetch` will find it, so LLM, web-search, HTTP MCP, and subprocess traffic is routed without any caller importing this package. A caller gets back either a routed request (undici's global dispatcher swapped for a policy agent, or a caller-owned dispatcher built from the same matcher), a child-process environment overlay, an emptied overlay for replay, or a route record carrying the transport that decision assumed. A value the package cannot route is reported to the caller's sink and that scheme stays direct; nothing here throws on a bad proxy URL. It is a library rather than a plugin because transport policy has exactly one answer per process, so there is nothing to mount or scope.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| `installProxyFromEnvironment(env, report, options)` | `await installProxyFromEnvironment(options.environment, message => process.stderr.write(...))` in the `dsh` launcher, before the first plugin mounts (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:289`) | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:322` |
| `createRouteDispatcher(env, options)` | `createRouteDispatcher({ get: name => environment(name) }, { allowH2: true })` for a caller-owned transport (`vendor/dsh-harness/packages/experimental/liveshare/src/host/relay-fetch.ts:51`) | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:344` |
| `proxyRouteFor(url)` | `proxyRouteFor(new URL(target))` — exported, but no production caller in this snapshot; exercised only by `vendor/dsh-harness/packages/util/http-proxy/tests/install.spec.ts` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:80` |
| `proxyEnvironmentForChild()` | applied key-by-key into a spawn env in `scrubbedParentEnv()` (`vendor/dsh-harness/packages/subprocess/subprocess/src/index.ts:82`) | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:287` |
| `clearedProxyEnv()` | spread into a spawned child's env for recorded-session replay (`vendor/dsh-harness/packages/test-support/loader-smoke/src/index.ts:117`) | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:366` |
| pure policy subpath, `exports["./src/*"]` (`vendor/dsh-harness/packages/util/http-proxy/package.json:21`) | `import { PROXY_ENV_NAMES } from '../packages/util/http-proxy/src/policy.ts'` in the repo Vitest setup (`vendor/dsh-harness/scripts/test-proxy-environment.ts:28`); `proxyForUrl` and `resolveProxyPolicy` are exported the same way | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:338` |

## Branches

Sites and notes are project-root-relative. `resolveScheme` / `acceptProxyUrl` / `proxyForUrl` are the decision points for resolution and routing; `installGlobalProxy` and `proxyEnvironmentForChild` are the two observable outputs.

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | scheme's own variable wins | requests for that scheme tunnel through the exported URL, and the published env carries it | `if (own.kind === 'accepted') return own.value` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:194` | `HTTPS_PROXY=http://127.0.0.1:7897 dsh --profile headless "…"` | accepted arm of `resolveScheme`, called once per scheme at `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:312` and `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:315` |
| `B02` | rejected own slot stays direct | that scheme connects directly and never borrows another variable's proxy; the diagnostic reports why | `if (own.kind === 'rejected') return undefined` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:195` | `HTTPS_PROXY=socks5://127.0.0.1:1080` together with `ALL_PROXY=http://p:3128` → https direct | precedence: a rejection is not "unset", so it wins over the fallback chain |
| `B03` | HTTPS fallback chain | `https:` requests tunnel through `ALL_PROXY`, else through the HTTP proxy | `return fallbacks.find(value => value !== undefined)` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:196` | `HTTP_PROXY=http://127.0.0.1:7897` alone → https tunnels through it too | call sites `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:312` (`allValue`) and `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:315` (`allValue, httpProxy`); matches undici, which neither Node nor undici derives alone |
| `B04` | nothing resolved | policy is `DIRECT_POLICY` (`source: 'none'`, `noProxy: ''`); no dispatcher installed and no env written | `if (httpProxy === undefined && httpsProxy === undefined) return { policy: DIRECT_POLICY, diagnostics }` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:316` | launch with no proxy variable set | default of this unit; `createRouteDispatcher` then takes its direct `Agent` arm at `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:349` |
| `B05` | unparseable proxy value | one `report` message; that scheme stays direct | `if (parsed === null)` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:146` | `HTTPS_PROXY=not-a-url` → `HTTPS_PROXY is not a valid URL; connecting directly` | message names the variable, never the value; `acceptProxyUrl` returns `rejected` (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:152`) |
| `B06` | SOCKS proxy value | one `report` message naming SOCKS as unsupported; that scheme stays direct | `if (SOCKS_PROTOCOLS.has(parsed.protocol))` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:154` | `HTTPS_PROXY=socks5://127.0.0.1:1080` → https direct, message suggests an `http://` URL | kind `socks`; a non-SOCKS unsupported scheme takes the same shape with kind `invalid` at `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:162` |
| `B07` | loopback host | the request goes direct even though that scheme has a proxy and no bypass entry matches | `if (isLoopbackHost(url.hostname)) return undefined` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:341` | `https://127.0.0.2:8443/` with `HTTPS_PROXY` set | the whole `127.0.0.0/8`, `::1`, `0.0.0.0` and IPv4-mapped spellings match (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:257`); the published env only carries the four literals of `LOOPBACK_NO_PROXY` (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:33`) |
| `B08` | bypass-list match | the request goes direct when a `no_proxy` entry names the host or a parent domain | ``if (host === candidate \|\| host.endsWith(`.${candidate}`)) return true`` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:292` | `NO_PROXY=example.com` → `https://api.example.com/` direct | an entry with a port only matches that port (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:289`); `*` bypasses everything and short-circuits the loopback merge (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:208`) |
| `B09` | direct policy over an install | the global dispatcher becomes a plain `Agent` (so `fetch` stops tunnelling) and the user's own env values return for the window | `if (policy.source === 'none')` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:201` | launcher installed a proxied policy, then a test/embedded host installs a policy with no proxy for its window | with nothing installed first only `active` is recorded (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:206`); the proxied arms publish env before swapping (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:233`) |
| `B10` | per-origin proxied | that origin's requests tunnel through a `ProxyAgent` to the proxy URL | `if (proxy !== undefined) return new ProxyAgent({ ...passed, uri: proxy, ...h2 })` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:174` | `https://api.deepseek.com` under `HTTPS_PROXY=http://127.0.0.1:7897` | the per-origin factory calls `proxyForUrl` itself (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:173`), so the dispatcher and the route cannot disagree |
| `B11` | per-origin direct | that origin uses a plain `Pool`; no CONNECT is issued | `if (proxy === undefined) return undefined` | `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:340` | `http://example.com/` when only `HTTPS_PROXY` is set | the direct factory arm is `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:178`; also the outcome for every B07/B08 hit |
| `B12` | route with no install | `{ proxied: false }` even though proxy variables are exported, because nothing was installed in this process | `if (policy === undefined \|\| dispatcher === undefined) return DIRECT_ROUTE` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:83` | a worker thread, or a test calling `proxyRouteFor` before any install | default for this entry point; the proxied arm carries the installed dispatcher (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:85`), which is why the answer and its transport come from one read |
| `B13` | child keeps the user's value | the child env carries the exported value verbatim in both casings; a scheme the user never named gets the resolved value instead | `const named = field !== 'noProxy' && names.some(name => inherited[name] !== undefined)` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:296` | exported `https_proxy=socks5://127.0.0.1:1080` reaches a spawned `curl` unchanged | `noProxy` is excluded on purpose (`field !== 'noProxy'`), so the child always gets the merged resolved list (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:297`) |
| `B14` | child flag withheld | `NODE_USE_ENV_PROXY` is removed from the overlay, so a child Node connects directly instead of exiting on the refused value | `if (parsedByNode.some(name => overlay[name] !== undefined && !isSupportedProxyUrl(overlay[name])))` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:300` | the SOCKS value kept for `curl` in `B13` | `delete overlay.NODE_USE_ENV_PROXY` at `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:301`; non-Node children ignore the flag and still read the kept value |
| `B15` | no child overlay | `{}` — the spawn environment is left exactly as inherited | `if (policy === undefined \|\| policy.source === 'none' \|\| inherited === undefined) return {}` | `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:290` | a spawned MCP stdio server when no proxy was installed | default for this entry point; `inherited === undefined` also covers a proxied policy whose env snapshot was never taken |

Excluded, because the observability test or the trigger rule does not earn a row:

- the blank-value check in `readEnv` (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:115`) only decides which casing of the same variable supplies the value; the resolution outcome is one of `B01`–`B04`.
- the loop over `POLICY_ENV_NAMES` that publishes the policy (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:233`) is unconditional on the proxied arm; it has no predicate.
- `clearedProxyEnv` (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:367`) is a pure construction — one `undefined` per name, no decision.
- the `*` short-circuit in `withLoopback` (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:208`) is recorded inside `B08` instead of owning an adjacent row.

## Selection paths

```mermaid
flowchart TD
  E1(["installProxyFromEnvironment(env, report, options)"]) --> A1{"if (parsed === null)<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:146"}
  E4(["createRouteDispatcher(env, options)"]) --> A1
  A1 -- "unparseable" --> B05["B05 unparseable proxy value"]
  A1 -- "no" --> A2{"if (SOCKS_PROTOCOLS.has(parsed.protocol))<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:154"}
  A2 -- "socks" --> B06["B06 SOCKS proxy value"]
  A2 -- "no" --> R1{"if (own.kind === 'accepted') return own.value<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:194"}
  R1 -- "accepted" --> B01["B01 scheme's own variable wins"]
  R1 -- "no" --> R2{"if (own.kind === 'rejected') return undefined<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:195"}
  R2 -- "rejected" --> B02["B02 rejected own slot stays direct"]
  R2 -- "absent" --> R3{"return fallbacks.find(value => value !== undefined)<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:196"}
  R3 -- "fallback found" --> B03["B03 HTTPS fallback chain"]
  R3 -- "none" --> R4{"if (httpProxy === undefined && httpsProxy === undefined) return { policy: DIRECT_POLICY, diagnostics }<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:316"}
  R4 -- "yes" --> B04["B04 nothing resolved: DIRECT_POLICY"]
  R4 -- "no" --> I1{"if (policy.source === 'none')<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:201"}
  I1 -- "yes" --> B09["B09 direct policy over an install"]
  I1 -- "no" --> Q1{"const proxy = url.protocol === 'https:' ? policy.httpsProxy : url.protocol === 'http:' ? policy.httpProxy : undefined<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:339"}
  Q1 --> Q2{"if (proxy === undefined) return undefined<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:340"}
  Q2 -- "yes" --> B11["B11 per-origin direct Pool"]
  Q2 -- "no" --> Q3{"if (isLoopbackHost(url.hostname)) return undefined<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:341"}
  Q3 -- "yes" --> B07["B07 loopback host direct"]
  Q3 -- "no" --> Q4{"if (host === candidate || host.endsWith(`.${candidate}`)) return true<br/>vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:292"}
  Q4 -- "yes" --> B08["B08 bypass-list match direct"]
  Q4 -- "no" --> F1{"if (proxy !== undefined) return new ProxyAgent(...)<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:174"}
  F1 -- "proxied" --> B10["B10 per-origin proxied via ProxyAgent"]
  E2(["proxyRouteFor(url)"]) --> RR1{"if (policy === undefined || dispatcher === undefined) return DIRECT_ROUTE<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:83"}
  RR1 -- "yes" --> B12["B12 route with no install is direct"]
  RR1 -- "no" --> B10
  E3(["proxyEnvironmentForChild()"]) --> C1{"if (policy === undefined || policy.source === 'none' || inherited === undefined) return {}<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:290"}
  C1 -- "yes" --> B15["B15 empty child overlay"]
  C1 -- "no" --> C2{"const named = field !== 'noProxy' && names.some(name => inherited[name] !== undefined)<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:296"}
  C2 -- "named" --> B13["B13 child keeps the user's value"]
  C2 -- "not named" --> C3(["overlay[name] = resolved"])
  C3 --> C4{"if (parsedByNode.some(name => overlay[name] !== undefined && !isSupportedProxyUrl(overlay[name])))<br/>vendor/dsh-harness/packages/util/http-proxy/src/install.ts:300"}
  C4 -- "yes" --> B14["B14 NODE_USE_ENV_PROXY withheld"]
  C4 -- "no" --> K(["flag kept: child Node reads the published names"])
```

`B05` and `B06` branch off `acceptProxyUrl` before resolution and reach `B02`'s `rejected` arm from `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:152` and `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:160` — the diagnostic fires and the scheme is kept direct, so the graph draws them ahead of `B01`–`B03`.

## Invariants and traps

- A rejected candidate returns `undefined` for its scheme instead of falling through to the fallback chain (`if (own.kind === 'rejected') return undefined` at `vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:195`); editing that to `absent` would silently route a scheme through a proxy the user never named while the diagnostic still said direct.
- One matcher, one answer: the installed agent's per-origin factory calls `proxyForUrl` (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:173`) and does not re-parse the environment, so the dispatcher and `proxyRouteFor` cannot disagree. `undici`'s `EnvHttpProxyAgent` was rejected for exactly this reason (comment at `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:152`).
- `writeProxyEnv` snapshots every name before writing any, because Windows folds env names case-insensitively (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:135`); reading the uppercase spelling after writing the lowercase one would restore the policy instead of the user's environment.
- `inheritedProxyEnv` belongs to the outermost install (`previousInherited ?? snapshotProxyEnv()` at `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:99`); a nested install must not overwrite it, or every child of the process receives the normalized values as if the user had written them.
- Loopback is decided by the matcher, not the published list: `proxyForUrl` bypasses the whole `127.0.0.0/8` and the IPv4-mapped forms (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:257`), while the environment carries only four literals (`vendor/dsh-harness/packages/util/http-proxy/src/policy.ts:33`). A child using Node's own `NO_PROXY` matcher therefore does not bypass `127.0.0.2` — documented, not enforced by this package.
- Disposers must be called in reverse install order; the module-level `active` / `installed` / `inheritedProxyEnv` pair (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:23`) stores only one previous value, so an out-of-order dispose restores a stale dispatcher — not enforced.
- `createRouteDispatcher` never touches the global dispatcher and its caller owns closing the result (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:344`); `proxyRouteFor`'s proxied arm hands back the process-wide dispatcher, which the caller must never close (`vendor/dsh-harness/packages/util/http-proxy/src/install.ts:50`).
- `allowH2` is forwarded only when defined (`h2Options` at `vendor/dsh-harness/packages/util/http-proxy/src/install.ts:71`), so an unset option keeps undici's own HTTP/2 default rather than pinning HTTP/1.1.

## Verify

```
pnpm vitest run packages/util/http-proxy/tests/policy.spec.ts
pnpm vitest run packages/util/http-proxy/tests
```

`install.spec.ts` asserts that a real `fetch()` reaches a loopback proxy, which is the cross-version coupling with undici's global-dispatcher symbol (README dev note, `vendor/dsh-harness/packages/util/http-proxy/README.md:123`).

## Nested package roots

None — this directory is a leaf; `src/` holds only `index.ts`, `install.ts`, and `policy.ts`, and no deeper unit owns an entry point. `tests/` is suite-owned, not a package root.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/util/http-proxy`
<!-- study:end -->
