# @deepseek-ai/dsh-web-app

<!-- study:begin -->
## Scope

This member is the browser-surface bundle: it makes `dsh --profile web` into a served Web GUI. Callers are a terminal user invoking the `web` profile and an embedder importing the two Cordis function plugins. The `web-startup` plugin parses the web flag family into a `webStartup` service; the `web-app` plugin mounts the frontend dist fallback, decides the advertised application root (`publicUrl` or the listener origin), registers `DSH_WEB_URL`, and publishes readiness as a tokenized URL line and a default-browser handoff after the Loader tree settles and the required-entry audit passes. The bundle patch and its four preset files compose the profile's host rows, browser roster, and agent presets; they own no runtime code of their own.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Cordis plugin `web-startup` (export `./startup`) | `dsh --profile web [--host H] [--port P] [--tls-cert C --tls-key K] [--public-url U] [--trusted-host A…] [--no-open]` | `vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:91` |
| Cordis plugin `web-app` (package `main`) | mounted by the `web-runtime` row (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:201`) whenever `dsh --profile web` boots | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:186` |
| Bundle patch layer (`dsh.bundle.patch`) | `dsh --profile web` applies `cordis.patch.yml` then `standard`, `ptc`, `minimal`, `cordis` presets in manifest order | `vendor/dsh-harness/packages/bundle/web-app/package.json:49` |

`src/public-url.ts` is a leaf module for local imports (its own README says "not package API"); its predicate set is reached through `--public-url` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:109`) and through the `Config.publicUrl` transform (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:79`), so its rows (`B06`–`B13`) belong to the two plugins above.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | wildcard `--host` rejected | `program.error` prints `error: --host <host> is an unspecified (wildcard) address, which is not supported: …; bind one concrete IPv4 or IPv6 address instead`, exits 1, publishes no `webStartup`, so no listener binds | `if (options.host !== undefined && isWildcardHost(options.host))` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:95`) | `vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:95` | `dsh --profile web --host 0.0.0.0` | cross: `dsh-host-webserver` owns `isWildcardHost` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:192`) |
| `B02` | non-numeric `--port` rejected | `program.error` prints `error: --port must be a number, got "<value>"`, exits 1, no `webStartup` | `if (options.port !== undefined && !/^\d+$/.test(options.port))` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:98`) | `vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:98` | `dsh --profile web --port 80a` | `--port 0` passes (`\d+`) and lets the OS pick |
| `B03` | TLS pair published | `webStartup.tls = { certFile, keyFile }`; the `webserver` row serves HTTPS | `if (options.tlsCert !== undefined && options.tlsKey !== undefined)` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:102`) | `vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:102` | `--tls-cert ./chain.pem --tls-key ./key.pem` | cross: `dsh-host-webserver` consumes `tls` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:189`) |
| `B04` | unpaired TLS rejected | `program.error` prints `error: --tls-cert and --tls-key must be supplied together`, exits 1, no `webStartup` | `} else if (options.tlsCert !== undefined \|\| options.tlsKey !== undefined) {` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:104`) | `vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:104` | `dsh --profile web --tls-cert ./chain.pem` | |
| `B05` | default flag set published | `webStartup = { openBrowser: true, trustedHosts: [] }`; `host`/`port`/`tls`/`publicUrl` keys are absent, so the `webserver` row falls back to `127.0.0.1:3080` | absence of `--host`, `--port`, `--public-url`, `--tls-*`; `openBrowser: options.open` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:115`), `trustedHosts: options.trustedHost ?? []` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:120`); fallbacks `ctx.webStartup.host ?? '127.0.0.1'` and `?? 3080` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:188`) | `vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:114` | `dsh --profile web` | default; `--no-open` flips `openBrowser` here and is consumed by `B23` |
| `B06` | `publicUrl` whitespace/control rejected | caller gets `publicUrl must not contain ASCII whitespace or control characters`; at the CLI it becomes a usage error, at config it fails activation | `if (/[\u0000-\u0020\u007f]/u.test(value))` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:17`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:17` | `https://app.example/ui ` (trailing space) | first check, so it wins over later messages for a value failing several |
| `B07` | not an absolute HTTP(S) URL rejected | caller gets `publicUrl must be an absolute http or https URL of the form http(s)://host[/prefix]` | `if (!/^https?:\/\//iu.test(value))` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:20`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:20` | `/web/ui` | |
| `B08` | query or fragment rejected | caller gets `publicUrl must not include a query or fragment (? or #)` | `if (value.includes('?') \|\| value.includes('#'))` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:23`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:23` | `https://app.example/ui?x=1` | |
| `B09` | host-less URL rejected | caller gets `publicUrl must name a host after http:// or https://` | `if (authority === '')` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:29`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:29` | `https:///ui` | authority is the raw text before the first `/` or `\` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:28`) \|
| `B10` | credentials rejected | caller gets `publicUrl must not include credentials (a username or password before @, including an empty user)` | `if (authority.includes('@'))` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:32`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:32` | `https://user@example.com/` | |
| `B11` | unparseable URL rejected | caller gets `publicUrl must be an absolute http or https URL` | `if (url === null)` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:36`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:36` | `https://[broken/` | `URL.parse` result at `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:35` |
| `B12` | trailing slash added | accepted; returned `.href` ends in `/` | `if (!url.pathname.endsWith('/')) url.pathname += '/'` (`vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:37`) | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:37` | `https://app.example/ui` → `https://app.example/ui/` | scheme/host are lowercased by WHATWG parsing |
| `B13` | already normalized | accepted; `.href` returned unchanged | the quoted `if (!url.pathname.endsWith('/'))` above is false | `vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:37` | `https://app.example/` | default of the parser |
| `B14` | advertised root = `publicUrl` | the `dsh web:` line, the opened URL, `DSH_WEB_URL`, and `getAdvertisedUrl()` all name the configured public root; printed/opened forms carry the launch token | `publicUrl ?? ctx.webServer.getOrigin()` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:204`); config `publicUrl` has no default (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:79`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:204` | `--public-url https://proxy.example:8443/web` → `dsh web: https://proxy.example:8443/web/?token=…`, `DSH_WEB_URL=https://proxy.example:8443/web/` | invalid values rejected before this row by `B06`–`B11`; token added at `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:228` |
| `B15` | advertised root = bind origin | the same surfaces name `webServer.getOrigin()` (`http://<bind>:<port>`), parsed/opened forms with the launch token | `publicUrl` is `undefined` in `publicUrl ?? ctx.webServer.getOrigin()`; `config.publicUrl ?? undefined` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:189`) maps YAML `null` to unset | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:204` | no `--public-url`, loopback bind → `dsh web: http://127.0.0.1:4567/?token=…` | default; cross: `dsh-host-webserver` owns `getOrigin` |
| `B16` | activation refused for a zone-id bind | `apply` throws `web-app: bind address "<host>" carries an interface zone id, which no URL can express; pass --public-url with the root browsers actually reach it through`; the `web-runtime` row fails and no GUI is advertised | `if (publicUrl === undefined && bindUrlHost(boundHost) === undefined)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:191`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:191` | `--host fe80::1%lo` with no `--public-url` | cross: `dsh-host-webserver` owns `bindUrlHost` (`vendor/dsh-harness/packages/host/webserver/src/index.ts:231`); a loopback zone (`::1%lo`) is dropped instead and takes `B15` |
| `B17` | `DSH_WEB_URL` registered | the agent's shell environment carries `DSH_WEB_URL` equal to the clean advertised root | `if (config.surfaceContext)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:207`); key `surfaceContext` default `true` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:78`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:207` | default web launch → `DSH_WEB_URL=http://127.0.0.1:4567` | default; resolved per invocation at `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:214` |
| `B18` | `DSH_WEB_URL` omitted | no shell contribution named `web-runtime` is registered | `if (config.surfaceContext)` false (`surfaceContext: false`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:207` | a one-shot layer passing `surfaceContext: false` | |
| `B19` | no readiness side effect | neither the URL line nor a browser handoff happens | `if (config.printUrl \|\| handoffBrowser)` false (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:218`); `printUrl` default `true` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:77`), `openBrowser` default `true` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:76`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:218` | `printUrl: false, openBrowser: false` | nothing subscribes to `connection` |
| `B20` | readiness without a URL line | the "opening the default browser" line prints and the handoff runs, but no `dsh web: <url>` line appears | `if (config.printUrl)` false (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:230`) while the readiness gate is true | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:230` | `printUrl: false, openBrowser: true` | deliberate supervisor-only mode; the printed URL is the manual fallback |
| `B21` | URL line printed | `dsh web: <authenticatedUrl>` on stdout once readiness is reached | `if (config.printUrl)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:230`); key `printUrl` default `true` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:77`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:230` | default launch | default; token-bearing (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:228`); only after `B24`/`B26` pass |
| `B22` | browser handoff | prints `dsh web: opening the default browser; pass --no-open to disable` and invokes the OS opener with the authenticated URL | `if (handoffBrowser)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:233`); `handoffBrowser = config.openBrowser && !launchedThroughSsh(launchEnvironmentOf(ctx))` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:202`); `openBrowser` default `true` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:76`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:233` | default local launch | cross: `dsh-launch-environment` owns `launchedThroughSsh` (`vendor/dsh-harness/packages/util/launch-environment/src/index.ts:125`); the helper waits for the launcher only on win32 (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:91`) |
| `B23` | handoff suppressed | the URL line still prints when `printUrl` is true, but no browser opens | the quoted `config.openBrowser && !launchedThroughSsh(launchEnvironmentOf(ctx))` is false (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:202`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:202` | `--no-open`, or inherited `SSH_CONNECTION` / `SSH_TTY` | default arm for SSH; `--no-open` sets `openBrowser: options.open` (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:115`) |
| `B24` | immediate readiness without a Loader | the line/handoff happens during activation, with no tree settlement | `if (settled === undefined)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:245`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:245` | a hand-built `new Context()` with no `loader` service | |
| `B25` | readiness withheld on failed boot/audit | nothing is printed or opened; boot owns the failure diagnostic | `}).catch(() => {` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:255`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:255` | a required sibling entry rejects, or `auditStartupEntries` throws | cross: `dsh-app-boot` owns `auditStartupEntries` and the required-entry list (`vendor/dsh-harness/packages/boot/app-boot/src/index.ts:1173`); optional failures do not suppress |
| `B26` | readiness withheld after teardown | nothing is printed or opened, and no torn-down service is read | `if (connectionCtx.get('webServer') !== undefined && connectionCtx.get('connection') !== undefined)` false (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:253`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:253` | SIGTERM disposes the tree while boot is in flight | |
| `B27` | handoff failure diagnostic | `web-app: could not open the default browser because <reason>; use the dsh web URL printed at startup` on stderr; the server keeps serving | `void internals.openBrowser(authenticatedUrl).catch((error: unknown) => {` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:235`) | `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:235` | no desktop session, or the opener exits non-zero | reason text comes from `if (code !== 0)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:158`); win32 launcher wait at `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:91` |
| `B28` | desktop-gated rows skipped | `desktop-product-telemetry`, `product-analytics`, and `ui-sidebar-browser` do not mount: a web profile has no desktop telemetry/analytics and no sandboxed Browser tab | `disabled: !!js "ctx.get('profileContext')?.name !== 'desktop'"` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:39`) | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:39` | `dsh --profile web` | default for `web`/`custom-web`/no profile; same predicate at `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:51` and `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:321`; cross: `apps/cli` provides `profileContext` (`vendor/dsh-harness/apps/cli/src/profile-boot.ts:338`, type at `vendor/dsh-harness/packages/boot/app-boot/src/profile-context.ts:15`) |
| `B29` | desktop-gated rows mounted | the three rows above mount; the desktop profile gets telemetry, product analytics, and the Browser tab | the quoted `disabled` expression is false (the loader enables the row as declared) | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:39` | `dsh --profile desktop` | cross: `apps/cli` owns `profileContext` |
| `B30` | dependency-query row skipped | `workspace-dependencies` is absent, so Office tooling falls back to the user Python environment | `disabled: !!js "ctx.get('profileContext')?.name !== 'desktop' \|\| !process.env.DSH_PRIMARY_RUNTIME"` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:303`) | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:303` | web profile, or desktop with `DSH_PRIMARY_RUNTIME` unset/empty | default; cross: `apps/cli` owns `profileContext`, the launcher owns `DSH_PRIMARY_RUNTIME` |
| `B31` | dependency-query row mounted | `workspace-dependencies` mounts with `source: process.env.DSH_PRIMARY_RUNTIME` and queries the bundled runtime | the quoted `disabled` expression above is false | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:303` | desktop with `DSH_PRIMARY_RUNTIME` set | cross: `apps/cli` |
| `B32` | Office Python = `workspace-dependencies` | `skill-office` tells Office skills to use the bundled Desktop runtime | `pythonEnvironment: !!js "ctx.get('profileContext')?.name === 'desktop' && process.env.DSH_PRIMARY_RUNTIME ? 'workspace-dependencies' : 'user'"` (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:311`) | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:311` | desktop with `DSH_PRIMARY_RUNTIME` set | cross: `apps/cli` |
| `B33` | Office Python = `user` | Office skills use the user's Python environment | the quoted ternary at `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:311` takes its `'user'` arm | `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:311` | `dsh --profile web`, or desktop without `DSH_PRIMARY_RUNTIME` | default |
| `B34` | Windows shell family | `tool-bash`, `terminal-bash`, `persistent-bash` do not mount; `tool-pwsh`, `terminal-pwsh`, `persistent-pwsh` do | `disabled: !!js process.platform === 'win32'` (`vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:23`) | `vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:23` | `dsh --profile web` on Windows | mirror `disabled: !!js process.platform !== 'win32'` at `vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:26`; same pair in `vendor/dsh-harness/packages/bundle/web-app/presets/ptc.patch.yml:23`, `vendor/dsh-harness/packages/bundle/web-app/presets/ptc.patch.yml:26`, `vendor/dsh-harness/packages/bundle/web-app/presets/minimal.patch.yml:44`, `vendor/dsh-harness/packages/bundle/web-app/presets/minimal.patch.yml:62`, `vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:26`, `vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:29`; kind: environment |
| `B35` | POSIX shell family | the bash family mounts and the pwsh family does not | `disabled: !!js process.platform !== 'win32'` (`vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:26`) | `vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:26` | `dsh --profile web` on macOS or Linux | default on macOS/Linux; the quoted `process.platform === 'win32'` at `vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:23` keeps the bash rows enabled |
| `B36` | plugin-management tools skipped | `plugin_manager` and `plugin_market` tools are absent from the agent's catalog | `disabled: !!js "!ctx.get('profileContext')"` (`vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:134`) | `vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:134` | a host composition with no `profileContext` service | same predicate at `vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:137` and `vendor/dsh-harness/packages/bundle/web-app/presets/cordis.patch.yml:140`; cross: `apps/cli` |
| `B37` | plugin-management tools mounted | the two tools are in the catalog when the Host supplies an editable profile | the quoted `!ctx.get('profileContext')` expression is false | `vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:134` | `dsh --profile web` (profile context present) | cross: `apps/cli` |

Excluded, because the caller cannot tell them apart from a diagnostic or a guard: the plain-HTTP exposure `console.warn` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:197`) is logging only; the `ANNOUNCED_ROOTS` re-announcement guard (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:226`) is a once-per-root cache recorded as an invariant; the `resolveDistIndex` catch (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:127`) fires only when the declared `@deepseek-ai/dsh-web-frontend` dependency is missing from an install; the stderr forwarding and reason extraction inside `openBrowser` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:158`) fold into `B27`; `--help` dispatch is owned by `dsh-cmdline`; statically `disabled: true` base rows (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:518`) are constants; locale JSON and README files carry no runtime decision.

