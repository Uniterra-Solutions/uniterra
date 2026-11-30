# packages/client/locale — `@deepseek-ai/dsh-client-locale`

<!-- study:begin -->
## Scope

The web GUI's localization layer. Callers get four things: one durable user preference (`locale.preference` in the Host settings document, surfaced to the browser as a live volatile form), a selectable-language catalog seeded with `zh`/`en` and extended by language-pack plugins, typed per-namespace dictionaries that client plugins register and reach through a stable `bind(ns)` translator or the framework `t` seat, and the Settings → General "Language" row that writes the preference. The same object is the slot system's `LocaleFace` (`getSnapshot`/`subscribe`), and it keeps `<html lang>` in step with the active locale.

## Entry points

| Entry point | Invocation | Site |
| --- | --- | --- |
| Host plugin (`.` export) | Loader entry `id: locale` / `name: '@deepseek-ai/dsh-client-locale'` in the web-app bundle | `vendor/dsh-harness/packages/client/locale/src/index.ts:30` |
| Client plugin (`./client` export) | browser entry, `inject = ['slots', 'remote', 'configForms']` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:567` |
| `locale` service | `ctx.locale.{getLocale,setLocale,addLanguage,register,bind,resolveText,getSnapshot,subscribe}`, or `new LocaleRuntime(ctx, host?, bootstrap?)` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:166` |
| `locale/change` event | `ctx.on('locale/change', fn)` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:97` |
| Settings row | Settings → General → Language selector | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:622`, `vendor/dsh-harness/packages/client/locale/src/client/LanguageRow.tsx:30` |
| `parseLocaleBootstrap` (`./src/*` subpath) | `import { parseLocaleBootstrap } from '@deepseek-ai/dsh-client-locale/src/client/bootstrap.ts'` | `vendor/dsh-harness/packages/client/locale/src/client/bootstrap.ts:24` |

## Branches

