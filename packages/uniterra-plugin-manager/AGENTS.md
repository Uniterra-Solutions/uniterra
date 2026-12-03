# uniterra-plugin-manager

<!-- study:begin -->
## Scope

The page half of the plugin manager: a profile bundle that reads a profile's `package.json` and the startup check's record, and turns them into one screen model. A caller gets either a model — two classes, `bundled` first and `user` second, each row's `class`, `state` and `controls`, and a `dialog` naming every disablement the user has not answered — or an `unreadable` result carrying the reason instead of a list. A bundled member carries `controls: []` and the disposition service refuses a call for it (`no-entrypoint`); a user-installed member carries `remove`; a plugin the check disabled carries `remove` and `keep`. The only write this package performs is a `keep` answer, into `<profile>/uniterra-plugin-manager.json`; `remove` is handed to the Host's own `pluginManager.removeBundle`, which owns every write to a profile's package list. The class split is one field, `uniterra.bundled`; the record repeats it in each row's `source`, and the two disagreeing refuses the whole model rather than one row.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| bundle mount (named exports `name`, `inject`, `apply`) | dsh loads the profile bundle row, third layer | `packages/uniterra-plugin-manager/cordis.patch.yml:15` |
| page model route | `GET /uniterra/plugin-manager` | `packages/uniterra-plugin-manager/src/index.js:186` |
| disposition route | `POST /uniterra/plugin-manager/disposition`, body `{ "name", "disposition" }` | `packages/uniterra-plugin-manager/src/index.js:192` |
| `uniterraPlugins` service | `ctx.get('uniterraPlugins').view()` and `.decide(name, disposition)` | `packages/uniterra-plugin-manager/src/index.js:181` |