## Selection paths

```mermaid
flowchart TD
  E1(["dsh --profile web [--host H] [--port P] [--tls-cert C --tls-key K] [--public-url U]"])
  P1{"options.host !== undefined &amp;&amp; isWildcardHost(options.host)<br/>vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:95"}
  P2{"options.port !== undefined &amp;&amp; !/^\d+$/.test(options.port)<br/>vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:98"}
  P3{"options.tlsCert !== undefined &amp;&amp; options.tlsKey !== undefined<br/>vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:102"}
  P4{"options.tlsCert !== undefined &#124;&#124; options.tlsKey !== undefined<br/>vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:104"}
  P5{"options.publicUrl !== undefined<br/>vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:107"}
  P6{"if (/[\u0000-\u0020\u007f]/u.test(value))<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:17"}
  P7{"if (!/^https?:\/\//iu.test(value))<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:20"}
  P8{"if (value.includes('?') &#124;&#124; value.includes('#'))<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:23"}
  P9{"if (authority === '')<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:29"}
  P10{"if (authority.includes('@'))<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:32"}
  P11{"if (url === null)<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:36"}
  P12{"if (!url.pathname.endsWith('/')) url.pathname += '/'<br/>vendor/dsh-harness/packages/bundle/web-app/src/public-url.ts:37"}
  B01["B01 rejected: wildcard --host"]
  B02["B02 rejected: non-numeric --port"]
  B03["B03 TLS pair accepted"]
  B04["B04 rejected: unpaired TLS"]
  B05["B05 default flags published (no --public-url)"]
  B06["B06 rejected: whitespace or control character"]
  B07["B07 rejected: not an absolute http(s) URL"]
  B08["B08 rejected: query or fragment"]
  B09["B09 rejected: no host"]
  B10["B10 rejected: credentials in authority"]
  B11["B11 rejected: unparseable URL"]
  B12["B12 accepted: trailing slash added"]
  B13["B13 accepted: already normalized (default)"]
  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> P2
  P2 -- "yes" --> B02
  P2 -- "no" --> P3
  P3 -- "yes (both)" --> B03
  P3 -- "yes (both), continue" --> P5
  P3 -- "no" --> P4
  P4 -- "yes (exactly one)" --> B04
  P4 -- "no (neither)" --> P5
  P5 -- "no (unset)" --> B05
  P5 -- "yes" --> P6
  P6 -- "yes" --> B06
  P6 -- "no" --> P7
  P7 -- "yes" --> B07
  P7 -- "no" --> P8
  P8 -- "yes" --> B08
  P8 -- "no" --> P9
  P9 -- "yes" --> B09
  P9 -- "no" --> P10
  P10 -- "yes" --> B10
  P10 -- "no" --> P11
  P11 -- "yes (null)" --> B11
  P11 -- "no (parsed)" --> P12
  P12 -- "yes" --> B12
  P12 -- "no" --> B13
```

