# PRD — uniterra-desktop-app

| Field | Value |
| --- | --- |
| Plan | `uniterra-desktop-app` — the product becomes its own macOS application instead of a development launch |
| Date | 2026-12-04 |
| Owner | the product owner (settles a disputed reading; this conversation) |
| Source | conversation of 2026-12-04, recorded verbatim in the companion working notes |

## 1. Outcome

A person who installed the product opens it from the Applications folder or the Dock like any other macOS application — named uniterra, carrying the product's mark, no terminal involved — and it is never mistakable for, nor shares identity with, the separately installed DeepSeek Harness application.

## 2. Actors, terms and objects

| Actor | Who it is | What it may do | What it is refused |
| --- | --- | --- | --- |
| the owner | the person who installed the product | publish the application, open it, update it, uninstall it | publishing without the installed source; removing an application the product did not publish |
| the application | the published macOS application | show the workspace, start or attach the backend, answer its deep links | exposing developer tools; reading or writing the other installation's home |
| the CLI | the product's command surface | publish, open, ensure or stop the backend, update, uninstall, report status | writing the backend's record; replacing a foreign application |
| the backend | the headless service both front ends attach to | publish one owner-only record; answer its health route | running twice for one home |

- **Terms**: **the product home** — the directory this product owns, never the home the independently installed Harness owns. **the published application** — the macOS application the first start produces; the product surface, distinct from a maintainer's development launch. **publishing** — building, packaging, installing into the owner's Applications folder and registering. **the backend** — the headless service the window and a browser attach to.
- **Objects and quantities**: the published application — 1.0 GB on disk (measured 2026-12-04); reversible by uninstall. The packaging tree — 2.2 GB, with 234 MB of caches (measured 2026-12-04). A warm publish — 140 s (measured 2026-12-04); a cold publish — 20 minutes budget (target, not yet measured).

## 3. Business rules

| Operation | Precondition | Result | Must hold afterwards |
| --- | --- | --- | --- |
| publish | the owner starts the desktop front end; no current published application | `apply` | an application exists in the owner's Applications folder, registered, named uniterra, and openable without a terminal |
| publish | a published application of the current version exists | `apply` (skipped, not an error) | nothing is rebuilt or replaced |
| open | a current published application exists | `apply` | exactly one instance; the window belongs to the product |
| cold open | the owner opens the application with no terminal | `apply` | the product home is resolved and a healthy backend is attached or started |
| backend start | no healthy backend for the home | `apply` | one backend; its record written by the backend itself |
| backend stop | the CLI stops a recorded backend | `apply`, or `refuse:unverified` | no pid is signalled on a record alone |
| update | a newer version, and the application is not open | `apply` | the old application is replaced, with no second copy |
| update | the application is open | `refuse:app-running` | nothing is replaced under a running instance |
| uninstall | the backend is stopped and the path holds the product's application | `apply` | the application, registration and record are removed; data survives unless purged |
| uninstall | the path holds an application the product did not publish | `refuse:foreign-application` | the foreign application is untouched |

- **States and transitions**: not published → published → current; updating; uninstalling. Legal moves: publish, open, update, uninstall. Moves that must never happen: published with a foreign bundle at the path; a second backend for one home; an update while the application is open; an uninstall that leaves a registration pointing at a removed bundle.
- **Invariants**: the published application is identifiable as this product in every surface a person reads (bundle, Dock, menu, About, deep links); one backend per home, with one record writer and one start lock; the application never resolves the other installation's home; no developer tooling is reachable in the published application.

## 4. Behaviour

### F1 The first desktop start publishes the application

- **Who, and when it triggers**: the owner, on the first desktop start after installing the product.
- **Happy path**: the home is prepared; the desktop is built from the installed source; the build is packaged; the package is installed into the owner's Applications folder under the product's name and mark; it is registered with the system; the backend is ensured; the application opens.
- **Refusal path**: the owner is refused `machine-tool-missing` before the build; `build-failed` or `package-failed` refuses with one sentence naming the step and the reason, installs nothing, and leaves no record a later run would trust; `backend-unavailable` is named after the application is installed, so the next start does not repackage.
- **Boundary behaviour**: the same version already published skips packaging; a different version replaces it; a record whose application is gone republishes; an application at the path that the product did not publish refuses.
- **Must never happen**: an application carrying the other product's identity; an application that opens against the other installation's home; a half-replaced application.
- **Where it is visible**: the Applications folder, the Dock, the first window, and one line per step on the terminal.

### F2 Later starts open the published application

