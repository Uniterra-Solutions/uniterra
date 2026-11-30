# @deepseek-ai/dsh-client-shortcuts

<!-- study:begin -->
## Scope

This package is the application's keyboard-command authority: it turns a physical key event into at most one
feature-owned command, and it owns the persisted preference document behind editable bindings. Callers get
three things: a Cordis service `ctx.shortcuts` whose observable catalog exposes each registered command's
label, keycaps, `modified` flag, `issue` and `conflicts`; a validated, revision-checked save transaction for
overrides; and a pure `./protocol` export that Desktop's Electron main and the settings editor share so both
sides agree on validation, conflict resolution, and what a binding means. Fixed (non-editable) action
sequences are contributed through the same registry and reserve their keys against editable bindings.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host function plugin `apply` | Cordis row `shortcuts` in `vendor/dsh-harness/packages/bundle/web-app/cordis.patch.yml:265`; injects the validated config into the page | `vendor/dsh-harness/packages/client/shortcuts/src/index.ts:15` |
| Browser service `ctx.shortcuts` | `lib/client.js` bundle, mounted by the web app bundle; default-exported `ShortcutsService` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:27` |
| `./protocol` library | `import { … } from '@deepseek-ai/dsh-client-shortcuts/protocol'` (Desktop main `vendor/dsh-harness/apps/desktop/src/keyboard.ts:3`, settings editor, tests) | `vendor/dsh-harness/packages/client/shortcuts/src/protocol.ts:1` |
| `new ShortcutPersistence(storage, runtime, platform, rereadBeforeWrite, publish)` | desktop file adapter (`vendor/dsh-harness/apps/desktop/src/keybindings.ts:18`) and the browser adapter | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:50` |
| `new ShortcutRegistry(runtime, platform, config?)` | tests and the service constructor | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:14` |
| Browser adapter functions (`detectEnvironment`, `installKeyboard`, `webShortcutStorage`, `desktopShortcutStorage`, `installNativeKeyboard`) | same-package tests through the `./src/*` export | `vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:15` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | desktop bridge required | plugin load throws `Desktop keyboard bridge unavailable`; the service never exists and no key is handled | `if (environment.runtime === 'desktop' && keyboard === undefined) throw new Error('Desktop keyboard bridge unavailable')` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:46` | Electron window whose preload omits `dshDesktop.keyboard` | cross: `apps/desktop` owns the preload bridge; `keyboard` read at `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:44` |
| `B02` | environment detection | runtime `web` when the document was not marked by the preload; platform `macos` on `/darwin\|mac\|iphone\|ipad/`, `windows` on `/win/`, otherwise `linux` | `runtime: desktop === undefined ? 'web' : 'desktop'` | `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:19` | plain Chrome on Linux: `web` + `linux`, so only the three Linux Web combinations are bindable | device is `desktop ?? navigator.platform` (`vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:18`); platform ternary `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:20` — `linux` is the default arm |
| `B03` | stop-sequence default | `stopSequenceMs` is the host-injected value, or 500 ms; bounds 1..2147483646 | `Config((globalThis as { __DSH_SHORTCUTS_CONFIG__?: unknown }).__DSH_SHORTCUTS_CONFIG__ ?? {})` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:51` | page loaded without the host table entry: a 500 ms double-Escape window | config key `stopSequenceMs` default 500 (`vendor/dsh-harness/packages/client/shortcuts/src/config.ts:12`); written by the host plugin (`vendor/dsh-harness/packages/client/shortcuts/src/index.ts:17`) |
| `B04` | web adapter is origin localStorage | preferences read and written at `localStorage['dsh.keybindings.v1']`; storage events subscribed | `const web = this.runtime === 'web' ? webShortcutStorage(window, this.platform, publish) : undefined` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:60` | web page, user saves `Mod+Shift+K` → one localStorage key | key `SHORTCUT_STORAGE_KEY` (`vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:6`); browser writes reread first (`vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:20`) |
| `B05` | desktop adapter is preload only | preferences come from the preload `dshDesktop.shortcuts` API; browser storage is never a fallback | `this.adapter = web ?? desktopShortcutStorage(window)` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:61` | Desktop whose preload exposes `keyboard` but not `shortcuts` → `adapter` is `undefined` | `desktopShortcutStorage` is `dshDesktop?.shortcuts` (`vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:39`) |
| `B06` | missing adapter is unreadable | catalog becomes `status: 'unreadable'`, `error: 'read'`; no preference ever loads and edits return `unreadable` | `if (this.adapter === undefined) { this.failRead(); return }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:121` | Desktop with a broken preload: settings page shows an unreadable state | `edit` short-circuits to `{ status: 'unreadable' }` (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:138`); `syncDefinitions` also bails when disposed (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:120`) |
| `B07` | adapter read rejection is unreadable | the adapter's `get` rejection marks the same unreadable state | `}, () => { this.failRead() })` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:125` | Desktop IPC rejects because `parseShortcutDefinitions` threw for the catalog | `failRead` writes `status: 'unreadable'`, `error: 'read'` (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:129`) |
| `B08` | stale snapshot dropped | a snapshot whose `sequence` is older than the accepted one never becomes the catalog | `if (this.active && this.connected && snapshot.sequence >= this.config.getSnapshot().sequence)` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:58` | two IPC replies resolve out of order; the older is ignored | same guard on `get` (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:124`) and on the edit result (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:146`) |
| `B09` | cross-tab storage event re-reads | another tab's write or `clear` re-reads the document and can rotate `revision`, making an open draft `stale` | `if (event.key === null \|\| event.key === SHORTCUT_STORAGE_KEY) void persistence.readCurrent()` | `vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:22` | tab A saves while tab B has the editor open → tab B's save returns `stale` | web only; desktop has no watcher and rereads on every catalog update |
| `B10` | native input installed | native input is subscribed and every accepted native input first resets pending fixed sequences | `if (keyboard !== undefined) ctx.effect(() => installNativeKeyboard(window, keyboard, this.registry,` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:62` | Desktop macOS: a menu item arrives → reset, then invoke | reset callback passed at `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:63`; disposer removes the subscription |
| `B11` | DOM dispatch suppressed under native | on Windows/macOS Desktop the DOM adapter feeds only fixed actions; configurable commands arrive solely through native input | `keyboard !== undefined && (this.platform === 'macos' \|\| this.platform === 'windows')` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:71` | Desktop macOS: a DOM keydown never dispatches a binding; Linux Desktop still dispatches | `native` short-circuits `dispatch` at `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:91` |
| `E01` | reread before write | the coordinator re-reads storage before every edit, so an external writer wins over the draft | `if (this.rereadBeforeWrite) await this.read()` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:89` | browser: tab A writes between tab B's open and save → B gets `stale` | `true` for web (`vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:20`), `false` for Desktop (`vendor/dsh-harness/apps/desktop/src/keybindings.ts:26`) — cross: `apps/desktop` |
| `E02` | not ready | `{ status: 'not-ready' }`; nothing written, no snapshot change | `if (!this.active \|\| this.definitions === null \|\| this.snapshot.status === 'loading') return result('not-ready')` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:91` | user clicks a binding before the first read resolves | also returned after `dispose()` (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:71`) |
| `E03` | stale revision | `{ status: 'stale' }`; the reviewed draft is rejected against a newer accepted revision | `if (revision !== this.snapshot.revision) return result('stale')` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:92` | another tab saved; the editor still holds the old revision | every accepted change rotates `revision` (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:124`) |
| `E04` | unreadable refuses writes | `{ status: 'unreadable' }`; stored data is never overwritten while the read is failing | `if (this.snapshot.status === 'unreadable') return result('unreadable')` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:93` | corrupt `keybindings.json`: Restore All stays disabled until the file is repaired | repair is file-side; no reset path rewrites it |
| `E05` | unknown or fixed command id | `{ status: 'not-ready' }`; no override recorded for an id absent from the catalog or declared `fixed` | `if ((edit.type === 'set' \|\| edit.type === 'reset') && !this.definitions.some(row => row.id === edit.id && row.fixed === undefined)) return result('not-ready')` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:94` | `set` request for a command whose plugin already unloaded | keeps dormant overrides out of the file |
| `E06` | conflict | `{ status: 'conflict' }` with `issue` and/or `conflicts`; the candidate document is not written | `if (invalid !== undefined \|\| displaced !== undefined) return { ...result('conflict'),` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:101` | user assigns `Mod+K`, already used by another command | `invalid` = edited row has an issue or conflicts (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:97`); `displaced` = an explicit set would disable another command's default (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:100`) |
| `E07` | saved | document serialized as 2-space JSON plus trailing newline, written, then snapshot `ready` with `usingDefaults: false` | success fall-through: no earlier `return` fired and `await this.storage.write(raw)` (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:106`) resolved, so `return result('saved')` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:109` | first successful edit of an empty profile | default path of `edit`; publish happens only after the write |
| `E08` | write failed | `{ status: 'write-failed' }`; the previously accepted document stays effective | `} catch (_error) {` around `this.storage.write(raw)` (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:106`) | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:110` | Desktop `writeFileAtomic` fails on a read-only `userData` | an adapter rejection is mapped to the same status by the service (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:141`) |
| `E09` | read error | `status: 'unreadable'`, `error: 'read'`; the last accepted document is retained and the failure is published once | `if (this.snapshot.error !== 'read') this.accept({ ...this.snapshot, status: 'unreadable', error: 'read' })` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:134` | `localStorage` throws in a locked-down context | no re-publish while the error already is `read` |
| `E10` | unparsable document | `status: 'unreadable'`, `error: 'invalid'` or `'future'`; the stored bytes are left untouched | `if (typeof document === 'string') this.accept({ ...this.snapshot, status: 'unreadable', error: document })` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:140` | hand-edited document with `schemaVersion: 3` → `error: 'future'` | `document` is the parse result of `parseShortcutDocument` (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:62`) |
| `E11` | read success | `status: 'ready'`, `usingDefaults` true only when storage returned `null` | `else this.accept({ ...this.snapshot, document, status: 'ready', error: null, usingDefaults: raw === null })` | `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:141` | first launch: no stored key → `usingDefaults: true` with an empty v1 document | unchanged raw short-circuits without a new revision (`vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:137`) |
| `E12` | desktop writes schema v2 | Desktop macOS/Windows edits write `schemaVersion: 2`; Web and Linux keep the document's version | `const schemaVersion = runtime === 'desktop' && (platform === 'macos' \|\| platform === 'windows') ? 2 : document.schemaVersion` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:176` | Desktop Windows: a v1 file stays v1 until the first successful edit | v2 adds `secondCode`; v1 documents carrying one are rejected (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:77`) |
| `D01` | duplicate command id | `register`/`registerFixed` throws `Duplicate shortcut command: <id>`; nothing is registered | `if (this.commands.has(command.id) \|\| this.fixedCommands.has(command.id)) throw new Error(\`Duplicate shortcut command: ${command.id}\`)` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:85` | two features both register `session.new` | fixed registration checks the same maps (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:51`) |
| `D02` | unsupported Web default | registration throws `Unsupported Web shortcut: <id>` | `if (runtime === 'web' && !isWebBindingAllowed(binding, platform)) {` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:91` | web default `Mod+K` (outside the allowlist) | allowlist arms `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:97`–`vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:111` |
| `D03` | reserved default | registration throws `Reserved shortcut default: <id>` | `if (bindingIssue(binding, runtime, platform) !== null) throw new Error(\`Reserved shortcut default: ${command.id}\`)` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:94` | default `Mod+C`, `Escape`, or `Alt+F4` on Windows | issue arms `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:98`–`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:111` |
| `D04` | conflicting defaults | registration throws `Conflicting shortcut defaults: <a> and <b> (<profile>)` | `if (other !== undefined && overlappingBindings(binding, normalizeBinding(other, platform))) {` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:97` | two commands both declare `desktop:macos` `Mod+KeyK` | checked for all six profiles (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:86`) |
| `D05` | absent profile default | a command with no default for a profile registers unbound: no keycap, no dispatch on that profile | `if (candidate === undefined) continue` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:89` | command declares only `web:macos`; on Desktop it is listed but unbound | default path of the registration loop; `resolveShortcutDefault` (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:124`) |
| `D06` | catalog enabled vs blocked | a row is executable only when the config is not `loading`, `issue === null` and `conflicts.length === 0`; conflicted rows go to the conflict map, which blocks and consumes | `const enabled = config.status !== 'loading' && row.issue === null && row.conflicts.length === 0` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:122` | while the first read is pending every command is listed but nothing dispatches | conflict map `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:124`; `aria` dropped when not enabled (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:129`) |
| `D07` | fixed commands are not editable | a `fixed` command never produces an editable row or a saved override | `const rows = definitions.filter(row => row.fixed === undefined).map(({ id, defaults }) => {` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:139` | the fixed "stop reply" sequence cannot be reassigned in the editor | fixed ids still reserve keys through `D08` |
| `D08` | fixed reservation disables a binding | an editable binding overlapping a fixed action gains that fixed id in `conflicts`: still visible, never executed | `...fixed.filter(other => overlappingBindings(other.binding, binding)).map(other => other.id)])] }` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:150` | saved `Mod+Escape` after the fixed stop-sequence action mounted | dispatch then returns `blocked` reason `conflict` (`C06`) |
| `D09` | describe a candidate binding | returns canonical binding, visible keys, issue, and every overlapping editable and fixed id; invalid codes throw | `const normalized = binding === null ? null : normalizeBinding(binding, this.platform)` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:109` | editor previews `{ code: 'KeyK', modifiers: ['primary'] }` → keycaps plus conflicts | `null` candidate reports empty keys, `issue: null`, no conflicts (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:110`) |
| `D10` | stored override wins | an override for the current profile replaces the declared default and sets `modified: true` | `const modified = Object.hasOwn(overrides, id)` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:140` | user saved `Mod+Shift+K` where the default was `Mod+K` | candidate selection `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:141`; profile key `${runtime}:${platform}` (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:137`) |
| `D11` | null override unbinds | a `null` override yields `binding: null`, `issue: null`, `conflicts: []`: no keycap, no dispatch | `const binding = candidate == null ? null : normalizeBinding(candidate, platform)` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:142` | document `{"profiles":{"web:macos":{"session.new":null}}}` | distinct from a missing key (`D10`); written by `set` with `binding: null` (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:180`) |
| `D12` | override displaces a default | an explicit override that overlaps another command's default gives that other row a conflict entry, disabling it | `&& (!row.modified \|\| other.modified)).map(other => other.id),` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:149` | one command's default `Mod+K` vs another command's saved `Mod+K` | precedence: explicit beats default; conflicting explicit overrides are both disabled |
| `D13` | overlap semantics | overlap requires the identical modifier set and either the same chord or a shared physical key; a different modifier order or a different chord does not conflict | `if (left.modifiers.join('+') !== right.modifiers.join('+')) return false` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:161` | `Mod+G` conflicts with `Mod+G,H`; `Mod+Shift+G` does not | chord/chord compared by `bindingKey` (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:162`); key containment (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:163`) |
| `C01` | consumed or composing input passes | `{ status: 'pass' }`; no `preventDefault`, no run | `if (gesture.defaultPrevented \|\| gesture.composing) return { status: 'pass' }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:155` | IME composition, or a local control already called `preventDefault` | first gate of `dispatch` |
| `C02` | chord pair lookup | a two-key gesture is looked up by its sorted pair key first, so press order does not matter | `const key = this.bindings.has(pairKey) \|\| this.conflicts.has(pairKey) ? pairKey : bindingKey({ code: gesture.code, modifiers })` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:159` | `G` held, then `F` matches a registered `F,G` binding | pair key built at `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:157`; the single key is the fallback |
| `C03` | desktop priority | on Desktop Windows/macOS the binding wins over editors, terminals and modal controls | `const priority = this.runtime === 'desktop' && (this.platform === 'windows' \|\| this.platform === 'macos')` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:161` | Desktop macOS: `Mod+C` inside a text field runs the command instead of copying | skips the region check (`C04`) and the modal check (`C07`); terminal exception `C05` also skipped |
| `C04` | unbound or unowned region passes | `{ status: 'pass' }`; the key is left to the focused control or the browser | `if (command === undefined \|\| (!priority && !command.regions.includes(context.region))) return { status: 'pass' }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:162` | a `page`-only command pressed while focus is in the terminal | region comes from `C14` |
| `C05` | terminal Ctrl+W / Ctrl+R stays local | `{ status: 'pass' }` outside Desktop priority; the terminal receives the key | `if (!priority && context.region === 'terminal' && gesture.control && !gesture.meta && !gesture.alt && !gesture.shift && (gesture.code === 'KeyW' \|\| gesture.code === 'KeyR')) return { status: 'pass' }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:163` | `Ctrl+W` inside the integrated terminal deletes a shell word | Desktop Windows/macOS bypass it through `C03` |
| `C06` | conflicting binding blocked | `{ status: 'blocked', reason: 'conflict' }` and the native event is prevented | `if (!this.bindings.has(key)) {` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:165` | saved `Mod+Escape` while the fixed stop action is mounted: nothing runs, the key is swallowed | conflicts map filled by `D08`/`D12` |
| `C07` | modal blocked | `{ status: 'blocked', reason: 'modal' }` and the native event is prevented | `if (!priority && context.modal !== null && !command.modals.includes(context.modal)) {` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:169` | page command pressed while a settings dialog is open | modal id comes from `C15` |
| `C08` | owner resolve returns pass | `{ status: 'pass' }`; nothing consumed, nothing run | `if (resolution.status === 'pass') return resolution` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:174` | owner finds the message list already empty and passes | pass arm is checked before `consume()` |
| `C09` | owner resolve returns blocked | `{ status: 'blocked', commandId, reason }` from the owner, with the event consumed | `if (resolution.status === 'blocked') return { ...resolution, commandId: command.id }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:176` | owner refuses while a stream is starting | `consume()` runs before this return (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:175`) |
| `C10` | auto-repeat suppressed | the repeat is consumed and reported `handled`, but the action does not run again | `if (!gesture.repeat) resolution.run()` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:177` | holding `Mod+S` saves once | repeat still returns `{ status: 'handled' }` (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:178`) |
| `C11` | handled and ran | event consumed, action invoked, `{ status: 'handled', commandId }` | `return { status: 'handled', commandId: command.id }` after `resolution.run()` (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:177`) | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:178` | `Mod+Shift+P` opens the command palette | consumption precedes the run |
| `C12` | menu selection runs nothing | unknown id, disallowed modal, or a non-`handled` resolution: silent no-op | `if (command === undefined \|\| (context.modal !== null && !command.modals.includes(context.modal))) return` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:142` | native menu item for a command whose plugin unloaded | also covers `pass`/`blocked` resolutions (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:144`) |
| `C13` | menu selection runs the command | a `handled` resolution runs even with no bound accelerator | `if (result.status === 'handled') result.run()` | `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:144` | macOS app-menu item for a command bound only with a chord | `resolve` receives `source: 'menu'` (`vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:143`) |
| `C14` | region classification | `terminal` inside `.xterm`, `editable` inside input/textarea/select/contenteditable, otherwise `page` | `const region = element?.closest('.xterm') ? 'terminal' : element?.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]') ? 'editable' : 'page'` | `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:70` | focus in the composer → `editable`, so page commands do not fire | target from `event.composedPath()` (`vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:68`), falling back to `document.activeElement` |
| `C15` | modal context | the last `modalSelector` node supplies `modal`: its `data-shortcut-modal`, else `'other'`, else `null` | `const context: ShortcutContext = { region, modal: top === undefined ? null : top.dataset.shortcutModal ?? 'other', target: element }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:76` | settings dialog without `data-shortcut-modal` → modal id `'other'` | cross: `client-ui-primitives` owns `modalSelector` (`vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:2`) |
| `C16` | composition guard | composition, a prior dead key, or AltGraph marks the gesture composing, so dispatch passes | `const guarded = composition.guards(event) \|\| deadKey \|\| event.getModifierState('AltGraph')` | `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:77` | typing Japanese: no shortcut fires mid-composition | fixed observers still receive the keydown (`vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:90`) |
| `C17` | macOS web dead-key exception | macOS web `Option+Command+N` reported as `Dead` still dispatches, and a following `preventDefault` clears the dead-key latch | `const commandDeadKey = isDead && shortcuts.runtime === 'web' && shortcuts.platform === 'macos' && event.code === 'KeyN' && event.metaKey && event.altKey && !event.ctrlKey && !event.shiftKey` | `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:81` | macOS Chrome: the new-session shortcut arrives as a dead key | only this case is excluded from `composing` (`vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:92`); latch cleared at `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:88` |
| `C18` | DOM feeds only fixed actions | with native input active the DOM adapter returns after fixed observers; nothing is dispatched | `if (native) return` | `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:91` | Desktop macOS: a DOM keydown reaches `observeFixedInput` and stops | `native` computed at `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:71` (`B11`) |
| `C19` | native input from an older revision dropped | input whose `revision` is not the accepted one is ignored entirely | `if (input.revision !== snapshot().revision) return` | `vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:18` | preload reply minted before a save races the new configuration | reset of fixed sequences happens only after this guard (`vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:19`) |
| `C20` | native menu selection | `kind: 'menu'` invokes the command by id through the menu path | `if (input.kind === 'menu') { registry.invoke(input.commandId, context); return }` | `vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:28` | macOS app-menu item with no accelerator | gating happens in `C12`/`C13` |
| `C21` | native keyboard dispatch | `kind: 'keyboard'` dispatches with `composing: false`, `defaultPrevented: false` and a no-op consume | `if (input.kind === 'keyboard') {` | `vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:29` | Desktop Windows: a chord forwarded by the preload | the preload already intercepted the OS event, so there is nothing to prevent |
| `C22` | embedded frame identity re-verified | `webview`/`iframe` input is dropped unless the focused element still matches the frame kind, is connected, and its name equals `input.frameName`; otherwise it dispatches with `source: 'webview'` or `'iframe'` | `if (target?.matches('webview[data-sidebar-browser-frame]') !== true \|\| !target.isConnected` | `vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:35` | sidebar browser guest whose lease was released → input dropped | iframe arm `vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:40` (default kind), `source: 'iframe'` (`vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:43`); shadow-root focus walk `vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:21` |
| `C23` | fixed consumption propagates | once one fixed observer consumes, later observers see `defaultPrevented: true` and the DOM event is prevented, so dispatch passes | `gesture: { ...input.gesture, defaultPrevented: input.gesture.defaultPrevented \|\| consumed },` | `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:100` | two features observe fixed input; the first consumes the key | consume callback at `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:101`; a listener unsubscribed mid-dispatch is skipped (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:97`); listener errors are logged and the loop continues (`vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:102`) |
| `F01` | missing document | an absent document reads as `{ schemaVersion: 1, profiles: {} }` | `if (raw === null) return { schemaVersion: 1, profiles: {} }` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:63` | first launch with no `keybindings.json` | default path of `parseShortcutDocument` |
| `F02` | structurally invalid document | `'invalid'`: `schemaVersion` other than 1/2, `profiles` not an object, or any unknown top-level key | `if ((value.schemaVersion !== 1 && value.schemaVersion !== 2) \|\| !record(value.profiles) \|\| Object.keys(value).some(key => key !== 'schemaVersion' && key !== 'profiles')) return 'invalid'` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:68` | `{"schemaVersion":1,"profiles":{},"extra":1}` | also a non-record root (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:66`), bad profile key (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:72`), bad command id (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:75`), malformed binding (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:76`), JSON syntax error (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:83`) |
| `F03` | future document preserved | `'future'`: data written by a newer app is reported and never rewritten | `if (typeof value.schemaVersion === 'number' && value.schemaVersion > 2) return 'future'` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:67` | `{"schemaVersion":3,...}` opened by this build | surfaces as `E10`, which blocks writes (`E04`) |
| `F04` | v1 document with a chord rejected | `'invalid'` when a `schemaVersion: 1` document carries `secondCode` | `if (value.schemaVersion === 1 && parsed?.secondCode !== undefined) return 'invalid'` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:77` | hand-written v1 file with `{"code":"KeyF","secondCode":"KeyG",...}` | v2 is written by `E12` |
| `F05` | null binding means unbound | `null` is accepted as an explicit unbind, not an error | `if (value === null) return null` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:41` | `{"web:macos":{"session.new":null}}` | flows into `D11` |
| `F06` | malformed binding rejected | throws `Invalid shortcut binding` at the IPC boundary, or yields `'invalid'` for a document | `if (!record(value) \|\| Object.keys(value).some(key => key !== 'code' && key !== 'secondCode' && key !== 'modifiers')` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:42` | `{"code":"KeyK","modifiers":["hyper"]}` | unknown fields rejected to keep rewrites lossless; continuation `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:43`–`46`, throw `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:47` |
| `F07` | primary modifier expansion | `primary` becomes `meta` on macOS and `control` elsewhere; modifiers are deduplicated and re-ordered to `control, alt, shift, meta` | `const modifiers = new Set(binding.modifiers.map(value => value === 'primary'` | `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:49` | `{ code: 'KeyK', modifiers: ['primary'] }` → `meta+KeyK` on macOS, `control+KeyK` on Linux | platform ternary `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:50`; order applied at `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:52` |
| `F08` | unsupported code or duplicate chord key | throws `Unsupported shortcut code: <code>` or `Shortcut keys must be distinct` during registration or `describeBinding` | `if (!/^(Key[A-Z]\|Digit[0-9]\|F([1-9]\|1[0-9]\|2[0-4]))$/u.test(code)` | `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:45` | `{ code: 'ContextMenu' }` | continuation `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:46`; duplicate chord `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:48`; code allowlist object `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:27` |
| `F09` | unbound command renders no keys | an unbound command has no keycaps and no aria | `if (binding === null) return { keys: [], aria: undefined }` | `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:75` | catalog row of a command with no default for the current profile | default path of `presentBinding` |
| `F10` | platform keycaps | macOS shows `⌃⌥⇧⌘`; other platforms show `Ctrl/Alt/Shift/Meta`; Windows interleaves `+` between labels | `const symbols = platform === 'macos'` | `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:77` | Windows `Ctrl + Shift + K` vs macOS `⇧⌘K` | symbol table `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:78`; Windows separator `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:86`; chord second key appended (`vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:83`) |
| `F11` | chord bindings omit aria | a two-key binding has `aria: undefined`, because `aria-keyshortcuts` supports one non-modifier key | `aria: binding.secondCode === undefined ? [...binding.modifiers.map(value => ariaNames[value]), ariaKey].join('+') : undefined }` | `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:87` | `F G` binding: keycaps only, no aria | single-key aria naming at `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:81` |
| `F12` | issue none | `bindingIssue` returns `null`: the binding is executable | `if (runtime === 'desktop' && (platform === 'windows' \|\| platform === 'macos')) return null` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:98` | Desktop macOS binding `Mod+Escape`; Web macOS `Mod+Alt+K`; Web Linux `Mod+Slash` | other `null` arms: three or more modifiers (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:101`), Web allowlist (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:102`, `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:107`), final fall-through (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:112`) |
| `F13` | issue unsupported-key | `'unsupported-key'`: a two-key chord outside Desktop Windows/macOS | `if (binding.secondCode !== undefined) return 'unsupported-key'` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:99` | Web chord `F G` shows the issue and cannot execute | chords are Desktop Windows/macOS only |
| `F14` | issue modifier-required | `'modifier-required'`: no modifiers, or only `shift` | `if (modifiers.length === 0 \|\| modifiers.every(modifier => modifier === 'shift')) return 'modifier-required'` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:100` | candidate `K` or `Shift+K` | `Shift+KeyA` is also treated as reserved (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:107`) |
| `F15` | issue reserved | `'reserved'`: bare navigation/editing keys, browser chords, and platform modifier conventions | `if (['Escape', 'Tab', 'Space', 'Backspace', 'Delete', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(code)` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:104` | `Mod+C`, `Escape`, `Alt+F4` on Windows, `Control+Meta+K` on macOS | full OR over `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:104`–`110`; check `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:103` computes `primary` |
| `F16` | issue unsupported-browser | `'unsupported-browser'`: a Web binding outside the browser allowlist | `if (runtime === 'web' && !isWebBindingAllowed(binding, platform)) return 'unsupported-browser'` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:111` | Web Linux `Mod+K` | allowlist `vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:107`–`96`; chord is caught earlier by `F13` |
| `F17` | edit writes the current profile only | `set` records the override (or `null`), `reset` removes one key, `reset-all` empties the current profile; other profiles and dormant overrides survive | `case 'set': overrides[edit.id] = edit.binding; break` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:180` | Restore All on `web:windows` leaves `web:macos` overrides intact | reset arm `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:182`, reset-all `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:186`; profile re-merged at `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:190`; closed-union default is `assertNever` (`vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:188`, `v8 ignore`) |
| `F18` | IPC edit request accepted | a renderer request is accepted only in one of three exact-key-count shapes; the accepted operation is revision-checked downstream | `if (value.type === 'set' && Object.keys(value).length === 3) return { type: 'set', id: value.id as ShortcutCommandId, binding: parseBinding(value.binding) }` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:203` | `{"type":"reset","id":"session.new"}` | `reset-all` arm `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:200`, `reset` arm `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:202` |
| `F19` | IPC edit request rejected | a malformed request, or one carrying extra keys, throws `Invalid shortcut edit` / `Invalid shortcut command` | `throw new Error('Invalid shortcut edit')` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:204` | `{"type":"reset","id":"session.new","extra":1}` | earlier throws `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:199`, `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:201` |
| `F20` | catalog entry rejected | a malformed catalog throws `Invalid shortcut definition` (or `Invalid shortcut catalog` when not an array) | `if (!record(entry) \|\| typeof entry.id !== 'string' \|\| !commandPattern.test(entry.id) \|\| ids.has(entry.id)` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:216` | duplicate ids, an unknown profile key, or a `null` default | continuation `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:217`; fixed catalog `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:220`; profile `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:224`; default `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:226`; array `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:213` |
| `F21` | catalog defaults conflict or are reserved | a catalog whose defaults overlap or are reserved in any of the six profiles throws `Conflicting or reserved shortcut default` | `if (bindings.some(other => overlappingBindings(other, normalized))` | `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:237` | renderer sends two commands both with `desktop:macos` `Mod+K` | `\|\| bindingIssue(normalized, runtime, platform) !== null` and the throw are on `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:238`; called by Desktop main before installing |

## Selection paths

Block 1 — plugin load, preference read, and the save transaction (`E01`–`E12`, `B01`–`B11`).

```mermaid
flowchart TD
  E1(["plugin load: shortcuts row"])
  E2(["edit(edit, revision)"])
  E3(["readCurrent — first load or storage event"])

  P1{"document.platform set?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:19"}
  P2{"device matches darwin or win?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:20"}
  P3{"keyboard bridge present?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:46"}
  P4{"runtime is web?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:60"}
  P5{"adapter defined?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:121"}
  P6{"adapter.get resolves?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:125"}
  P7{"snapshot.sequence newest?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:58"}
  P8{"page has __DSH_SHORTCUTS_CONFIG__?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:51"}
  P9{"keyboard defined?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:62"}
  P10{"platform macos or windows?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:71"}
  P11{"storage event key is null or ours?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/storage.ts:22"}

  P12{"rereadBeforeWrite?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:89"}
  P13{"active and definitions and not loading?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:91"}
  P14{"revision matches accepted?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:92"}
  P15{"status unreadable?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:93"}
  P16{"id known and not fixed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:94"}
  P17{"desktop mac or win?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:176"}
  P18{"issue or displaced default?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:101"}
  P19{"storage.write resolved?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:106"}

  P20{"storage.read resolved?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:132"}
  P21{"parse returned an error string?<br/>vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:140"}

  B01["B01 desktop bridge required"]
  B02["B02 environment detection"]
  B03["B03 stop-sequence default 500 ms"]
  B04["B04 web adapter localStorage"]
  B05["B05 desktop adapter preload only"]
  B06["B06 missing adapter unreadable"]
  B07["B07 adapter read rejection unreadable"]
  B08["B08 stale snapshot dropped"]
  B09["B09 cross-tab storage re-read"]
  B10["B10 native input installed"]
  B11["B11 DOM fixed-only under native"]

  E01["E01 reread before write"]
  E02["E02 not ready"]
  E03["E03 stale revision"]
  E04["E04 unreadable refuses writes"]
  E05["E05 unknown or fixed command id"]
  E06["E06 conflict"]
  E07["E07 saved"]
  E08["E08 write failed"]
  E09["E09 read error"]
  E10["E10 unparsable document"]
  E11["E11 read success"]
  E12["E12 desktop writes schema v2"]

  E1 -- "load" --> P1
  P1 -- "no: web" --> P4
  P1 -- "yes: desktop" --> P2
  P2 -- "no: linux" --> B02
  P2 -- "yes" --> P3
  P3 -- "no" --> B01
  P3 -- "yes" --> P4
  P4 -- "web" --> B04
  P4 -- "desktop" --> B05
  P4 -- "either: adapter chosen" --> P5
  P5 -- "undefined" --> B06
  P5 -- "defined" --> P6
  P6 -- "rejects" --> B07
  P6 -- "resolves" --> P7
  P7 -- "older" --> B08
  P7 -- "newest" --> P8
  P8 -- "absent" --> B03
  P8 -- "present" --> P9
  P9 -- "undefined" --> P11
  P9 -- "defined: subscribe native" --> B10
  B10 -- "then platform flag" --> P10
  P10 -- "yes" --> B11
  P10 -- "no" --> P11
  P11 -- "yes: re-read, may rotate revision" --> B09

  E2 -- "save" --> P12
  P12 -- "yes: re-read first" --> E01
  P12 -- "no: desktop writer" --> P13
  E01 -- "then transaction" --> P13
  P13 -- "not ready" --> E02
  P13 -- "ready" --> P14
  P14 -- "stale" --> E03
  P14 -- "current" --> P15
  P15 -- "unreadable" --> E04
  P15 -- "readable" --> P16
  P16 -- "unknown or fixed" --> E05
  P16 -- "editable" --> P17
  P17 -- "yes: schemaVersion 2" --> E12
  P17 -- "no: keep document version" --> P18
  E12 -- "document built" --> P18
  P18 -- "conflict or displaced" --> E06
  P18 -- "clean" --> P19
  P19 -- "rejects" --> E08
  P19 -- "resolves" --> E07

  E3 -- "read" --> P20
  P20 -- "no" --> E09
  P20 -- "yes" --> P21
  P21 -- "yes: invalid or future" --> E10
  P21 -- "no" --> E11
```


Block 2 — registration, catalog build, and one input event to its dispatch outcome (`D01`–`D13`, `C01`–`C23`).

```mermaid
flowchart TD
  E4(["register(command) or registerFixed(command)"])
  E5(["keydown in the product document"])
  E6(["native input from the preload"])
  E7(["describeBinding(candidate)"])

  P30{"id already registered?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:85"}
  P31{"command declares fixed bindings?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:139"}
  P32{"default for this profile?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:89"}
  P33{"web and not allowed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:91"}
  P34{"bindingIssue not null?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:94"}
  P35{"overlaps a registered default?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:97"}
  P36{"catalog ready and row clean?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:122"}
  P37{"stored override for this id?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:140"}
  P38{"candidate is null?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:142"}
  P39{"same modifier set?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:161"}
  P40{"a fixed action reserves the key?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:150"}

  P41{"composition, dead key, or AltGraph?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:77"}
  P42{"macOS web Cmd+Opt+N as Dead?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:81"}
  P43{"focused element region<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:70"}
  P44{"topmost modal id<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:76"}
  P45{"earlier fixed observer consumed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:100"}
  P46{"native input active?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:91"}
  P47{"defaultPrevented or composing?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:155"}
  P48{"pair key or single key bound?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:159"}
  P49{"command found and region owned?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:162"}
  P50{"desktop win or mac priority?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:161"}
  P51{"terminal Ctrl+W or Ctrl+R?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:163"}
  P52{"binding enabled?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:165"}
  P53{"modal allowed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:169"}
  P54{"resolve returns pass?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:174"}
  P55{"resolve returns blocked?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:176"}
  P56{"gesture.repeat?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:177"}
  P57{"command known and modal allowed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:142"}
  P58{"resolve handled?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:144"}

  P59{"native revision current?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:18"}
  P60{"native input kind?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:28"}
  P61{"focused frame identity matches?<br/>vendor/dsh-harness/packages/client/shortcuts/src/client/native.ts:35"}

  D01["D01 duplicate command id"]
  D02["D02 unsupported Web default"]
  D03["D03 reserved default"]
  D04["D04 conflicting defaults"]
  D05["D05 absent profile default"]
  D06["D06 catalog enabled vs blocked"]
  D07["D07 fixed commands not editable"]
  D08["D08 fixed reservation disables binding"]
  D09["D09 describe candidate binding"]
  D10["D10 stored override wins"]
  D11["D11 null override unbinds"]
  D12["D12 override displaces default"]
  D13["D13 overlap semantics"]

  C01["C01 consumed or composing passes"]
  C02["C02 chord pair lookup"]
  C03["C03 desktop priority"]
  C04["C04 unbound or unowned region passes"]
  C05["C05 terminal Ctrl+W or Ctrl+R stays local"]
  C06["C06 conflicting binding blocked"]
  C07["C07 modal blocked"]
  C08["C08 resolve returns pass"]
  C09["C09 resolve returns blocked"]
  C10["C10 auto-repeat suppressed"]
  C11["C11 handled and ran"]
  C12["C12 menu selection runs nothing"]
  C13["C13 menu selection runs the command"]
  C14["C14 region classified"]
  C15["C15 modal context"]
  C16["C16 composition guard"]
  C17["C17 macOS web dead key"]
  C18["C18 DOM feeds only fixed actions"]
  C19["C19 native stale revision dropped"]
  C20["C20 native menu selection"]
  C21["C21 native keyboard dispatch"]
  C22["C22 embedded frame identity re-verified"]
  C23["C23 fixed consumption propagates"]

  E4 -- "register" --> P30
  P30 -- "yes" --> D01
  P30 -- "no" --> P31
  P31 -- "yes" --> D07
  P31 -- "no" --> P32
  P32 -- "no: registered unbound" --> D05
  P32 -- "yes" --> P33
  P33 -- "yes" --> D02
  P33 -- "no" --> P34
  P34 -- "yes" --> D03
  P34 -- "no" --> P35
  P35 -- "yes" --> D04
  P35 -- "no" --> P36
  P36 -- "loading, issue, or conflict" --> D06
  P36 -- "enabled" --> P37
  P37 -- "yes: override wins" --> D10
  P37 -- "no: declared default" --> P38
  D10 -- "then overlap checks" --> P39
  P38 -- "yes: explicitly unbound" --> D11
  P38 -- "no" --> P39
  P39 -- "yes: same modifiers and a shared key" --> D13
  P39 -- "also reserved by a fixed action" --> P40
  P40 -- "yes" --> D08
  P39 -- "explicit override displaces a default" --> D12

  E5 -- "DOM keydown" --> P41
  P41 -- "yes" --> C16
  P41 -- "no" --> P42
  P42 -- "yes: dispatch anyway" --> C17
  C17 -- "then context" --> P43
  P42 -- "no" --> P43
  P43 -- "classified" --> C14
  C14 -- "then modal" --> P44
  P44 -- "derived" --> C15
  C15 -- "then fixed observers" --> P45
  P45 -- "yes: event already prevented" --> C23
  C23 -- "then dispatch guard" --> P47
  P45 -- "no" --> P46
  P46 -- "yes: fixed observers only" --> C18
  P46 -- "no" --> P47
  P47 -- "yes" --> C01
  P47 -- "no" --> P48
  P48 -- "pairKey first, then single key" --> C02
  C02 -- "then ownership" --> P49
  P49 -- "no" --> C04
  P49 -- "yes" --> P50
  P50 -- "yes: skip region and modal" --> C03
  C03 -- "then enabled check" --> P51
  P50 -- "no" --> P51
  P51 -- "yes" --> C05
  P51 -- "no" --> P52
  P52 -- "no: conflict map" --> C06
  P52 -- "yes" --> P53
  P53 -- "no" --> C07
  P53 -- "yes" --> P54
  P54 -- "yes" --> C08
  P54 -- "no" --> P55
  P55 -- "yes" --> C09
  P55 -- "no: handled" --> P56
  P56 -- "yes" --> C10
  P56 -- "no" --> C11

  E7 -- "describe" --> D09

  E6 -- "native input" --> P59
  P59 -- "no" --> C19
  P59 -- "yes" --> P60
  P60 -- "menu" --> C20
  C20 -- "then menu gating" --> P57
  P57 -- "no" --> C12
  P57 -- "yes" --> P58
  P58 -- "yes" --> C13
  P58 -- "pass or blocked" --> C12
  P60 -- "keyboard" --> C21
  P60 -- "webview or iframe" --> P61
  P61 -- "verified identity" --> C22
```


Block 3 — the shared protocol surfaces: document parse, rendering, issue classification, and the Desktop IPC boundaries (`F01`–`F21`).

```mermaid
flowchart TD
  E30(["parseShortcutDocument(raw)"])
  E31(["presentBinding(binding, platform)"])
  E32(["bindingIssue(binding, runtime, platform)"])
  E33(["editShortcutDocument(document, edit)"])
  E34(["Desktop IPC request"])

  Q1{"raw is null?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:63"}
  Q2{"schemaVersion above 2?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:67"}
  Q3{"structure invalid?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:68"}
  Q4{"v1 document with secondCode?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:77"}
  Q5{"binding is null?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:41"}
  Q6{"binding fields malformed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:42"}
  Q7{"unknown code or duplicate chord?<br/>vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:45"}
  Q8{"primary modifier present?<br/>vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:49"}
  Q9{"binding is null?<br/>vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:75"}
  Q10{"platform keycap set?<br/>vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:77"}
  Q11{"secondCode set?<br/>vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:87"}
  Q12{"desktop and windows or macos?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:98"}
  Q13{"secondCode set?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:99"}
  Q14{"no modifier or only shift?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:100"}
  Q15{"reserved key or platform modifier?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:104"}
  Q16{"web and not allowed?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:111"}
  Q17{"edit.type?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:180"}
  Q18{"set with exactly three keys?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:203"}
  Q19{"entry malformed or duplicated?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:216"}
  Q20{"defaults overlap or reserved?<br/>vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:237"}

  F01["F01 missing document"]
  F02["F02 structurally invalid document"]
  F03["F03 future document preserved"]
  F04["F04 v1 document with a chord rejected"]
  F05["F05 null binding means unbound"]
  F06["F06 malformed binding rejected"]
  F07["F07 primary modifier expansion"]
  F08["F08 unsupported code or duplicate chord key"]
  F09["F09 unbound command renders no keys"]
  F10["F10 platform keycaps"]
  F11["F11 chord bindings omit aria"]
  F12["F12 issue none"]
  F13["F13 issue unsupported-key"]
  F14["F14 issue modifier-required"]
  F15["F15 issue reserved"]
  F16["F16 issue unsupported-browser"]
  F17["F17 edit writes the current profile only"]
  F18["F18 IPC edit request accepted"]
  F19["F19 IPC edit request rejected"]
  F20["F20 catalog entry rejected"]
  F21["F21 catalog defaults conflict or are reserved"]

  E30 -- "parse" --> Q1
  Q1 -- "yes" --> F01
  Q1 -- "no" --> Q2
  Q2 -- "yes" --> F03
  Q2 -- "no" --> Q3
  Q3 -- "yes" --> F02
  Q3 -- "no" --> Q4
  Q4 -- "yes" --> F04
  Q4 -- "no" --> Q5
  Q5 -- "yes" --> F05
  Q5 -- "no" --> Q6
  Q6 -- "yes" --> F06
  Q6 -- "no" --> Q7
  Q7 -- "yes" --> F08
  Q7 -- "no" --> Q8
  Q8 -- "yes: expanded per platform" --> F07

  E31 -- "render" --> Q9
  Q9 -- "yes" --> F09
  Q9 -- "no" --> Q10
  Q10 -- "macos symbols, windows plus separators" --> F10
  F10 -- "then aria" --> Q11
  Q11 -- "yes: no aria" --> F11

  E32 -- "classify" --> Q12
  Q12 -- "yes: unconditional allow" --> F12
  Q12 -- "no" --> Q13
  Q13 -- "yes" --> F13
  Q13 -- "no" --> Q14
  Q14 -- "yes" --> F14
  Q14 -- "no" --> Q15
  Q15 -- "yes" --> F15
  Q15 -- "no" --> Q16
  Q16 -- "yes" --> F16
  Q16 -- "no: no issue" --> F12

  E33 -- "apply edit" --> Q17
  Q17 -- "set, reset, or reset-all" --> F17

  E34 -- "edit request" --> Q18
  Q18 -- "yes" --> F18
  Q18 -- "no: throws" --> F19
  E34 -- "catalog request" --> Q19
  Q19 -- "yes" --> F20
  Q19 -- "no" --> Q20
  Q20 -- "yes" --> F21
```


## Invariants and traps

- Every accepted change rotates `revision` and increments `sequence`; an editor holding the old revision gets
  `stale` — `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:124`. Never reuse a revision for a different document.
- Publish happens only after the write resolves — `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:104`–`109`. Publishing first would show a
  binding that is not on disk.
- The write is a complete replacement of the document, never a patch — `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:105`; a partial write
  would silently drop dormant overrides of other profiles.
- `edit` is serialized through one promise chain — `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:117`–`121`; two edits can never interleave
  their reads and writes.
- `accept` still stores the snapshot after `dispose()` but does not publish — `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:125`; late
  completions must not reach a disposed subscriber.
- `bindings` and `conflicts` maps are cleared and rebuilt on every `refreshLabels` — `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:117`.
  An incremental update would keep a removed command dispatchable.
- `consume()` runs before the business action — `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:175`; the source event is prevented even
  when the action later fails.
- Region and modal gating is skipped for Desktop Windows/macOS — `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:161`. This is policy, not
  a bug: desktop native input owns those keys.
- Fixed sequences reserve keys and never produce overrides — `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:138`–`139`. Removing `fixed`
  from a definition turns a reserved sequence into an editable default (a schema change to stored documents).
- The modal element set is owned by `@deepseek-ai/dsh-client-ui-primitives` (`modalSelector`, imported at
  `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:2`); this package only reads `data-shortcut-modal` from those nodes — cross:
  `client-ui-primitives`.
- Labels are re-localized through `ctx.locale.subscribe` and a full catalog rebuild — `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:74`;
  mutating catalog entries in place would publish a stale label.
- The `ShortcutRegistry` constructor's default config is `status: 'ready'` — `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:28` — which
  is a test affordance; the service always starts from `initialShortcutConfig()` (`status: 'loading'`).
- DOM fixed-sequence resets are unconditional listeners (composition, focus, pointer, blur, modal mutation):
  `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:95`–`101`, reset closure at `vendor/dsh-harness/packages/client/shortcuts/src/client/dom.ts:37`. A new interaction that should reset a
  sequence must add a listener; no predicate selects it.
- The host injects `__DSH_SHORTCUTS_CONFIG__` as a global table entry — `vendor/dsh-harness/packages/client/shortcuts/src/index.ts:17`. A page served without
  that entry silently runs on the 500 ms default (`B03`).
- A chord never delays or consumes its first key: the pair only matches once both are held — pair key built at
  `vendor/dsh-harness/packages/client/shortcuts/src/client/registry.ts:157`–`159`.
- `parseShortcutEdit` is exact-key-count: adding a field to a request breaks every older renderer —
  `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:200`–`204`.
- `bindingIssue` returns `null` for any Desktop Windows/macOS binding before the reservation list runs —
  `vendor/dsh-harness/packages/client/shortcuts/src/configuration.ts:98`. The reserved set protects Web and Linux only.
- `isWebBindingAllowed`'s final allowlist executes for every platform (`vendor/dsh-harness/packages/client/shortcuts/src/binding.ts:107`), so Web Linux is
  limited to `Mod+Slash`, `Mod+Shift+Comma`, `Mod+Shift+Period`.
- `usingDefaults` is true only when storage returned `null` — `vendor/dsh-harness/packages/client/shortcuts/src/persistence.ts:141`; a parse failure keeps the
  previous value rather than claiming defaults.
- Desktop has no file watcher: the adapter rereads on every catalog update — `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:122`, and the
  file adapter is constructed with `rereadBeforeWrite = false` (`vendor/dsh-harness/apps/desktop/src/keybindings.ts:26`) — cross:
  `apps/desktop`.
- Desktop never falls back from the preload bridge to `localStorage` — `vendor/dsh-harness/packages/client/shortcuts/src/client/index.ts:61`. A missing bridge
  is a visible unreadable state, not a silent preference move.

## Verify

```
cd vendor/dsh-harness
pnpm vitest run packages/client/shortcuts/tests          # the package's 10 specs
pnpm run test:gui                                        # client + host GUI suites
pnpm --filter @deepseek-ai/dsh-client-shortcuts bundle   # rebuild lib/client.js before probing a live dsh web
```

## Nested package roots

None — `src/client/` is this member's browser build face (its own `tsconfig.client.json` and the `./client`
export), not an independently manifested unit; its decisions are inventoried here in rows `B01`–`B11`,
`C01`–`C23`, `D06`–`D09`, `E01`–`E12`. No deeper directory owns a separable entry point.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/shortcuts`
<!-- study:end -->