```mermaid
flowchart TD
  E2(["dsh --profile web mounts row web-runtime (@deepseek-ai/dsh-web-app)"])
  P1{"publicUrl === undefined &amp;&amp; bindUrlHost(boundHost) === undefined<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:191"}
  P2{"publicUrl ?? ctx.webServer.getOrigin()<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:204"}
  P3{"if (config.surfaceContext)<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:207"}
  P4{"if (config.printUrl &#124;&#124; handoffBrowser)<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:218"}
  P5{"if (settled === undefined)<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:245"}
  P6{"&#125;).catch(() =&gt; &#123; — settlement rejects or audit throws<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:255"}
  P7{"if (connectionCtx.get('webServer') !== undefined &amp;&amp; connectionCtx.get('connection') !== undefined)<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:253"}
  P8{"if (config.printUrl)<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:230"}
  P9{"handoffBrowser = config.openBrowser &amp;&amp; !launchedThroughSsh(...)<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:202"}
  P10{"internals.openBrowser(...).catch arm?<br/>vendor/dsh-harness/packages/bundle/web-app/src/index.ts:235"}
  B14["B14 advertised root: publicUrl"]
  B15["B15 advertised root: bind origin (default)"]
  B16["B16 activation refused: zone-id bind"]
  B17["B17 DSH_WEB_URL registered"]
  B18["B18 DSH_WEB_URL omitted"]
  B19["B19 no readiness side effect"]
  B20["B20 no URL line (handoff only)"]
  B21["B21 URL line printed (default)"]
  B22["B22 browser handoff"]
  B23["B23 handoff suppressed (SSH / --no-open)"]
  B24["B24 immediate announce without Loader"]
  B25["B25 readiness withheld on failed boot/audit"]
  B26["B26 readiness withheld after teardown"]
  B27["B27 handoff failed, server keeps running"]
  E2 --> P1
  P1 -- "yes" --> B16
  P1 -- "no (advertised root)" --> P2
  P1 -- "no (shell variable)" --> P3
  P1 -- "no (readiness)" --> P4
  P2 -- "publicUrl set" --> B14
  P2 -- "unset or null" --> B15
  P3 -- "yes" --> B17
  P3 -- "no" --> B18
  P4 -- "yes" --> P5
  P4 -- "no" --> B19
  P5 -- "yes (no Loader)" --> B24
  P5 -- "no (Loader present)" --> P6
  P6 -- "rejects" --> B25
  P6 -- "resolves" --> P7
  P7 -- "no (tree disposed)" --> B26
  P7 -- "yes (URL line)" --> P8
  P7 -- "yes (handoff)" --> P9
  P8 -- "yes" --> B21
  P8 -- "no" --> B20
  P9 -- "no" --> B23
  P9 -- "yes" --> P10
  P10 -- "resolves" --> B22
  P10 -- "rejects" --> B27
```