- **Who, and when it triggers**: the owner, on any later desktop start.
- **Happy path**: no build and no packaging; the backend is ensured; the application opens; the terminal returns instead of waiting for the window.
- **Refusal path**: the owner is refused `app-missing` when the record names an application that is no longer there (rather than a second copy elsewhere), and `foreign-application` when another application occupies the canonical path.
- **Boundary behaviour**: a version change republishes once; an application the owner moved is reported, not duplicated.
- **Must never happen**: a rebuild when nothing changed; a terminal held open for the application's lifetime; two copies of the product.
- **Where it is visible**: the time to the window, and the absence of build output.

### F3 A cold open with no terminal

- **Who, and when it triggers**: the owner, from Finder, the Dock or Spotlight.
- **Happy path**: the application resolves the product home, finds a healthy backend and attaches, and shows the workspace.
- **Refusal path**: the owner is refused `home-unavailable` — one named in-app error saying what is missing and which product command repairs it; it does not open a blank window.
- **Boundary behaviour**: no backend starts one; a backend still starting is waited for; a stale record is replaced; a backend that dies while the window is open is reported and can be restarted, not silently replaced by an embedded one.
- **Must never happen**: the other installation's home; a second backend; a window with no backend and no explanation.
- **Where it is visible**: the window, and the CLI's status reporting the same backend.

### F4 The backend's ownership and lifetime

- **Who, and when it triggers**: the application on open, the CLI on start or stop, the owner on closing the window.
- **Happy path**: the application attaches to the one backend; the CLI reports and stops the same backend; closing the window leaves it running.
- **Refusal path**: the owner's second start is reused or refused `already-running`; a stop whose record cannot be verified is refused `unverified` rather than guessed.
- **Boundary behaviour**: the window closing does not stop the backend; the backend stopping while the window is open is reported; the backend outliving the last window is the normal case.
- **Must never happen**: two backends; a backend the status command cannot see; a stop that takes the window down without a named state.
- **Where it is visible**: the status command and the window.

### F5 Update and removal

- **Who, and when it triggers**: the owner, on update or uninstall.
- **Happy path**: an update refuses while the application is open, naming why; once it is closed, the update replaces the application; an uninstall refuses while the backend runs, then removes the application, its registration and its record, leaving the owner's data unless purged.
- **Refusal path**: the owner is refused `app-running` on an update, and `backend-running` or `foreign-application` on an uninstall.
- **Boundary behaviour**: a partially replaced application is never left behind; a registration is removed before the bundle; a purge removes the installation trees but not a foreign application.
- **Must never happen**: a replaced application under a running instance; a registered application pointing at nothing; a deleted application the product did not publish.
- **Where it is visible**: the Applications folder and the product's doctor report.

## 5. Architecture

- **Responsibilities**: the CLI owns the installation's lifecycle (publish, update, uninstall, backend start and stop); the published application owns its window and may ensure the backend exists, but never installs, replaces or removes itself; the vendored desktop shell owns the Electron surface and must not learn product lifecycle rules beyond the backend contract and the brand facts it is given.
- **Dependency direction**: product code may call the vendored build's packaging entry; the vendored shell must not depend on product code, and its product-facing differences stay recorded as ledgered divergences.
- **Public surface**: the CLI's commands; the application's deep links; the backend's record and health route. Everything else is internal.
- **Performance**: a warm publish measures 140 s (one run, 2026-12-04) against a cold budget of 20 minutes; the difference comes from reusing the vendored build and the package caches rather than rebuilding them. The published application is 1.0 GB on disk; the packaging tree is 2.2 GB. The measurement method is the publishing command on this machine, with the median of three warm runs taken once the caches exist.
- **Structure left alone this time**: the maintainer's development launch, the vendor's own release pipeline, and the vendor's Windows and Linux packaging.

## 6. Requirements

### 6.1 Functional requirements

#### REQ-F-PUBLISH-1 On a machine with the product installed and no published application, the first desktop start installs an application in the owner's Applications folder that opens without a terminal.

- **Failure shape**: the owner finds no application, or one that cannot open without the terminal; discovered at the first start.

#### REQ-F-PUBLISH-2 Once the current version is published, a desktop start opens the application without building or packaging again.

- **Failure shape**: every start spends minutes rebuilding; discovered on the second start.

#### REQ-F-COLD-1 The published application opens from Finder, the Dock or Spotlight with no terminal, resolves the product's own home, and reaches a workspace.

- **Failure shape**: the application exits at startup or opens against the other installation's home; discovered by the owner on the first cold open.

#### REQ-F-COLD-2 On a cold open with no healthy backend for the home the application starts one before showing the workspace; with a healthy one it attaches and starts no second.