`viewOf` (`packages/uniterra-plugin-manager/src/view.js:112`) is also reached directly by the flow harnesses (`testing/flows/F1.harness.mjs:38`, `testing/flows/F7.harness.mjs:59`), which bypass the package's export map. It adds no predicate the GET does not reach, so it shares E2's graph instead of owning a fifth one; the harnesses' call is what makes the model shape a contract, not an internal detail.

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | not mounted | no route, no `uniterraPlugins`, no page; the rest of the profile starts unchanged | `disabled: !!js "!ctx.get('profileContext')"` | `packages/uniterra-plugin-manager/cordis.patch.yml:17` | a profile launched without the launcher's `profileContext` | the same guard `@deepseek-ai/dsh-base` and `uniterra-startup-check` use |
| `B02` | host half only, no routes | `uniterraPlugins` answers, nothing registers the two paths, so the page cannot load | `ctx.inject(['webServer'], webCtx => {` — the callback does not run when `webServer` is not provided | `packages/uniterra-plugin-manager/src/index.js:183` | a profile that mounts no bundle carrying `@deepseek-ai/dsh-host-webserver` | cross: the Host's `webServer` service decides whether the callback runs; `@deepseek-ai/dsh-host-webserver` is a dependency of `@deepseek-ai/dsh-web-app` (`vendor/dsh-harness/packages/bundle/web-app/package.json`), and the `uniterra` profile selects no `dsh-web-app` (`profiles/uniterra/package.json`, `dsh.profile.bundles`) — `contradicts:` `packages/uniterra-plugin-manager/README.md:148` says the host half "serves the two routes" without a Web surface, which it cannot do without `webServer` |
| `B03` | routes and service (default) | both exact routes register and `uniterraPlugins` is provided; the page half loads for this one row because the manifest declares it | `webServer` injected (the callback at `packages/uniterra-plugin-manager/src/index.js:183` runs); `"client": { "platform": "web" }` at `packages/uniterra-plugin-manager/package.json:26` | `packages/uniterra-plugin-manager/src/index.js:183` | `desktop` profile, page reload: `GET /uniterra/plugin-manager` answers the model | default path; `delegates to client/` — call site `packages/uniterra-plugin-manager/src/index.js:184`–`205`; without `dsh.client` the host half composes alone and nothing renders |
| `B04` | profile manifest absent | `{"status":"unreadable","detail":"profile … has no package.json at …"}` | `manifestRead.kind === 'missing'` (`packages/uniterra-plugin-manager/src/index.js:88`), reached from `manifestRead.kind !== 'ok'` at `:84`; `error?.code === 'ENOENT'` at `packages/uniterra-plugin-manager/src/profile.js:105` | `packages/uniterra-plugin-manager/src/index.js:88` | `GET` against a profile directory with no `package.json` | the GET still answers 200 |
| `B05` | profile manifest unreadable | `unreadable` whose `detail` names the file and the fault (cannot read, not JSON, not an object) | `manifestRead.kind !== 'ok'` with the `:88` arm false; faults at `packages/uniterra-plugin-manager/src/profile.js:106`, `:112`, `:114` | `packages/uniterra-plugin-manager/src/index.js:84` | `package.json` truncated mid-write | one row for the three faults: the caller sees one kind and a message |
| `B06` | check's record absent | `unreadable`: "holds no uniterra.startupCheck record … this profile did not start through it" | `record.kind === 'absent'`; `!isPlainObject(uniterra) \|\| uniterra[RECORD_FIELD] === undefined` at `packages/uniterra-plugin-manager/src/profile.js:165` | `packages/uniterra-plugin-manager/src/index.js:94` | a profile booted by something other than the startup check | cross: `uniterra-startup-check` writes the record; this package never invents one |
| `B07` | check's record invalid | `unreadable` naming the first field that failed (`schemaVersion`, `profile`, `plugins`, `disabled`, `unsupported`) | `record.kind === 'invalid'`; guards at `packages/uniterra-plugin-manager/src/profile.js:167`–`:185` | `packages/uniterra-plugin-manager/src/index.js:101` | `schemaVersion: 2` in the record | cross: the format is `uniterra-startup-check`'s, duplicated at `packages/uniterra-plugin-manager/src/profile.js:5`–`:12` |
| `B08` | `uniterra.bundled` unusable | `unreadable`: no plugin can be classed as brought by the profile | `bundled.kind !== 'ok'`; `!Array.isArray(bundled) \|\| bundled.length === 0` at `packages/uniterra-plugin-manager/src/profile.js:197`, non-string entry at `:202` | `packages/uniterra-plugin-manager/src/index.js:103` | a profile manifest whose `uniterra` block lost `bundled` | cross: `uniterra.bundled` is written by the profile generator, `scripts/build-bundled.mjs:557` |
| `B09` | `dependencies` not an object | `unreadable`: the dependency table cannot be used | `dependencies.kind !== 'ok'`; `!isPlainObject(dependencies)` at `packages/uniterra-plugin-manager/src/profile.js:217` | `packages/uniterra-plugin-manager/src/index.js:105` | `"dependencies": []` in the profile manifest | an absent `dependencies` is the default and presents with no user rows (`packages/uniterra-plugin-manager/src/profile.js:216`) |
| `B10` | record row contradicts the class field | the whole model is `unreadable`, not that row: "the two disagree, so the two classes cannot be presented" | `isOurs !== (row.source === 'bundled')` | `packages/uniterra-plugin-manager/src/view.js:120` | a row with `source: "bundled"` for a name `uniterra.bundled` does not list | fail-closed on one bad row; the two fields that express the split are never reconciled |
| `B11` | bundled plugin reported disabled | the whole model is `unreadable`: "a bundled plugin has no switch, so this state cannot be presented" | `isOurs && (!row.enabled \|\| disabledByName.has(row.name))`, or `ours.has(entry.name)` for a disabled entry with no record row at `packages/uniterra-plugin-manager/src/view.js:141` | `packages/uniterra-plugin-manager/src/view.js:127` | `{ "name": "@uniterra-solutions/uniterra", "enabled": false }` in the record | the two record shapes (plugin row and disabled entry) share one refused state |
| `B12` | disabled name is not an installed plugin | the whole model is `unreadable`: "the disablement names no installed plugin" | `!Object.hasOwn(dependencies, entry.name)` | `packages/uniterra-plugin-manager/src/view.js:148` | the record disables `acme-notes` after the user removed it | |
| `B13` | manager missing from the bundled class | the whole model is `unreadable`: the page would hide its own presence | `!bundledRows.some(row => row.name === MANAGER_PACKAGE)`; `MANAGER_PACKAGE = 'uniterra-plugin-manager'` at `packages/uniterra-plugin-manager/src/view.js:31` | `packages/uniterra-plugin-manager/src/view.js:159` | a manifest whose `uniterra.bundled` dropped this package's row | the manager presents itself in the class it cannot touch |
| `B14` | bundled row shape | `class: 'bundled'`, `state: 'enabled'`, no `reason`, `controls: []` | `if (ours)` | `packages/uniterra-plugin-manager/src/view.js:84` | `@deepseek-ai/dsh-base` in the record | `controls: []` is an absence: the page has nothing to render, and B28 refuses the call |
| `B15` | disabled user-installed row shape | `class: 'user'`, `state: 'disabled'`, `reason` (the failed requirement), `disabledAt`, `controls: ['remove', 'keep']` | `if (disabled !== undefined)` | `packages/uniterra-plugin-manager/src/view.js:87` | `acme-notes` disabled because `engines.dsh@>=0.3.0` is not met | `disabledAt` is what the keep answer is keyed by |
| `B16` | user-installed row shape (default) | `class: 'user'`, `state: 'enabled'` or `'off'`, `controls: ['remove']` | none of `if (ours)`, `if (disabled !== undefined)` matched; `state: row.enabled ? 'enabled' : 'off'` | `packages/uniterra-plugin-manager/src/view.js:98` | a plugin the user installed, healthy, running | default path; `row.enabled` is the check's field |
| `B17` | the dialog asks | `dialog: { entries: [{ name, version, reason, disabledAt, controls: ['remove', 'keep'] }] }` for every disablement whose stamp is unanswered | `row.state === 'disabled' && answeredStampOf(answers, row.name) !== row.disabledAt` | `packages/uniterra-plugin-manager/src/view.js:168` | a disablement this start produced: new `disabledAt`, so unanswered | closing the dialog writes nothing, so the next start asks again; an unreadable answer file puts every disablement here |
| `B18` | no dialog (default) | `dialog: null`; the model still carries both classes and any warnings | `pending.length === 0` | `packages/uniterra-plugin-manager/src/view.js:178` | every disablement answered `keep`, or none disabled | default path; the `answers-unreadable` warning is a field on this terminal, not a second outcome (see Invariants) |
| `B19` | disposition: wrong method | `{"status":"refused","reason":"method"}`, HTTP 405 with `allow: POST` | `request.method !== 'POST'` | `packages/uniterra-plugin-manager/src/index.js:194` | `GET /uniterra/plugin-manager/disposition` | the check runs before the body is read |
| `B20` | disposition: body is not JSON | `{"status":"refused","reason":"invalid-body"}`, HTTP 400 | `try { body = await request.json() } catch {` | `packages/uniterra-plugin-manager/src/index.js:198` | a POST with a truncated or non-JSON body | |
| `B21` | disposition applied | HTTP 200 with `{"status":"ok","view":<fresh model>}` | `outcome.status === 'ok'` | `packages/uniterra-plugin-manager/src/index.js:202` | `{"name":"acme-notes","disposition":"remove"}` that the Host carried out | the model is re-read after the action (`packages/uniterra-plugin-manager/src/index.js:149`, `:164`) |
| `B22` | disposition failed | HTTP 502 with `{"status":"failed","detail":…}` | `outcome.status === 'failed'` in the status ternary | `packages/uniterra-plugin-manager/src/index.js:203` | the answer file is unwritable, or the Host's removal threw | |
| `B23` | disposition refused (default) | HTTP 409 with `{"status":"refused","reason":…}` | the `: 409` arm of `outcome.status === 'failed' ? 502 : 409` — every status that is neither `ok` nor `failed` | `packages/uniterra-plugin-manager/src/index.js:203` | `{"name":"@deepseek-ai/dsh-base","disposition":"remove"}` | default path; `no-entrypoint`, `unknown-plugin`, `unknown-disposition`, `not-disabled` all land here |
| `B24` | service `view()` | the same model the GET answers, read fresh from disk on each call | `view: () => readView()` | `packages/uniterra-plugin-manager/src/index.js:172` | `ctx.get('uniterraPlugins').view()` | `delegates to` E2's rows; the bench reads a service by this id (`testing/bench/lib/machine.mjs:257`) |
| `B25` | unknown plugin | `{"status":"refused","reason":"unknown-plugin"}`; no state is read for the name | `typeof pluginName !== 'string' \|\| pluginName === ''`, or `row === undefined` for a name the present model does not carry at `packages/uniterra-plugin-manager/src/index.js:134` | `packages/uniterra-plugin-manager/src/index.js:129` | `service.decide('no-such-plugin', 'remove')` | the two predicates answer the identical body, so they are one row; a name the model does not carry cannot be acted on |
| `B26` | unknown disposition | `{"status":"refused","reason":"unknown-disposition"}` | `!DISPOSITIONS.has(disposition)`; `DISPOSITIONS = new Set(['remove', 'keep'])` at `packages/uniterra-plugin-manager/src/index.js:44` | `packages/uniterra-plugin-manager/src/index.js:130` | `service.decide('acme-notes', 'disable')` | only two dispositions exist; nothing else reaches the arms below |
| `B27` | plugin state unreadable | `{"status":"failed","detail":<the unreadable reason>}` | `current.status !== 'ok'` | `packages/uniterra-plugin-manager/src/index.js:132` | `decide` while the record is invalid | the model is re-read before the decision, not passed in |
| `B28` | bundled plugin | `{"status":"refused","reason":"no-entrypoint"}` and one stderr line; nothing is written | `row.class === 'bundled'` | `packages/uniterra-plugin-manager/src/index.js:135` | `service.decide('uniterra-plugin-manager', 'remove')` | the central invariant: the page offers no control and the service takes no path; cross: the write would have been the Host's |
| `B29` | keep on a plugin that is not disabled | `{"status":"refused","reason":"not-disabled"}`; nothing is written | `row.state !== 'disabled'` | `packages/uniterra-plugin-manager/src/index.js:143` | `service.decide('acme-notes', 'keep')` while `acme-notes` runs | there is no question to answer |
| `B30` | keep cannot be recorded | `{"status":"failed","detail":…}` and one stderr line; the existing answer file is left byte-for-byte | `current.kind === 'unreadable'` in `writeAnswer`; a write error at `packages/uniterra-plugin-manager/src/decisions.js:135` answers the same `failed` | `packages/uniterra-plugin-manager/src/decisions.js:120` | a hand-edited answer file with `schemaVersion: 9` | never write over answers that cannot be read: that would drop earlier ones |
| `B31` | keep already answered | `{"status":"ok","view":<fresh model>}` and no write | `existing !== undefined && existing.disabledAt === answer.disabledAt` | `packages/uniterra-plugin-manager/src/decisions.js:125` | the same disablement answered `keep` a second time | returns `unchanged`; the file's bytes and mtime stay as they were |
| `B32` | keep recorded (default) | `{"status":"ok","view":<fresh model>}`; the plugin stays disabled and the answer file gains or replaces one entry | `if (written.kind === 'failed')` — the false arm; `return { status: 'ok', view: readView() }` at `packages/uniterra-plugin-manager/src/index.js:149` | `packages/uniterra-plugin-manager/src/index.js:149` | the first `keep` for a fresh disablement | default path; B32 is the arm reached when the guard at `:145` does not fire, so `writeAnswer` returned `written` or `unchanged` — the plugin's state is the check's to change, never this answer |
| `B33` | remove with no Host service | `{"status":"failed","detail":"the host offers no pluginManager service …"}`; nothing is removed and nothing is written | `manager === undefined \|\| typeof manager.removeBundle !== 'function'` | `packages/uniterra-plugin-manager/src/index.js:152` | a Host whose `pluginManager` is absent or replaced | no fallback write: this package does not edit the profile |
| `B34` | remove failed | `{"status":"failed","detail":<described error>}` and one stderr line | `catch (error)` around `await manager.removeBundle(pluginName)` | `packages/uniterra-plugin-manager/src/index.js:160` | the Host refuses a running bundle (`stop-profile`) without HMR | the page shows the Host's own refusal; the manager does not work around it |
| `B35` | remove applied (default) | `{"status":"ok","view":<fresh model>}`; the dependency is gone from the profile because the Host wrote it | `return { status: 'ok', view: readView() }` after the `await` at `:159` | `packages/uniterra-plugin-manager/src/index.js:164` | `service.decide('acme-notes', 'remove')` on a plugin the Host may remove | default path; `cross: dsh` owns `removeBundle` and the profile write |