| id | branch | behaviour (observable) | trigger (quoted) | site | example | notes |
| --- | --- | --- | --- | --- | --- | --- |
| `B01` | settings-page policy | the `locale` entry carries `autoGenerate: false` and stays off the auto-generated Host settings pages; the browser Language row is its only settings surface | `ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })` — arm: the injected callback runs, i.e. `settings` is provided | `vendor/dsh-harness/packages/client/locale/src/index.ts:31` | the web-app bundle mounts the package; Settings shows no generated `locale` page, but the General section shows the Language row | cross: `settings` owns `auto`/`autoGenerate` (`vendor/dsh-harness/packages/settings/settings/src/index.ts:312`) |
| `B02` | no policy (default) | no presentation policy is installed, so the entry keeps the `settings` default (`auto` unspecified, treated as true) and a generated settings page would appear | `ctx.inject(['settings'], (child) => { child.effect(() => child.settings.configure({ auto: false }, ctx.fiber)) })` — arm: the injected callback never runs (`settings` never provided), or its effect disposer runs (`settings` withdrawn, fiber disposed) | `vendor/dsh-harness/packages/client/locale/src/index.ts:31` | HMR removes the Host `settings` service, or the plugin fiber is disposed | default path of the Host entry; cross: `settings` |
| `B03` | preference accepted | the Host settings document accepts `locale.preference` and the browser form projects it as a live value, without remounting the plugin | `z.string().pattern(LOCALE_ID_PATTERN).required(false)` — arm: the pattern matches, and the field is projected `volatile()` by `[LOCALE_PREFERENCE_FIELD]: LocaleSettingsFields[LOCALE_PREFERENCE_FIELD].volatile()` (`vendor/dsh-harness/packages/client/locale/src/index.ts:24`) | `vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:31` | `settings.update({ preference: 'pt-BR' })`; the running client switches to `pt-BR` | cross: `settings` (volatile form projection + write lifecycle); pattern at `vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:12` |
| `B04` | malformed preference | the settings write is rejected with a validation error and nothing is stored | `.pattern(LOCALE_ID_PATTERN)` — arm: the pattern does not match | `vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:31` | `{ preference: 'bad locale' }` or `{ preference: '123' }` | `LOCALE_ID_PATTERN = /^[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*$/u` at `vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:12` |
| `B05` | no preference (default) | the section carries no `preference`; the browser keeps automatic browser-derived selection | `.required(false)` — arm: the field is absent | `vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:31` | a fresh profile: `plainConfig(fiber.effectiveConfig)` is `{}` | default; the field's contract is "absence delegates to the browser" (`vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:8`) |
| `B06` | native bridge active | startup locale and preference come from the preload IPC payload, and every resolved locale is echoed to the shell through `onChange` — once at activation, then on each switch | `if (bridge !== undefined)` at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:570` and `if (bridge !== undefined)` at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:589` — both hold | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:570` | the Electron preload passes `{ languages: ['ja-JP', 'zh-Hant'], preference: 'zh' }` → active `zh` and `onChange('zh')` | cross: `apps/desktop` exposes `__DSH_LOCALE__` (`vendor/dsh-harness/apps/desktop/src/preload-app.ts:131`); echo registered at `:590`, echoed at `:591` |
| `B07` | browser-derived startup (default) | no IPC payload is read; the runtime opens on the browser match (or English) and nothing is echoed to a shell | `if (bridge !== undefined)` at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:570` — arm: `undefined` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:570` | a plain browser page load with `navigator.languages = ['zh-CN']` → `zh` | default path of the client entry |
| `B08` | failed native read | `apply` rejects with the read error; the `locale` service is never provided, so no dictionaries, row or `t` seat appear | `if (ctx.fiber.uid === null) return` (in the `catch` of `await bridge.read()`) — arm: the fiber is still mounted | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:575` | `read()` rejects with `Error('native settings unavailable')` → the plugin fails loudly | rethrow at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:576` |
| `B09` | disposed during read | activation stops silently: no service, no callback, no error, because the fiber was disposed while `read()` was pending | `if (ctx.fiber.uid === null) return` — arm: `ctx.fiber.uid` is `null` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:575` | the plugin is unloaded while the preload read is in flight (either settle arm) | same gate on the resolve path at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:578` |
| `B10` | invalid IPC payload | `TypeError('locale: invalid native initialization data')`; activation fails | `if (typeof value !== 'object' \|\| value === null \|\| !('languages' in value) \|\| !Array.isArray(value.languages)` — first line of the guard, continued on `:26`–`:27` | `vendor/dsh-harness/packages/client/locale/src/client/bootstrap.ts:25` | `read()` resolves `{ languages: [42], preference: null }` | rest of the guard at `vendor/dsh-harness/packages/client/locale/src/client/bootstrap.ts:26` and `:27`; throw at `:28`; a valid payload returns `{ languages, preference }` (`:30`) |
| `B11` | document language written | `<html lang>` becomes `zh-CN` for `zh` and the raw active id otherwise | `if (document.documentElement.lang !== language) document.documentElement.lang = language` — arm: the attribute differs; `language = snapshot.active === 'zh' ? 'zh-CN' : snapshot.active` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:153` | active `zh` → `lang="zh-CN"`; active `pt-BR` → `lang="pt-BR"` | mapping at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:152`; driven from the activation sync (`:612`) and the snapshot subscription (`:608`) |
| `B12` | no document rewrite | a catalog-only revision (language added or removed) leaves the attribute untouched | `if (document.documentElement.lang !== language) document.documentElement.lang = language` — arm: the attribute already equals `language` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:153` | add then remove `it` while `zh` is active → zero `lang` mutations | default for registration revisions |
| `B13` | language selection | the chosen id is written through the service and the menu closes; the UI re-renders in the new language | `onSelect={(id) => {` — arm: the user picks an item; the handler body at `:47` is `setLocale(id)` and at `:48` `setOpen(false)` | `vendor/dsh-harness/packages/client/locale/src/client/LanguageRow.tsx:46` | pick 中文 in Settings → General → Language | write at `vendor/dsh-harness/packages/client/locale/src/client/LanguageRow.tsx:47`; dismissal without selection is `Menu`'s own path (cross: `ui-primitives`) |
| `B14` | stored preference wins | the active locale is the stored preference as soon as its definition exists | `return this.catalog.get(localeKey(this.preference))?.id ?? this.provisional` — arm: `?.id` is defined | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:326` | the Host stores `preference: 'ja'`; the `ja` pack registers → active `ja` | read from the constructor snapshot (`:194`), `adopt` (`:309`) and catalog republish (`:319`) |
| `B15` | unregistered preference pending (default) | active stays the browser-derived provisional until the stored id registers; the stored id is kept, not cleared | `return this.catalog.get(localeKey(this.preference))?.id ?? this.provisional` — arm: `?.id` is `undefined` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:326` | the Host stores `it` before the Italian pack loads → active stays `zh` | default; adoption never writes back |
| `B16` | browser tag match | active is the first browser/native tag whose id matches exactly, else the first whose primary subtag matches | `if (exact !== undefined) return exact.id` and `if (match !== undefined) return match.id` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:549` | `['en-GB', 'zh-CN']` → `en`; `zh-Hant-TW` → `zh` | primary-subtag arm at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:551`; browser list is `navigator.languages` + `navigator.language` (`:544`) |
| `B17` | no usable browser signal (default) | English | `return detectBrowserLocale(locales, languages) ?? FALLBACK_LOCALE` — arm: `undefined` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:524` | `navigator.languages = ['fr-FR']` with no French pack → `en`; a node boot with no `window` → `en` | default; `FALLBACK_LOCALE = 'en'` at `:110`, non-browser guard at `:541` |
| `B18` | Host section adopted | the Host-read preference replaces the provisional locale without a write-back | `if (section === undefined) return` — arm: the section is present | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:307` | the mirror delivers `{ preference: 'en' }` to a `zh` browser → active `en`, `host.set` never called | same-value adoption does not republish (`if (this.snapshot.active === target) return`, `:310`) |
| `B19` | absent Host section (default) | nothing changes; the provisional locale stands until a section arrives | `if (section === undefined) return` — arm: `undefined` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:307` | the first mirror snapshot carries `value: undefined` | default; subscription registered at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:196` |
| `B20` | unknown locale id | `Error('locale "<id>" is not registered')`; no state change, no durable write | `if (match === undefined)` — arm: the id is not in the catalog; the thrown message is at `:258` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:258` | `setLocale('fr')` before the French pack registers | lookup is case-insensitive (`localeKey`, `:128`) |
| `B21` | locale switch | active changes, the revision advances, `locale/change` is emitted, subscribers re-render, and the preference is persisted | `if (this.snapshot.active !== match.id) this.publish(match.id, true)` — arm: differs | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:260` | pick English while 中文 is active | durable write at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:261`; with no Host scope the `?.set` is skipped and the pick stays process-local |
| `B22` | same-locale pick | only the durable write happens: no publish, no event, no subscriber churn | `if (this.snapshot.active !== match.id) this.publish(match.id, true)` — arm: equal, so only the write runs | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:260` | pick English while English is already active → `host.set('preference', 'en')` and zero `locale/change` | deliberate: the active value may be provisional and nothing may have stored it |
| `B23` | language added | the id becomes selectable (`snapshot.locales` grows), the browser list is re-evaluated, and a pending stored preference can now resolve | absence of every rejection in `addLanguage`; `this.catalog.set(key, language)` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:285` | `addLanguage({ id: 'it', label: 'Italiano', fallback: 'en' })` | `publishCatalog` at `:292` re-runs browser detection (`:318`) |
| `B24` | malformed language definition | throws before touching the catalog | `if (!LOCALE_ID_PATTERN.test(input.id))` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:134` | `{ id: 'bad locale' }`, `{ id: '123' }`, label `'   '`, fallback `'bad tag'` | sibling guards at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:137` (blank label) and `:138` (fallback pattern) |
| `B25` | duplicate language id | throws `locale "<id>" is already registered` | `if (this.catalog.has(key))` — arm: the id is taken; the thrown message is at `:279` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:279` | `addLanguage({ id: 'EN', ... })` while `en` exists | key lowercased at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:278` |
| `B26` | unregistered fallback | throws `locale fallback "<id>" is not registered`; the candidate is not added | `if (fallback === undefined)` — arm: the fallback id is not registered; the thrown message is at `:282` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:281` | `{ id: 'de', label: 'Deutsch', fallback: 'fr' }` after the French pack unloaded | same error raised while walking the chain (`:349`) |
| `B27` | fallback cycle | throws `locale fallback cycle includes "<id>"` and rolls the candidate back out of the catalog | `if (seen.has(key))` inside `assertFallbackChain` — arm: the walk revisits a language; the thrown message is at `:340` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:340` | re-register `fr` with `fallback: 'fr-CA'` while `fr-CA` falls back to `fr` | rollback at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:289`; the arm at `:345` is unreachable (`v8 ignore`) |
| `B28` | language unload | the language leaves the selector; if it was active, selection returns to the provisional locale; the stored id is not cleared | `if (this.catalog.get(key) !== language) return` — arm: the held definition is the current one | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:294` | dispose the Italian pack while `it` is active → back to `zh` | delete + republish at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:295`; a stale disposer no-ops |
| `B29` | dictionary accepted | the `(ns, locale)` seats are filled and the revision advances so mounted outlets re-render with the new copy | no rejection; `this.publish(this.snapshot.active, false)` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:425` | `register('common', { zh, en, ja })` during activation | publishes without `locale/change` (see `B40`) |
| `B30` | malformed dictionary locale | throws `locale id "<tag>" is not a BCP 47-style tag` for every pair before any insert | `if (!LOCALE_ID_PATTERN.test(locale))` — arm: a dictionary locale is not a BCP 47-style tag; the thrown message is at `:411` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:410` | `register('ns', 'bad locale', {})` | both overload forms (`:405`) run through this loop |
| `B31` | duplicate `(ns, locale)` | throws `locale namespace "<ns>" already has locale "<locale>"`; one namespace text has one owner per locale | `if (locales.has(localeKey(locale)))` — arm: the `(ns, locale)` seat is taken; the thrown message is at `:421` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:420` | `register('common', 'zh', {})` after activation already registered `common/zh` | seat key lowercased at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:424` |
| `B32` | disposer ownership | the disposer removes only dictionaries it still owns; a replaced dictionary survives, and a no-op dispose publishes nothing | `if (owner.get(key) === entries)` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:434` | dispose an old `ns/zh` after re-registering `ns/zh` → the new dictionary keeps serving | republish only on a real removal (`if (removed)`, `vendor/dsh-harness/packages/client/locale/src/client/index.ts:439`) |
| `B33` | namespace hit | the first language in the active fallback chain that has the key answers | `if (value !== undefined) return value` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:484` | active `zh` with `ns/zh = { hello: '你好' }` → `t('hello')` is `你好` | chain = active → declared fallbacks → `en` (`:357`) |
| `B34` | common fallback | a miss in the entry namespace is answered from the `common` vocabulary | `?? (ns !== COMMON_NS ? this.lookup(COMMON_NS, key, chain) : undefined)` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:473` | `t('cancel')` from the `settings.locale` namespace → `Cancel` | `COMMON_NS = 'common'` at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:113`; never recurses for `ns === 'common'` |
| `B35` | key echoed (default) | the key string itself renders when neither namespace has it | `?? key` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:474` | `t('missing.key')` → `missing.key` | default; fail-loud choice, so a zh-only key is unreachable from `en` |
| `B36` | interpolation | `{name}` placeholders are replaced from `params`; a name missing from `params` keeps its braces | `name in params ? String(params[name]) : match` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:477` | `t('greet', { name: '世界', n: 2 })` on `'你好，{name}！第 {n} 次'` → `你好，世界！第 2 次` | `if (!params) return template` at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:475` |
| `B37` | literal package text | a string is returned unchanged: no dictionary lookup, no interpolation | `if (typeof text === 'string') return text` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:216` | `resolveText('Hello, {name}')` → `Hello, {name}` | an empty string is a literal too |
| `B38` | localized map | the first language down the fallback chain with a defined entry wins; `en` seeds the fold, and an empty string counts as a hit | `text[localeKey(locale)] ?? resolved` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:218` | `{ en: 'Tools', zh: '工具' }` with `zh` active → `工具`; `{ en: 'Fallback', zh: '' }` → `''` | fold opened at `:217`, seeded with `text.en` at `:219`; `??` rather than `\|\|` keeps empty copy; map keys are lowercase |
| `B39` | change event | `locale/change` is emitted, so listeners may re-register slots, and subscribers are notified | `if (localeChanged) this.ctx.emit('locale/change', this.snapshot)` — arm: true | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:506` | `setLocale('en')` → one `locale/change` carrying the new revision | subscriber loop at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:507` |
| `B40` | registration revision (default) | the revision advances and subscribers refresh, but no `locale/change` is emitted | `if (localeChanged) this.ctx.emit('locale/change', this.snapshot)` — arm: false | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:506` | register `ns/zh` after mount → revision +1, zero `locale/change` | default; keeps registration-heavy boot from storming event listeners |
| `B41` | throwing subscriber | the throw is caught and logged, and the remaining subscribers still observe the new revision | `catch (error) {` — arm: a subscriber throws; the log call is at `:513` | `vendor/dsh-harness/packages/client/locale/src/client/index.ts:510` | one subscriber throws, the next still records revision 1 | the `try` spans only `fn()` (`:508`-`:509`); the error message is `'locale subscriber crashed:'` |

Excluded, because the outcome is not observable to a caller:

- `if (typeof document === 'undefined') return` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:151`) — a run with no document has no attribute to observe.
- `if (host !== undefined)` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:195`) — the subscription guard only feeds the adoption rows `B18`/`B19`.
- `if (!owner) return` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:430`) — `v8 ignore` defensive arm; a namespace map is created once and never removed, so it cannot fire.
- `if (current.fallback === undefined)` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:345`) — `v8 ignore` defensive arm; every language accepted by `addLanguage` carries a fallback, so it cannot fire.
- `if (revision <= d.revision) return` (`vendor/dsh-harness/packages/client/locale/src/client/settings-store.ts:40`) — dedup of a mirror write; the rendered row is the same either way.
- `bound?.sync(` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:602`) — guard before the slot `inject` factory hands over the actions.
- `typeof localeOrDicts === 'string'` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:405`) — overload dispatch; both forms validate and register identically.
- `if (removed)` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:439`) — the no-op publish arm is already stated in `B32`.
- `if (!t)` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:462`) — memoization arm; the identity contract it upholds is recorded in Invariants.
- Menu open/dismiss (`vendor/dsh-harness/packages/client/locale/src/client/LanguageRow.tsx:43`, `:58`) — owned by `Menu` in `ui-primitives` (cross: `ui-primitives`).
- `ctx.slots.inject('settings.general.item',` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:622`) — declaration-aware registration timing is owned by `ui-slots` (cross: `ui-slots`); the row is `B13`'s entry point.

## Selection paths

```mermaid
flowchart TD
  E1(["Loader mounts the Host half, id locale, @deepseek-ai/dsh-client-locale"])
  P1{"settings service available?<br/>vendor/dsh-harness/packages/client/locale/src/index.ts:31"}
  P2{"locale.preference present?<br/>vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:31"}
  P3{"LOCALE_ID_PATTERN matches?<br/>vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:31"}
  B01["B01 settings-page policy registered"]
  B02["B02 no policy, generated-page default"]
  B03["B03 preference accepted as a live volatile value"]
  B04["B04 malformed preference rejected"]
  B05["B05 no preference, automatic selection"]

  E1 --> P1
  P1 -- "yes" --> B01
  P1 -- "no" --> B02
  E1 --> P2
  P2 -- "yes" --> P3
  P2 -- "no" --> B05
  P3 -- "yes" --> B03
  P3 -- "no" --> B04