- **Failure shape**: a blank window, two backends, or a backend the status command cannot see.

#### REQ-F-BACKEND-1 Closing the window leaves the backend running, and the product's stop command stops the same backend.

- **Failure shape**: closing the window kills the backend, or the stop command cannot see the backend the window used.

#### REQ-F-DEVTOOLS-1 The published application exposes no developer tools: no detached tools window at launch, no debugging port, no menu command and no keyboard shortcut that opens one.

- **Failure shape**: the owner sees a tools window, or can open one from the menu; discovered on the first launch.

#### REQ-F-IDENTITY-1 The published application is named uniterra, carries the product's mark, has its own identifier and its own user-data location, and is never registered as, nor opens, the separately installed Harness application.

- **Failure shape**: the Dock or menu shows another name, or opening the product's application raises the other application; both were observed in the spike for the un-branded build.

#### REQ-F-IDENTITY-2 The application answers the product's deep link and the sign-in completion link, bringing its own window forward.

- **Failure shape**: after browser sign-in the window stays behind, or the other application is raised.

#### REQ-F-UPDATE-1 An update refuses while the published application is open, naming why; once it is closed the update replaces the application and leaves no second copy.

- **Failure shape**: an application replaced under a running instance, or two copies after an update.

#### REQ-F-UPDATE-2 The published application never checks or installs an update from an upstream Harness channel.

- **Failure shape**: an update prompt or a network check for a channel the product does not own.

#### REQ-F-UNINSTALL-1 Uninstall refuses while the backend runs, and otherwise removes the published application, its registration and its record, leaving data unless purged; an application the product did not publish is never removed.

- **Failure shape**: an orphaned registration, a deleted foreign application, or data lost without a purge.

#### REQ-F-REFUSAL-1 Every refused publish, launch or backend step prints one named sentence saying what failed and that nothing was opened, and leaves no state a later run would trust.

- **Failure shape**: a half-installed application, or a record that lets the next run skip the failed step.

### 6.2 Architectural requirements

#### REQ-A-C-1 The published application is produced by the same vendored build and packaging entry the installation owns; no product code contains a second packaging implementation.

- **Scope**: product code that triggers publishing, and the vendored tree's packaging entry.
- **Violation appearance**: a product script that invokes a bundler or the packaging tool directly, or a second set of name, identifier or icon constants outside the one brand source.
- **How it is checked**: `node scripts/check-cli-lifecycle.mjs` (extended with the one-publish-path rule). Today: one packaging entry; the rule starts from that baseline.

#### REQ-A-C-2 Every modification to the vendored tree is recorded in the vendor ledger with its hash, and the vendor audit passes with the divergence count this change adds.

- **Scope**: the vendored tree and its ledger.
- **Violation appearance**: an edited vendored file whose hash is not in the ledger, or a ledger whose row count does not match what the audit expects.
- **How it is checked**: `node scripts/check-vendor-audit.mjs`. Today: five divergence rows (measured 2026-12-04); this change adds rows and moves the audit's expected count with the ledger.

#### REQ-A-C-3 For one product home there is at most one running backend, its record has exactly one writer, and every starter takes the same start lock.

- **Scope**: the CLI, the published application, the backend bundle.
- **Violation appearance**: a second record writer; two starters that do not share the lock; two backends for one home.
- **How it is checked**: `node scripts/check-cli-lifecycle.mjs` (the single-writer rule) and `node --test bin/lib/lifecycle.test.mjs` (concurrent start). Today: one writer and one starter (the CLI); this change adds a second starter under the same lock and must keep the writer count at one.

#### REQ-A-C-4 The application and the CLI resolve the same product home; the application never resolves the home the independently installed Harness owns.

- **Scope**: the application's startup and the environment it gives its backend.
- **Violation appearance**: with the product home unset, the application resolves the other installation's home. Today: exactly that (read from the source during the spike), so this requirement removes a named violation rather than freezing it.
- **How it is checked**: `node scripts/check-cli-lifecycle.mjs` (the home rule) and the cold-open acceptance in F3.

#### REQ-A-C-5 The application's name, identifier, mark and URL schemes come from one brand source; no second hardcoded product name remains on the published path.

- **Scope**: the packaging configuration and the shell's startup.
- **Violation appearance**: two different names in the bundle and the About panel, or a menu that reads a different name; an upstream name hardcoded on the published path. Today: two hardcoded names on that path (the bundle's display name and the About panel's), and the menu reading the bundle's.
- **How it is checked**: the publish step asserts bundle name, identifier, menu name and About name agree; `node scripts/check-cli-lifecycle.mjs` refuses a second brand source.

