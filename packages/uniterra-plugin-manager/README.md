# uniterra-plugin-manager

The plugin manager as a profile bundle: one page that presents what is
installed in two classes, and the one dialog that asks what to do with a plugin
the startup check disabled.

The package is `origin: "own"` in `manifests/bundled.json` and both generated
profiles list it as the **third** bundle layer, directly after
`uniterra-startup-check` — whose record it presents. It declares no dependency,
has no build step, and its host half reads `package.json` files from disk.

## What it presents

One page, two classes, and the class of every plugin comes from **one field** of
the profile manifest:

| Class      | The field that decides                                                                             | What the page renders                               |
| ---------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| ours       | a name in `uniterra.bundled` (written by the profile generator)                                    | name, version, state — **no remove, no switch-off** |
| the user's | the check's row `source: "user"`, which the check derives from `dependencies` − `uniterra.bundled` | name, version, state, and a remove control          |

`uniterra.bundled` is the single source of truth for the split. The check's
record repeats it in each row's `source`; a row that disagrees with the field is
refused rather than presented, so the page can never show a class the state did
not assign.

A name in `uniterra.bundled` gets `controls: []`. That is an **absence**: the
page renders the row's state and nothing to act on it. The manager refuses a
disposition call for such a name as well (`no-entrypoint`), so no other caller
can reach the state the page does not offer, but the refusal is not a screen the
user sees.

The manager itself is in the class it cannot touch: its own name is a bundled
member, so it appears there with no control — and a model that would not list it
there is refused, because the page cannot hide its own presence.

A plugin the startup check disabled carries the requirement that failed
(`engines.dsh@>=0.3.0 is not met by the installation at 0.2.2-rc.5`) and exactly
two dispositions:

- **remove** — the plugin leaves the profile. Removal goes through the Host's own
  `pluginManager.removeBundle`, the code that owns every write to a profile's
  package list; this package never writes the profile.
- **keep** — nothing about the plugin changes. It stays disabled, and only the
  check's own rule (all declared requirements met again) selects it again.

## The dialog

After a start, one dialog names every disablement the user has not answered yet:

- a disablement **this start** produced is unanswered by definition, so it is
  always named;
- closing the dialog writes nothing, so the disablement is still unanswered and
  the next start asks again;
- answering **keep** records the answer against that disablement's `disabledAt`
  stamp, so the same question is not asked again; a later disablement of the
  same plugin carries a new stamp and is a new question.

The dialog is registered into `shell.overlay`, the frame-wide floating layer, so
it reaches the user wherever they are after the start.

## What it writes

One file, and only when the user answers: `<profile>/uniterra-plugin-manager.json`.

```json
{
  "schemaVersion": 1,
  "answers": [{ "name": "acme-notes", "disabledAt": "2026-12-01T07:00:00.000Z" }]
}
```

The startup check's record cannot hold this answer: it must not change when
nothing about a plugin changed, and the answer changes nothing. So the answer
lives here, keyed by the plugin name and the stamp of the disablement it answers.
This file is not a second copy of the plugin state: it cannot class, enable or
disable anything, and deleting it only means the questions are asked again.

The write is atomic (temporary file, then rename) and skipped when the answer is
already recorded. An unreadable answer file is never written over — that would
drop earlier answers — and the model still presents, with the affected
disablements treated as unanswered (so the dialog asks again).

## Reading cannot always produce the model

`readView` answers `unreadable` with the reason instead of a guessed list, and
writes that reason to stderr:

| reason                                              | meaning                                                                    |
| --------------------------------------------------- | -------------------------------------------------------------------------- |
| the profile has no `package.json`                   | nothing to read                                                            |
| `uniterra.startupCheck` is absent                   | the profile did not start through the check, so no plugin state exists yet |
| the record is invalid                               | a field the check validates does not hold                                  |
| `uniterra.bundled` is not a non-empty list of names | no plugin can be classed as ours                                           |
| a row's `source` disagrees with `uniterra.bundled`  | the two fields that express the split disagree                             |
| a bundled plugin is reported disabled               | a bundled plugin has no switch, so that state cannot be presented          |
| the manager itself is not in the bundled class      | the page would hide its own presence                                       |
| a disabled name is not a profile dependency         | the disablement names no installed plugin                                  |