```

```mermaid
flowchart TD
  E2(["browser entry, apply of @deepseek-ai/dsh-client-locale/client"])
  E3(["Settings, General section, Language row"])
  P10{"if (bridge !== undefined)<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:570"}
  P11{"catch (error) around await bridge.read()<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:574"}
  P12{"if (ctx.fiber.uid === null) return<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:575"}
  P13{"if (ctx.fiber.uid === null) return<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:578"}
  P14{"payload guard, typeof value !== object ...<br/>vendor/dsh-harness/packages/client/locale/src/client/bootstrap.ts:25"}
  P15{"if (document.documentElement.lang !== language)<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:153"}
  B06["B06 native bridge active: seeded + onChange echo"]
  B07["B07 browser-derived startup"]
  B08["B08 failed native read fails activation"]
  B09["B09 activation aborted after disposal"]
  B10["B10 invalid IPC payload, TypeError"]
  B11["B11 document language written"]
  B12["B12 no document rewrite"]
  B13["B13 language selection writes through"]

  E2 --> P10
  P10 -- "no" --> B07
  P10 -- "yes" --> P11
  P11 -- "yes" --> P12
  P12 -- "yes, fiber disposed" --> B09
  P12 -- "no" --> B08
  P11 -- "no, read resolved" --> P13
  P13 -- "yes, fiber disposed" --> B09
  P13 -- "no" --> P14
  P14 -- "no" --> B10
  P14 -- "yes" --> B06
  E2 --> P15
  P15 -- "yes, attribute differs" --> B11
  P15 -- "no, already equal" --> B12
  E3 -- "onSelect fires with the chosen id" --> B13