Excluded, because the caller cannot tell which way they went: `describe`'s `if (error instanceof Error)` (`packages/uniterra-plugin-manager/src/index.js:52`, stack versus `String` in the same `failed` body); `jsonResponse`'s `status = 200` / `extra = {}` defaults and header merge (`:64`–`:68`, no branch); the record's field validators `isPlainObject`, `isPluginRow`, `isDisabledEntry`, `isUnsupportedEntry` (`packages/uniterra-plugin-manager/src/profile.js:90`, `:123`, `:137`, `:150`, folded into B07: one `invalid` kind, the first failing field's name in `detail`); `readAnswers`' own faults (`packages/uniterra-plugin-manager/src/decisions.js:84`, `:92`, `:93`, `:96`, folded into B30 and into the `answers-unreadable` warning); `writeAnswer`'s mode choice `existsSync(path) ? statSync(path).mode & 0o777 : 0o600` (`packages/uniterra-plugin-manager/src/decisions.js:129`, file permissions, recorded below); its sort comparator (`:127`, a deterministic order in the written file); `answeredStampOf`'s `.find` (`:108`–`:110`, a lookup whose absence is the unanswered state B17 already draws); `readView`'s two `process.stderr.write` branches (`packages/uniterra-plugin-manager/src/index.js:117`–`:118`, the same fact as the returned reason); the `answers-unreadable` warning itself (`:113`–`:115`, the model still presents and every disablement counts as unanswered, so it is a field on B17/B18, see Invariants); the two `ctx.effect(...)` registrations (`:184`, `:190`, lifecycle, no caller-visible decision); the loops over `record.plugins` and `record.disabled` (`packages/uniterra-plugin-manager/src/view.js:118`, `:139`, iteration — their per-row guards are B10–B12 and B14–B16).