```mermaid
flowchart TD
  E3(["dsh --profile web applies dsh.bundle.patch: cordis.patch.yml then presets/standard, ptc, minimal, cordis"])
  P1{"disabled: !!js ctx.get('profileContext')?.name !== 'desktop'<br/>vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:39"}
  P2{"disabled: !!js ctx.get('profileContext')?.name !== 'desktop' &#124;&#124; !process.env.DSH_PRIMARY_RUNTIME<br/>vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:303"}
  P3{"pythonEnvironment: !!js ctx.get('profileContext')?.name === 'desktop' &amp;&amp; process.env.DSH_PRIMARY_RUNTIME ? 'workspace-dependencies' : 'user'<br/>vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:311"}
  P4{"disabled: !!js process.platform === 'win32'<br/>vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:23"}
  P5{"disabled: !!js !ctx.get('profileContext')<br/>vendor/dsh-harness/packages/bundle/web-app/presets/standard.patch.yml:134"}
  B28["B28 desktop-gated rows skipped"]
  B29["B29 desktop-gated rows mounted"]
  B30["B30 dependency-query row skipped"]
  B31["B31 dependency-query row mounted"]
  B32["B32 Office Python: workspace-dependencies"]
  B33["B33 Office Python: user (default)"]
  B34["B34 Windows shell family"]
  B35["B35 POSIX shell family (default on macOS/Linux)"]
  B36["B36 plugin-management tools skipped"]
  B37["B37 plugin-management tools mounted"]
  E3 --> P1
  P1 -- "true (not desktop)" --> B28
  P1 -- "false (desktop)" --> B29
  E3 --> P2
  P2 -- "true" --> B30
  P2 -- "false" --> B31
  E3 --> P3
  P3 -- "'workspace-dependencies'" --> B32
  P3 -- "'user'" --> B33
  E3 --> P4
  P4 -- "true (win32)" --> B34
  P4 -- "false (not win32)" --> B35
  E3 --> P5
  P5 -- "true (absent)" --> B36
  P5 -- "false (present)" --> B37
```