```

```mermaid
flowchart TD
  E4(["ctx.locale service, or new LocaleRuntime ctx host bootstrap"])
  P20{"this.catalog.get(localeKey(this.preference))?.id ?? this.provisional<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:326"}
  P21{"if (exact !== undefined) return exact.id<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:549"}
  P22{"if (section === undefined) return<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:307"}
  P23{"if (match === undefined) throw ...<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:258"}
  P24{"if (this.snapshot.active !== match.id)<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:260"}
  P25{"if (!LOCALE_ID_PATTERN.test(input.id)), label and fallback guards<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:134"}
  P26{"if (this.catalog.has(key))<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:279"}
  P27{"if (fallback === undefined)<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:281"}
  P28{"if (seen.has(key)) throw ... cycle<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:340"}
  P30{"if (!LOCALE_ID_PATTERN.test(locale))<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:410"}
  P31{"if (locales.has(localeKey(locale)))<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:420"}
  P32{"const template = this.lookup(ns, key, chain)<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:472"}
  P33{"ns !== COMMON_NS and the common lookup is defined<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:473"}
  P35{"if (typeof text === 'string')<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:216"}
  P36{"if (localeChanged)<br/>vendor/dsh-harness/packages/client/locale/src/client/index.ts:506"}
  B14["B14 stored preference wins"]
  B15["B15 unregistered preference pending"]
  B16["B16 browser tag match"]
  B17["B17 no usable browser signal, English"]
  B18["B18 Host section adopted"]
  B19["B19 absent Host section"]
  B20["B20 unknown locale id rejected"]
  B21["B21 locale switch"]
  B22["B22 same-locale pick persists only"]
  B23["B23 language added"]
  B24["B24 malformed language definition rejected"]
  B25["B25 duplicate language id rejected"]
  B26["B26 unregistered fallback rejected"]
  B27["B27 fallback cycle rolled back"]
  B28["B28 language unload returns to fallback"]
  B29["B29 dictionary accepted and republished"]
  B30["B30 malformed dictionary locale rejected"]
  B31["B31 duplicate ns and locale rejected"]
  B32["B32 disposer removes only its own entry"]
  B33["B33 namespace hit"]
  B34["B34 common-namespace fallback"]
  B35["B35 key echoed"]
  B36["B36 placeholder interpolation"]
  B37["B37 literal package text verbatim"]
  B38["B38 localized map resolved down the chain"]
  B39["B39 locale/change emitted"]
  B40["B40 registration revision without locale/change"]
  B41["B41 throwing subscriber isolated"]

  E4 --> P20
  P20 -- "defined" --> B14
  P20 -- "undefined" --> B15
  E4 --> P21
  P21 -- "yes" --> B16
  P21 -- "no" --> B17
  E4 --> P22
  P22 -- "yes" --> B19
  P22 -- "no, section present" --> B18
  E4 --> P23
  P23 -- "yes" --> B20
  P23 -- "no" --> P24
  P24 -- "yes" --> B21
  P24 -- "no" --> B22
  E4 --> P25
  P25 -- "no" --> B24
  P25 -- "yes" --> P26
  P26 -- "yes" --> B25
  P26 -- "no" --> P27
  P27 -- "yes" --> B26
  P27 -- "no" --> P28
  P28 -- "yes" --> B27
  P28 -- "no" --> B23
  E4 -- "disposer, this.catalog.get(key) === language at :294" --> B28
  E4 --> P30
  P30 -- "no" --> B30
  P30 -- "yes" --> P31
  P31 -- "yes" --> B31
  P31 -- "no" --> B29
  E4 -- "disposer, owner.get(key) === entries at :434" --> B32
  E4 --> P32
  P32 -- "defined" --> B33
  P32 -- "undefined" --> P33
  P33 -- "yes" --> B34
  P33 -- "no" --> B35
  E4 -- "t called with params, !params returns the template at :475" --> B36
  E4 --> P35
  P35 -- "yes" --> B37
  P35 -- "no" --> B38
  E4 --> P36
  P36 -- "yes" --> B39
  P36 -- "no" --> B40
  E4 -- "a subscriber throws, catch at :510" --> B41