## Selection paths

The graphs draw selection, not the model's field algebra: `classes`, `controls` and `dialog` are separate fields of one model, so after the model-level guards pass, the per-row shape stage and the dialog stage are drawn as two parallel paths from the same predicate. A row reached through `delegates to` keeps its terminal in the graph that owns the predicate: `E2` owns `readView` and the model guards, `E4` owns `decide`, `E3` owns only the transport wrapper around `decide`.

```mermaid
flowchart TD
  E1(["dsh loads the profile bundle row uniterra-plugin-manager"])
  P1{"!ctx.get('profileContext')<br/>packages/uniterra-plugin-manager/cordis.patch.yml:17"}
  P2{"webServer injected<br/>packages/uniterra-plugin-manager/src/index.js:183"}

  B01["B01 not mounted"]
  B02["B02 host half only, no routes"]
  B03["B03 routes and service — page half in client/"]

  E1 --> P1
  P1 -- "no profileContext" --> B01
  P1 -- "profileContext" --> P2
  P2 -- "no webServer" --> B02
  P2 -- "webServer (default)" --> B03
```

```mermaid
flowchart TD
  E2(["GET /uniterra/plugin-manager"])
  P1{"manifestRead.kind === 'missing'<br/>packages/uniterra-plugin-manager/src/index.js:88"}
  P2{"manifestRead.kind !== 'ok'<br/>packages/uniterra-plugin-manager/src/index.js:84"}
  P3{"record.kind === 'absent'<br/>packages/uniterra-plugin-manager/src/index.js:94"}
  P4{"record.kind === 'invalid'<br/>packages/uniterra-plugin-manager/src/index.js:101"}
  P5{"bundled.kind !== 'ok'<br/>packages/uniterra-plugin-manager/src/index.js:103"}
  P6{"dependencies.kind !== 'ok'<br/>packages/uniterra-plugin-manager/src/index.js:105"}
  P7{"isOurs !== (row.source === 'bundled')<br/>packages/uniterra-plugin-manager/src/view.js:120"}
  P8{"isOurs && (!row.enabled || disabledByName.has(row.name))<br/>packages/uniterra-plugin-manager/src/view.js:127"}
  P9{"!Object.hasOwn(dependencies, entry.name)<br/>packages/uniterra-plugin-manager/src/view.js:148"}
  P10{"!bundledRows.some(row => row.name === MANAGER_PACKAGE)<br/>packages/uniterra-plugin-manager/src/view.js:159"}
  P11{"for each row: if (ours)<br/>packages/uniterra-plugin-manager/src/view.js:84"}
  P12{"for each row: if (disabled !== undefined)<br/>packages/uniterra-plugin-manager/src/view.js:87"}
  P13{"row.state === 'disabled' && answeredStampOf(answers, row.name) !== row.disabledAt<br/>packages/uniterra-plugin-manager/src/view.js:168"}

  B04["B04 profile manifest absent"]
  B05["B05 profile manifest unreadable"]
  B06["B06 check's record absent"]
  B07["B07 check's record invalid"]
  B08["B08 uniterra.bundled unusable"]
  B09["B09 dependencies is not an object"]
  B10["B10 record row contradicts the class field"]
  B11["B11 bundled plugin reported disabled"]
  B12["B12 disabled name is not an installed plugin"]
  B13["B13 manager missing from the bundled class"]
  B14["B14 bundled row: no controls"]
  B15["B15 disabled user row: remove and keep"]
  B16["B16 user row: remove"]
  B17["B17 dialog asks"]
  B18["B18 no dialog"]

  E2 --> P1
  P1 -- "yes, ENOENT" --> B04
  P1 -- "no" --> P2
  P2 -- "unreadable" --> B05
  P2 -- "ok" --> P3
  P3 -- "absent" --> B06
  P3 -- "ok" --> P4
  P4 -- "invalid" --> B07
  P4 -- "ok" --> P5
  P5 -- "no" --> B08
  P5 -- "yes" --> P6
  P6 -- "no" --> B09
  P6 -- "yes" --> P7
  P7 -- "disagree, any row" --> B10
  P7 -- "agree, every row" --> P8
  P8 -- "yes, any row" --> B11
  P8 -- "no" --> P9
  P9 -- "not a dependency" --> B12
  P9 -- "declared" --> P10
  P10 -- "no" --> B13
  P10 -- "yes, model ok — rows built" --> P11
  P11 -- "ours" --> B14
  P11 -- "not ours" --> P12
  P12 -- "disabled" --> B15
  P12 -- "not disabled" --> B16
  P10 -- "yes, model ok — dialog decided" --> P13
  P13 -- "any pending stamp" --> B17
  P13 -- "none" --> B18
```