#### REQ-A-J-1 The application's identity values are the product owner's ruling: name uniterra, identifier com.uniterra.desktop, schemes dsh and uniterra.

- **Scope**: the published application.
- **Violation appearance**: a different identifier or name, or a registration that omits one of the ruled schemes.
- **What would show it broken**: the Dock, menu, About panel and system registration disagree with the ruling.

## 7. Decisions

- **D1 A published application, not a development launch.** Chosen: the first start produces an installed application. Rejected: keeping the development launcher — the owner asked for an application that opens without the terminal; cost: a first run measured in minutes, not seconds.
- **D2 The application's identity is the product's.** Chosen: name uniterra, identifier com.uniterra.desktop. Rejected: reusing the Harness identifier — it collides with the installed Harness application (observed: opening the un-branded build raised that application); cost: browser data and any app-keyed state start fresh under the new identity.
- **D3 Both URL schemes are registered; the Harness deep link is retained.** Chosen: dsh and uniterra. Rejected: uniterra only — the sign-in completion link and the application's own deep-link handler are dsh://open (observed in the source), so the window would not come forward; cost: dsh:// contends with the installed Harness application, and the system's choice between the two is not the product's to decide.
- **D4 No developer tooling in the published application.** Chosen: no tools window, no debugging port, no menu command, no shortcut. Rejected: merely not opening the tools at launch — the owner chose the strict reading; cost: no in-field inspection, and a maintainer must use the development launch.
- **D5 The backend outlives the window.** Chosen: closing the window leaves the backend running. Rejected: stopping it with the window — the status and stop commands would then describe a different backend from the one the window used; cost: the owner must stop it explicitly.
- **D6 The application may start the backend.** Chosen: the application ensures a healthy backend under the same record and lock contract as the CLI. Rejected: a silent embedded backend — the owner wants the gateway, and an invisible second backend would make status lie; cost: two starters to keep in step, pinned by one contract test.
- **D7 The product is the only update owner.** Chosen: the published application checks no upstream channel. Rejected: enabling the shell's own updater — two update owners would race on the same application; cost: the owner updates through the product's command.
- **D8 An update or uninstall never runs under a live application.** Chosen: refuse while the application is open (update) or the backend runs (uninstall). Rejected: quitting the application on the owner's behalf — a silent quit can lose unsaved work; cost: one extra owner action.
- **D9 The first start publishes, and an explicit command does too.** Chosen: the first desktop start publishes; an explicit installation command publishes on demand. Rejected: explicit only — the owner asked for the first start to leave an application behind; cost: the first start is slow.
- **D10 The packaged application and its display name enter scope.** This re-decides D047, which left the packaged application, the About panel and the display name out of the icon change. Rejected: leaving them out again — the owner's request is exactly those surfaces; cost: the in-app brand strings, the favicon and the web brand remain out (N3).

## 8. External interface

| Surface | Who uses it | What they see | What they see on error |
| --- | --- | --- | --- |
| the Applications folder | the owner | one application named uniterra with the product's mark | no application is left after a refused publish |
| the Dock, the application menu, the About panel | the owner | uniterra, and the product's version | — |
| Finder, the Dock, Spotlight | the owner | the workspace, with the backend ensured | one named sentence saying what is missing and which command repairs it |
| the terminal's desktop start | the owner | one line per step, then the window | one named refusal and no half-installed state |
| the status and stop commands | the owner | the same backend the window uses | an unverified record is refused, never signalled |
| the product's deep link and the sign-in completion link | the browser and the platform page | the product's window in front | the link does nothing when the application is not installed |
| the update and uninstall commands | the owner | the application replaced or removed | a refusal naming the open application, the running backend, or the foreign application |

## 9. Not in this change

- **N1** Windows and Linux packaging — the product is macOS only (D009).
- **N2** Developer ID signing and notarization — the local build is ad-hoc signed; distributing it to other machines is a later decision.
- **N3** The remaining brand surfaces — in-app brand strings, the favicon, the browser tab and the web application's marks (the rest of D047).
- **N4** The maintainer's development launch — kept, but not the product surface.
- **N5** A coexistence policy with the separately installed Harness application — the product avoids sharing identity; it does not manage the other application.
- **N6** Migrating the development launch's browser data or account state — the new identity starts fresh.

## 10. Handover

- **Defaulted decisions**: D3 corrects the recommendation the owner accepted, after the source showed the sign-in completion link is the Harness deep link. It is `defaulted — vetoable until work starts`; the alternative (uniterra only) loses because the window would not come forward after sign-in.
- **Next**: `pdd-review`, once the change is built.