```

## Invariants and traps

- The built-in catalog is fixed at `zh` (label `中文`, fallback `en`) and `en` (label `English`); `LOCALE_IDS` (`vendor/dsh-harness/packages/client/locale/src/locale-settings.ts:15`) and `BUILT_IN_LOCALE_METADATA` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:119`) only agree because they are edited together. `FALLBACK_LOCALE = 'en'` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:110`) is both the opening locale and the last dictionary in every chain.
- Lookup chains are cached per active locale and invalidated on every catalog change (`this.fallbackChains.clear()` at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:316`); a chain always ends at English, appended when the declarations do not reach it (`:372`), which is what keeps an unloaded fallback resolving.
- Registration bumps the revision but must not emit `locale/change` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:506`): listeners may re-register slots and boot registers one namespace per package, so an event here would recurse.
- `bind` returns one function per namespace (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:461`), so the function can ride an inject face without breaking memoization; `bind` inside a render loop is safe, a fresh closure hand-written in its place is not.
- The apply-world `sync` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:599`) is the only writer of the Language row store, and it also drives `<html lang>`; the row component reads through `useStore` and writes only through the injected `setLocale` (`:619`).
- A document is optional: node boots of the client tree run every path except the `<html lang>` write, guarded at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:151`. Never import a DOM global to "fix" that guard.
- Two `v8 ignore` arms are unreachable by construction: the missing-fallback throw at `vendor/dsh-harness/packages/client/locale/src/client/index.ts:345` (every accepted language carries a fallback) and the missing namespace map at `:430` (a namespace map is never removed). They are removal candidates, not live branches.
- The row store's revision guard (`vendor/dsh-harness/packages/client/locale/src/client/settings-store.ts:40`) makes `sync` monotonic and drops stale snapshots; `revision` starts at `-1` (`:37`) so the service's revision `0` still lands.
- Cross-plugin collaboration here is type-only plus services: `ctx.configForms`, `ctx.slots` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:581`, `:595`, `:622`). A value import of another feature plugin breaks the client bundle purity gate.
- `settings.general.item` registration goes through `ctx.slots.inject` (`vendor/dsh-harness/packages/client/locale/src/client/index.ts:622`), so the row disappears with a dead declaration and returns after a redeclaration; a bare `register` into that slot would fail at load (enforced by `ui-slots`, not here).

## Verify

```sh
cd vendor/dsh-harness
pnpm exec vitest run packages/client/locale/tests
pnpm exec tsc -b packages/client/locale
```

## Nested package roots

None — this directory is a leaf. `src/client/` is the same package's `./client` export face (built by `tsdown.config.ts` into `lib/client.js`, no separate manifest) and its branches are `B06`–`B13` above; `src/locales/` holds only dictionary data with no decision.

## Provenance

- generated: `0e92573139bb4ba5db7bc557f4f6a9518d43cb68` @ `2026-12-01`
- by: `pdd-study` round `1`
- re-check: `git log -1 --format=%h` against `generated:`, then `git diff --name-only 0e92573139bb4ba5db7bc557f4f6a9518d43cb68 HEAD -- vendor/dsh-harness/packages/client/locale`
<!-- study:end -->