```mermaid
flowchart TD
  E3(["POST /uniterra/plugin-manager/disposition"])
  P1{"request.method !== 'POST'<br/>packages/uniterra-plugin-manager/src/index.js:194"}
  P2{"await request.json() throws<br/>packages/uniterra-plugin-manager/src/index.js:198"}
  P3{"outcome.status === 'ok'<br/>packages/uniterra-plugin-manager/src/index.js:202"}
  P4{"outcome.status === 'failed'<br/>packages/uniterra-plugin-manager/src/index.js:203"}
  D["decide(name, disposition) — E4's rows"]

  B19["B19 refused: method, 405"]
  B20["B20 refused: invalid-body, 400"]
  B21["B21 ok, 200 with the fresh model"]
  B22["B22 failed, 502"]
  B23["B23 refused, 409"]

  E3 --> P1
  P1 -- "not POST" --> B19
  P1 -- "POST" --> P2
  P2 -- "not JSON" --> B20
  P2 -- "JSON body" --> D
  D --> P3
  P3 -- "ok" --> B21
  P3 -- "not ok" --> P4
  P4 -- "failed" --> B22
  P4 -- "refused (default)" --> B23
```

```mermaid
flowchart TD
  E4(["ctx.get('uniterraPlugins')"])
  P1{"method === 'view'<br/>packages/uniterra-plugin-manager/src/index.js:172"}
  P2{"typeof pluginName !== 'string' || pluginName === ''<br/>packages/uniterra-plugin-manager/src/index.js:129"}
  P3{"!DISPOSITIONS.has(disposition)<br/>packages/uniterra-plugin-manager/src/index.js:130"}
  P4{"current.status !== 'ok'<br/>packages/uniterra-plugin-manager/src/index.js:132"}
  P5{"row === undefined<br/>packages/uniterra-plugin-manager/src/index.js:134"}
  P6{"row.class === 'bundled'<br/>packages/uniterra-plugin-manager/src/index.js:135"}
  P7{"row.state !== 'disabled'<br/>packages/uniterra-plugin-manager/src/index.js:143"}
  P8{"current.kind === 'unreadable'<br/>packages/uniterra-plugin-manager/src/decisions.js:120"}
  P9{"existing !== undefined && existing.disabledAt === answer.disabledAt<br/>packages/uniterra-plugin-manager/src/decisions.js:125"}
  P10{"manager === undefined || typeof manager.removeBundle !== 'function'<br/>packages/uniterra-plugin-manager/src/index.js:152"}
  P11{"await manager.removeBundle(pluginName) throws<br/>packages/uniterra-plugin-manager/src/index.js:160"}

  B24["B24 view() — E2's rows"]
  B25["B25 refused: unknown-plugin"]
  B26["B26 refused: unknown-disposition"]
  B27["B27 failed: plugin state unreadable"]
  B28["B28 refused: no-entrypoint"]
  B29["B29 refused: not-disabled"]
  B30["B30 failed: keep cannot be recorded"]
  B31["B31 ok: keep already answered, no write"]
  B32["B32 ok: keep recorded"]
  B33["B33 failed: no pluginManager service"]
  B34["B34 failed: remove threw"]
  B35["B35 ok: remove applied"]

  E4 --> P1
  P1 -- "view()" --> B24
  P1 -- "decide(name, disposition)" --> P2
  P2 -- "malformed name" --> B25
  P2 -- "a name" --> P3
  P3 -- "neither remove nor keep" --> B26
  P3 -- "remove or keep" --> P4
  P4 -- "model unreadable" --> B27
  P4 -- "model ok" --> P5
  P5 -- "not in the model" --> B25
  P5 -- "row found" --> P6
  P6 -- "bundled" --> B28
  P6 -- "user" --> P7
  P7 -- "keep, not disabled" --> B29
  P7 -- "keep, disabled" --> P8
  P8 -- "answer file unreadable" --> B30
  P8 -- "answer file ok or absent" --> P9
  P9 -- "already answered" --> B31
  P9 -- "unanswered" --> B32
  P6 -- "user" --> P10
  P10 -- "no usable service" --> B33
  P10 -- "service present" --> P11
  P11 -- "throws" --> B34
  P11 -- "resolves" --> B35
```