The page shows that reason as **the plugin list could not be loaded**, with a
retry. The start is not refused: refusing is the check's decision
(`refuse:啟動失敗`), and this package presents, it does not judge.

## The page

`client/client.js` is the browser half, written in the module-loader format the
Web surface serves for a package that declares `dsh.client` (the same format the
shipped decoration and Web fixtures use). It imports nothing but `react` from the
browser module table and draws its own controls with the Host's `--dsw-alias-*`
tokens; it is not a build artifact.

- `sidebar.panellist` — the entry, id `uniterra-plugins`, order 2.
- `main` — the page for that key.
- `shell.overlay` — the dialog.

Both read one model through one store in this plugin's client context. The model
arrives over two same-origin routes the host half registers:

| Route                                  | Method | Answer                                                   |
| -------------------------------------- | ------ | -------------------------------------------------------- |
| `/uniterra/plugin-manager`             | GET    | the model, read fresh from the profile                   |
| `/uniterra/plugin-manager/disposition` | POST   | applies `remove` or `keep`, answers with the fresh model |

The model carries data (`class`, `state`, `reason`, `controls`), never copy: every
sentence is this plugin's own dictionary (`en`, `zh`), and display metadata for
the plugin inventory is `locale/en.json` and `locale/zh.json`.

The disposition route takes a JSON body, so a browser sends a preflight for any
cross-origin request; the route answers no CORS headers, so a page that is not
this application cannot post one.

## What it does not do

- It does not judge compatibility and does not re-enable anything: that is
  `uniterra-startup-check`'s decision, and this package only reads the record
  the check wrote.
- It does not write the profile manifest, the check's record, or any plugin
  file.
- It does not change the market, and it does not add a control the state does
  not assign.

## Known limits

- **The page needs a Web surface.** A profile that selects neither
  `@deepseek-ai/dsh-web-app` nor another bundle mounting the client-modules,
  layout and sidebar rows composes the host half only: it reads, serves the two
  routes and provides `uniterraPlugins`, and nothing renders. Neither generated
  uniterra profile selects a Web surface today.
- **No file lock.** The Host locks `profile/package.json` while its plugin
  manager writes it; this package has no dependency that would give it the same
  lock. Its own answer file is written atomically, and it never writes the
  profile manifest, so the only race is the Host's removal against a Host
  write of its own.
- **A started plugin cannot be removed through the Host.** `pluginManager.removeBundle`
  refuses a bundle the running profile has loaded (`stop-profile`) unless hot
  module replacement is mounted. The page shows the Host's own refusal; the
  manager does not work around it.
- **The market's Installed tab is a second entrypoint.** `dshmarket` lists every
  profile dependency except its three in-box bundles
  (`INBOX_BUNDLES` in `dshmarket`'s `lib/profile.js`) and offers its own
  `/dsh-market/toggle` and `/dsh-market/uninstall` for them, so the bundled
  plugins this page presents without controls are still switchable there. That
  surface belongs to `dshmarket` (PRD §10 leaves the duplicate open, and the plan
  decides not to modify the market), not to this package.

## Files

| File                               | Role                                                                                                                |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `package.json`                     | The bundle package: `dsh.bundle.patch`, `dsh.client.platform`, and the page export.                                 |
| `cordis.patch.yml`                 | Inserts the manager's row, third bundle layer.                                                                      |
| `src/index.js`                     | The plugin: reads the model on demand, provides `uniterraPlugins`, registers the two routes, applies a disposition. |
| `src/profile.js`                   | The profile manifest and the check's record, in the shape `uniterra-startup-check` writes.                          |
| `src/view.js`                      | The screen model: two classes, no control for ours, two dispositions for a disabled one, the dialog.                |
| `src/decisions.js`                 | The manager's own answer file.                                                                                      |
| `client/client.js`                 | The page, the sidebar entry and the dialog.                                                                         |
| `locale/en.json`, `locale/zh.json` | Display metadata for the plugin inventory.                                                                          |