## Invariants and traps

- **The token lives only on the printed/opened URL.** `authenticatedUrl(webUrl)` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:228`) feeds `console.log` and the browser; `DSH_WEB_URL` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:214`) and `getAdvertisedUrl()` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:204`) stay clean. Routing the authenticated URL into the shell variable would leak the launch token into every command the agent runs.
- **Readiness is published at most once per root.** The `ANNOUNCED_ROOTS` guard (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:226`) makes a Connection reload reuse the first line instead of printing again; the guard is a `WeakSet` keyed by context root, so a new root re-announces.
- **Readiness waits for the full tree and the required-entry audit.** `loader.await()` then `auditStartupEntries` must resolve (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:247`); a rejected settlement or a required-entry failure suppresses the line and the browser (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:255`), while optional-entry failures do not. A disposed tree suppresses it too (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:253`).
- **`publicUrl` advertises, never authorizes.** It reaches only the three URL surfaces above; the `/api` fence trusts the listener bind IP and `--trusted-host` authorities, and "an advertised public URL contributes nothing to it" (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:237`).
- **`--public-url` is validated but not normalized at the CLI.** `startup.ts` calls `parsePublicUrl` only to reject (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:109`) and publishes the raw string (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:118`); the trailing-slash normalization happens in the `Config` transform at `vendor/dsh-harness/packages/bundle/web-app/src/index.ts:79`. A consumer reading `webStartup.publicUrl` directly sees the unnormalized value.
- **Wildcard binds and unpaired TLS are refused before any listener mounts.** `--host` must name one concrete literal (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:95`), and TLS requires both files (`vendor/dsh-harness/packages/bundle/web-app/src/startup.ts:102`); `--help` publishes no `webStartup`, so no server binds (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:13`).
- **A non-loopback bind over plain HTTP warns but still serves** — that `console.warn` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:197`) is diagnostic only; the listener and the advertised root are unaffected.
- **The web patch disables the base host-plane tool rows so presets own them.** `tool-plugin-manager`, `tool-bash`, `tool-fs`, `job_*`, `skill`, and the rest are `disabled: true` here (`vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:515`); re-adding a host row with the same id would double-mount or shadow the preset row.
- **`internals` is a mutable test hook.** `resolveDistIndex` and `openBrowser` (`vendor/dsh-harness/packages/bundle/web-app/src/index.ts:175`) are replaced by tests; production code must read them through `internals` so the hook keeps working — not enforced beyond that convention.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/bundle/web-app/tests
pnpm run typecheck
```

## Nested package roots

None — this directory is a leaf; no deeper unit owns an entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/bundle/web-app`
<!-- study:end -->