## Invariants and traps

- One field decides the split: `uniterra.bundled` read at `packages/uniterra-plugin-manager/src/index.js:102`, and the record's `source` must agree with it or the model is refused (`packages/uniterra-plugin-manager/src/view.js:120`). "Bundled" means the profile brought it, not that Uniterra wrote it: the generated field also lists `dshmarket`, `ds-bot` and the other third-party members (`profiles/uniterra/package.json`).
- The record's format belongs to `uniterra-startup-check` and is duplicated here, not imported: `RECORD_SCHEMA_VERSION = 1` (`packages/uniterra-plugin-manager/src/profile.js:27`), `RECORD_FIELD = 'startupCheck'` (`:30`), "A format change there is a format change here" (`:5`–`12`). A schema bump on one side alone turns every read into B07; there is no version negotiation.
- A bundled row carries no control on either surface: `controls: []` is built at `packages/uniterra-plugin-manager/src/view.js:85`, and the service refuses the same name with `no-entrypoint` at `packages/uniterra-plugin-manager/src/index.js:135`–`:140`. The absence is decided where the state is, not only where the page draws it — a second caller cannot reach the state the page does not offer.
- The manager is in the class it cannot touch: `MANAGER_PACKAGE` (`packages/uniterra-plugin-manager/src/view.js:31`) must appear in the bundled class or the model is refused (`:159`), so the page cannot hide its own presence.
- A `keep` answer never changes the plugin state: `writeAnswer` writes only `<profile>/uniterra-plugin-manager.json` (`packages/uniterra-plugin-manager/src/decisions.js:27`, `:130`–`:133`), and only the check's own rule re-enables a plugin. The answer is keyed by `{ name, disabledAt }` (`packages/uniterra-plugin-manager/src/view.js:168`), so a later disablement of the same plugin is a new question.
- The answer file is written atomically and never over an unreadable one: temporary file then `renameSync` (`packages/uniterra-plugin-manager/src/decisions.js:130`–`:133`); `current.kind === 'unreadable'` returns `failed` without writing (`:120`). A new file is `0o600` and an existing file keeps its mode (`:129`), one entry per plugin name, replaced and sorted (`:126`–`:127`).
- Removal is the Host's write: `pluginManager.removeBundle` (`packages/uniterra-plugin-manager/src/index.js:151`–`:163`) owns the profile's package list; this package has no path that edits the manifest (`packages/uniterra-plugin-manager/src/profile.js:20`). With no usable service the answer is `failed` 502, not a local write.
- The GET answers HTTP 200 even when the model is `unreadable` (`packages/uniterra-plugin-manager/src/index.js:187`); the body's `status` is the discriminator, and `cache-control: no-store` (`:67`) means every reload reads the profile again. A page that keys on the HTTP status cannot see a load failure.
- The disposition route answers no CORS headers, so a page that is not this application cannot post one (`packages/uniterra-plugin-manager/src/index.js:190`–`:205`). This relies on the browser's preflight and is **not enforced in code**: the route never inspects `Origin`.
- The check's `unsupported` list is validated (`packages/uniterra-plugin-manager/src/profile.js:183`) and never presented: `viewOf` reads no `record.unsupported`. A malformed entry refuses the whole list; a well-formed one is invisible on the page.
- Layer order is the only ordering guard: this bundle is third, directly after `uniterra-startup-check` (`manifests/bundled.json`, order 20 then 30; `packages/uniterra-plugin-manager/cordis.patch.yml:1`–`:5`), because the check must have written the record before `readView` reads it. Nothing in code checks the order; a misordered or hand-edited profile reaches B06 rather than an error.
- The package's export map exposes only `src/index.js`, `client/client.js`, the locale and `package.json` (`packages/uniterra-plugin-manager/package.json:8`–`:13`); the flow harnesses reach `src/view.js` and `src/profile.js` by relative path (`testing/flows/F7.harness.mjs:58`–`:59`, `testing/flows/F1.harness.mjs:38`). Renaming an export there breaks the harness, not the bundle.
- The market's Installed tab is a second surface that lists every profile dependency except its own in-box bundles (`packages/uniterra-plugin-manager/README.md:160`–`:166`), so "no control" is this page's rule, not a lock on the installation.

## Verify

```
node --check packages/uniterra-plugin-manager/src/index.js
node --check packages/uniterra-plugin-manager/src/profile.js
node --check packages/uniterra-plugin-manager/src/decisions.js
node --check packages/uniterra-plugin-manager/src/view.js
node --test packages/uniterra-plugin-manager/client/client.test.mjs
```

The package ships no test for the server half. `testing/bench/lib/machine.mjs:211`–`:280` is the only code that imports `src/index.js` and drives the service (`removeWithManager`: `apply` with a hand-built `ctx`, then `service.decide(bundle, 'remove')`), and `node testing/flows/F7.harness.mjs` judges the page model — that one writes `testing/generated/`, which is generated and never committed.

## Nested package roots

| Path | The entry point the child owns |
| --- | --- |
| `packages/uniterra-plugin-manager/client/` | the browser half: the `sidebar.panellist` entry `uniterra-plugins`, the page for that key, and the `shell.overlay` dialog, served by the Web surface for this row's `dsh.client`; it reads the two routes and renders the model's `class`, `state` and `controls` |

## Provenance

- generated: `4f5db206b6ba766d495dc7346827de1858bd9cf3` @ `2026-12-02`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 4f5db206b6ba766d495dc7346827de1858bd9cf3 HEAD -- packages/uniterra-plugin-manager`
<!-- study:end -->
