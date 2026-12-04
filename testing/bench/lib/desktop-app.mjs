/**
 * The desktop application a machine carries: what has been published, what is
 * installed, and the two commands the `desktop` verb reaches for.
 *
 * A published application is not the checkout's build: the packaging run writes
 * an application bundle into the checkout, and a record in the product's home
 * says that bundle is finished, which product it is and where the installed copy
 * went. This module places that bundle and that record, the installed copy under
 * the boot's `HOME`, and the stand-ins the verb would otherwise reach for:
 *
 *   <checkout>/vendor/dsh-harness/apps/desktop/package.json
 *   <checkout>/vendor/dsh-harness/pnpm-workspace.yaml
 *   <checkout>/vendor/dsh-harness/apps/desktop/scripts/package-target.ts
 *                                       the vendored desktop package and the
 *                                       packaging entry path the verb names; the
 *                                       entry itself is never run — the stand-in
 *                                       `tsx` below is.
 *   .../apps/desktop/node_modules/.bin/tsx
 *                                       the stand-in packaging command: the
 *                                       `runtime.packageManager` the profile
 *                                       supplies runs it through `pnpm --filter
 *                                       @deepseek-ai/dsh-desktop exec tsx …`.
 *                                       It reports its arguments, working
 *                                       directory, interpreter and environment on
 *                                       stdout, then writes the application
 *                                       bundle, or refuses the way the sample
 *                                       says.
 *   <checkout>/…/unsigned-artifacts/<target>/uniterra.app
 *                                       the published bundle, when the sample
 *                                       says the machine already has one.
 *   <home>/uniterra/desktop-app.json   the application record, when the sample
 *                                       says one is there. Its `shellDigest` is
 *                                       the SHA-256 of the placed
 *                                       `apps/desktop/lib/main.js`, so "published"
 *                                       is a fact of the machine rather than a
 *                                       lucky digest.
 *   <home-of-the-boot>/Applications/uniterra.app
 *                                       the installed copy and its own Info.plist.
 *   <home-of-the-boot>/Applications/Harness Dev.app
 *                                       the development bundle an earlier delivery
 *                                       staged, for the removal branch.
 *   <scratch>/tools/open              a stand-in `open`, first on the boot's PATH,
 *                                       so the verb never launches a real
 *                                       application and the sample can make it
 *                                       fail.
 *
 * The boot's `HOME` is a scratch directory (`machine.userHome`), never the real
 * user's home, so the installed copy the verb writes lands there.
 *
 * Nothing here decides whether the verb may open the application; it places the
 * machine the sample names and reads back what the boot left.
 */

import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { artifactContents } from './checkout.mjs';
import { fault } from './fault.mjs';

/** The product name the published application carries (`packages/uniterra/src/brand.js`). */
const PRODUCT_NAME = 'uniterra';

/** The application identifier the packed bundle carries (`packages/uniterra/src/brand.js`). */
const PRODUCT_IDENTIFIER = 'com.uniterra.desktop';

/** The version the bench's stand-in bundle declares; the record takes it from the bundle. */
const APP_VERSION = '0.0.0-bench';

/** The publication stamp the placed record carries. */
const PUBLISHED_AT = '2026-12-04T00:00:00.000Z';

/** The earlier stamp a copy installed from another publication carries. */
const EARLIER_AT = '2026-12-03T00:00:00.000Z';

/** The name of the installed bundle (`packages/uniterra/src/brand.js`). */
const INSTALLED_APP_NAME = `${PRODUCT_NAME}.app`;

/** The development bundle an earlier delivery staged (`packages/uniterra/src/brand.js`). */
const LEGACY_APP_NAME = 'Harness Dev.app';

/** That bundle's identifier prefix (`packages/uniterra/src/brand.js`). */
const LEGACY_IDENTIFIER = 'com.deepseek.harness.dev.bench';

/** Another product's identifier, for the foreign bundle and identity branches. */
const FOREIGN_IDENTIFIER = 'com.example.other';

/** The package the packaging command filters on. */
const DESKTOP_PACKAGE = '@deepseek-ai/dsh-desktop';

/** The vendored tree's packaging target, as the verb computes it from `process.arch`. */
const PACKAGING_TARGET = process.arch === 'x64' ? 'mac-x64' : 'mac-arm64';

/** What a published application may be, as a sample names it. */
const publishedKinds = ['absent', 'present', 'unreadable', 'foreign-product', 'foreign-repository', 'shell-changed', 'app-path-differs', 'app-gone'];

/** What the installed copy may be. */
const installedKinds = ['absent', 'current', 'another-publication', 'foreign', 'unreadable-info'];

/** What the packaging stand-in may end with. */
const packagingOutcomes = ['ok', 'exit'];

/** What the packaging stand-in may leave when it returns zero. */
const packagingBundles = ['product', 'foreign-identity', 'no-executable', 'no-plist'];

/** What the stand-in `open` may do. */
const openOutcomes = ['ok', 'exit'];

/** What a `Harness Dev.app` in the applications directory may be. */
const legacyKinds = ['absent', 'legacy', 'foreign'];

/** The application description's own fields. */
const applicationFields = ['published', 'installed', 'packaging', 'open', 'legacy'];

/** What a stand-in icon service may answer. */
const iconAssetStates = ['unreadable'];

/**
 * Normalise one sample's `icon` description: a stand-in app-icon service whose
 * artwork cannot be read.
 * @param value - the parsed `icon` value, or undefined.
 * @returns {null | { assets: 'unreadable' }} the icon state to place.
 * @throws {import('./fault.mjs').BenchFault} when the description is not one this contract can express.
 */
export function describeIcon(value) {
  if (value === undefined) return null;
  if (!isPlainObject(value)) throw fault('sample-unreadable', 'icon must be an object describing the stand-in icon service');
  for (const field of Object.keys(value)) {
    if (field !== 'assets') throw fault('sample-unreadable', 'icon carries ' + JSON.stringify(field) + '; accepted: assets');
  }
  if (!iconAssetStates.includes(value.assets)) {
    throw fault('sample-unreadable', 'icon.assets must be one of ' + iconAssetStates.join(', ') + ', got ' + JSON.stringify(value.assets));
  }
  return { assets: value.assets };
}

/**
 * Replace the placed app-icon service's entry with a stand-in whose artwork
 * paths do not exist. The bundle still imports (so its row mounts and provides
 * the service); what changes is what `assets()` answers.
 * @param options - the machine, the profile and the icon state.
 * @param options.machine - the sample's scratch machine.
 * @param options.profile - the profile whose placed package is written.
 * @param options.icon - the normalised icon description, or null.
 * @param steps - the sample's step log to append to.
 * @returns {null | object} what the machine now carries.
 * @throws {import('./fault.mjs').BenchFault} when the stand-in cannot be written.
 */
export function placeIconStub({ machine, profile, icon }, steps) {
  if (icon === null) return null;
  const macIcon = join(machine.root, 'no-such-icon.icns');
  const smallIcon = join(machine.root, 'no-such-icon.png');
  const file = join(machine.home, 'profiles', profile, 'node_modules', 'uniterra-app-icon', 'src', 'index.js');
  const source = [
    '/**',
    ' * The bench\'s stand-in app-icon service: the bundle imports and provides the',
    ' * service, and the artwork it answers is not on disk. A publication that reads',
    ' * the paths must refuse by name rather than package an unbranded application.',
    ' */',
    "export const name = 'uniterra-app-icon';",
    'export function apply(ctx) {',
    '  ctx.provide(\'uniterraAppIcon\', {',
    '    assets: () => ({ macIcon: ' + JSON.stringify(macIcon) + ', smallIcon: ' + JSON.stringify(smallIcon) + ' }),',
    '  });',
    '}',
    '',
  ].join('\n');
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  } catch (error) {
    throw fault('machine-not-prepared', 'the stand-in icon service could not be written at ' + file, { path: file, message: error.message });
  }
  steps.push({
    kind: 'icon',
    detail: 'replaced the placed app-icon entry at ' + file + ' with a stand-in whose artwork paths do not exist (' + macIcon + ', ' + smallIcon + ')',
  });
  return { assets: icon.assets, file, macIcon, smallIcon };
}

/**
 * Whether a value is a plain JSON object.
 * @param value - the value.
 * @returns whether it is a non-null, non-array object.
 */
function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * One field of a sample description, with the accepted values in the message.
 * @param value - the field's value.
 * @param accepted - the values the field may carry.
 * @param where - the field's name for the failure message.
 * @returns the value.
 * @throws {import('./fault.mjs').BenchFault} when it is not one of the accepted values.
 */
function oneOf(value, accepted, where) {
  if (!accepted.includes(value)) {
    throw fault('sample-unreadable', where + ' must be one of ' + accepted.join(', ') + ', got ' + JSON.stringify(value));
  }
  return value;
}

/**
 * The packaging stand-in's description, normalised.
 * @param value - the sample's `application.packaging`, if it names one.
 * @returns the description.
 * @throws {import('./fault.mjs').BenchFault} when it asks for a run the bench cannot place.
 */
function describePackaging(value) {
  if (value === undefined) return { outcome: 'ok', status: null, bundle: 'product' };
  if (!isPlainObject(value)) throw fault('sample-unreadable', 'application.packaging must be an object: it describes what the packaging stand-in does');
  for (const field of Object.keys(value)) {
    if (!['outcome', 'status', 'bundle'].includes(field)) {
      throw fault('sample-unreadable', 'application.packaging carries ' + JSON.stringify(field) + '; accepted: outcome, status, bundle');
    }
  }
  const outcome = oneOf(value.outcome, packagingOutcomes, 'application.packaging.outcome');
  if (outcome === 'ok') {
    if (value.status !== undefined) {
      throw fault('sample-unreadable', 'application.packaging.outcome "ok" carries no status; the stand-in returns zero');
    }
    return { outcome, status: null, bundle: oneOf(value.bundle, packagingBundles, 'application.packaging.bundle') };
  }
  if (!Number.isInteger(value.status) || value.status < 1 || value.status > 255) {
    throw fault('sample-unreadable', 'application.packaging.status must be the non-zero code (1-255) the stand-in exits with; got ' + JSON.stringify(value.status));
  }
  if (value.bundle !== undefined) {
    throw fault('sample-unreadable', 'application.packaging.outcome "exit" writes no bundle, so it carries no bundle');
  }
  return { outcome, status: value.status, bundle: null };
}

/**
 * The stand-in `open`'s description, normalised.
 * @param value - the sample's `application.open`, if it names one.
 * @returns the description.
 * @throws {import('./fault.mjs').BenchFault} when it asks for an ending the stand-in cannot produce.
 */
function describeOpen(value) {
  if (value === undefined) return { outcome: 'ok', status: null };
  if (!isPlainObject(value)) throw fault('sample-unreadable', 'application.open must be an object: it describes what the stand-in open does');
  for (const field of Object.keys(value)) {
    if (!['outcome', 'status'].includes(field)) {
      throw fault('sample-unreadable', 'application.open carries ' + JSON.stringify(field) + '; accepted: outcome, status');
    }
  }
  const outcome = oneOf(value.outcome, openOutcomes, 'application.open.outcome');
  if (outcome === 'ok') {
    if (value.status !== undefined) throw fault('sample-unreadable', 'application.open.outcome "ok" carries no status');
    return { outcome, status: null };
  }
  if (!Number.isInteger(value.status) || value.status < 1 || value.status > 255) {
    throw fault('sample-unreadable', 'application.open.status must be the non-zero code (1-255) the stand-in exits with; got ' + JSON.stringify(value.status));
  }
  return { outcome, status: value.status };
}

/**
 * Normalise one sample's `application` description.
 * @param value - the parsed `application` value, or undefined.
 * @param checkout - the normalised checkout, or null.
 * @returns {{
 *   published: string,
 *   installed: string,
 *   packaging: { outcome: string, status: number | null, bundle: string | null },
 *   open: { outcome: string, status: number | null },
 *   legacy: string,
 * }} the application state to place.
 * @throws {import('./fault.mjs').BenchFault} when the description asks for a machine the bench cannot place.
 */
export function describeApplication(value, checkout) {
  if (value !== undefined && !isPlainObject(value)) {
    throw fault('sample-unreadable', 'application must be an object describing the desktop application the machine carries');
  }
  for (const field of Object.keys(value ?? {})) {
    if (!applicationFields.includes(field)) {
      throw fault('sample-unreadable', 'application carries ' + JSON.stringify(field) + '; accepted: ' + applicationFields.join(', '));
    }
  }
  const published = oneOf(value?.published ?? 'absent', publishedKinds, 'application.published');
  const installed = oneOf(value?.installed ?? 'absent', installedKinds, 'application.installed');
  const legacy = oneOf(value?.legacy ?? 'absent', legacyKinds, 'application.legacy');
  if (published !== 'absent' && (checkout === null || checkout.artifacts !== 'present')) {
    throw fault(
      'impossible-placement',
      'the sample asks for a published application (' + JSON.stringify(published) + '), but a published record names a shell digest that can only be taken from the placed apps/desktop/lib/main.js: the machine needs a checkout with its launch artifacts present',
      { published, checkout: checkout === null ? null : checkout.artifacts },
    );
  }
  if (installed !== 'absent' && published === 'absent') {
    throw fault(
      'impossible-placement',
      'the sample asks for an installed copy (' + JSON.stringify(installed) + ') on a machine with no published record; the verb judges the install against the record, so no installed state is reachable without one',
      { installed, published },
    );
  }
  return {
    published,
    installed,
    packaging: describePackaging(value?.packaging),
    open: describeOpen(value?.open),
    legacy,
  };
}

/**
 * The application bundle a packaging run of one checkout produces.
 * @param root - the checkout's absolute root.
 * @returns the absolute `.app` path.
 */
function packagedAppPath(root) {
  return join(
    root, 'vendor', 'dsh-harness', 'apps', 'desktop', '.desktop-build', 'targets', PACKAGING_TARGET,
    'unsigned-artifacts', PACKAGING_TARGET, `${PRODUCT_NAME}.app`,
  );
}

/**
 * A bundle's Info.plist as the product reads it: a JSON object with the five
 * fields the product checks.
 * @param options.identifier - `CFBundleIdentifier`.
 * @param options.name - `CFBundleName`.
 * @param options.version - `CFBundleShortVersionString`.
 * @param options.executable - `CFBundleExecutable`.
 * @returns the plist object.
 */
function infoPlist({ identifier, name, version = APP_VERSION, executable }) {
  return {
    CFBundleIdentifier: identifier,
    CFBundleName: name,
    CFBundleDisplayName: name,
    CFBundleShortVersionString: version,
    CFBundleExecutable: executable,
  };
}

/**
 * Write one application bundle: the Info.plist and, unless the sample leaves it
 * out, `Contents/MacOS/<executable>`.
 * @param appPath - the `.app` directory.
 * @param options - what the bundle declares and whether its executable is there.
 * @param options.identifier - the bundle identifier.
 * @param options.name - the bundle name.
 * @param options.executable - the executable name.
 * @param options.withExecutable - whether to write `Contents/MacOS/<executable>`.
 * @param options.withPlist - whether to write `Contents/Info.plist`.
 */
function writeBundle(appPath, { identifier, name, executable, withExecutable = true, withPlist = true }) {
  rmSync(appPath, { recursive: true, force: true });
  mkdirSync(join(appPath, 'Contents', 'MacOS'), { recursive: true });
  if (withPlist) {
    writeFileSync(join(appPath, 'Contents', 'Info.plist'), JSON.stringify(infoPlist({ identifier, name, executable }), undefined, 2) + '\n');
  }
  if (withExecutable) {
    const file = join(appPath, 'Contents', 'MacOS', executable);
    writeFileSync(file, '#!/bin/sh\n# The bench\'s stand-in application; the product never launches it.\nexit 0\n');
    chmodSync(file, 0o755);
  }
}

/**
 * The digest of one file, or the empty string when it cannot be read.
 * @param path - the file.
 * @returns the SHA-256 hex digest.
 */
function digestOf(path) {
  try {
    return createHash('sha256').update(readFileSync(path)).digest('hex');
  } catch {
    return '';
  }
}

/**
 * The record a published application carries.
 * @param options.repository - the checkout root the record names.
 * @param options.appPath - the bundle the record names.
 * @param options.shellDigest - the digest of the shell the bundle was packaged from.
 * @param options.fields - the record's own strings to override.
 * @returns the record, ready to serialise.
 */
function appRecord({ repository, appPath, shellDigest, fields = {} }) {
  return {
    schemaVersion: 1,
    productName: PRODUCT_NAME,
    identifier: PRODUCT_IDENTIFIER,
    version: APP_VERSION,
    shellDigest,
    repository,
    appPath,
    publishedAt: PUBLISHED_AT,
    installedPath: '',
    installedFrom: '',
    ...fields,
  };
}

/**
 * The stand-in packaging command's source.
 *
 * It is the file `pnpm --filter @deepseek-ai/dsh-desktop exec tsx` resolves on
 * this machine (`apps/desktop/node_modules/.bin/tsx`), and it reports what the
 * verb gave it before it writes (or refuses to write) the bundle: its arguments,
 * its working directory, the interpreter it runs on and the environment's store
 * and brand variables. The sample names the ending; the plugin reads the line.
 * @param options - the machine it serves.
 * @param options.appPath - the bundle path a successful run writes.
 * @param options.packaging - the normalised packaging description.
 * @returns the command's source.
 */
function packagingSource({ appPath, packaging }) {
  const lines = [
    '#!/usr/bin/env node',
    '/**',
    ' * The bench\'s stand-in packaging entry: the `tsx` that',
    ' * `pnpm --filter @deepseek-ai/dsh-desktop exec tsx scripts/package-target.ts',
    ' * <target> --dir --unsigned` resolves on this machine. It reports the call it',
    ' * received, then writes the application bundle or exits the way the sample says.',
    ' */',
    "import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';",
    "import { join } from 'node:path';",
    'const appPath = ' + JSON.stringify(appPath) + ';',
    'const outcome = ' + JSON.stringify(packaging.outcome) + ';',
    'const status = ' + String(packaging.status ?? 1) + ';',
    'const bundle = ' + JSON.stringify(packaging.bundle) + ';',
    'const version = ' + JSON.stringify(APP_VERSION) + ';',
    "const args = process.argv.slice(2);",
    "const pathEntries = String(process.env.PATH ?? '').split(':').filter(entry => entry !== '');",
    "process.stdout.write('uniterra-desktop-package: ran ' + args.join(' ') + ' in ' + process.cwd() + '\\n');",
    "process.stdout.write('uniterra-desktop-package: node ' + process.version + ' at ' + process.execPath + '\\n');",
    "process.stdout.write('uniterra-desktop-package: env store=' + String(process.env.npm_config_store_dir ?? '') + ' path=' + pathEntries.join(',') + ' electron=' + String(process.env.ELECTRON_RUN_AS_NODE ?? '') + '\\n');",
    "process.stdout.write('uniterra-desktop-package: brand product=' + String(process.env.DSH_DESKTOP_BRAND_PRODUCT_NAME ?? '') + ' id=' + String(process.env.DSH_DESKTOP_BRAND_APP_ID ?? '') + ' icon=' + String(process.env.DSH_DESKTOP_BRAND_ICON ?? '') + ' iconPresent=' + (existsSync(String(process.env.DSH_DESKTOP_BRAND_ICON ?? '')) ? 'yes' : 'no') + '\\n');",
    "if (outcome === 'exit') { process.stdout.write('uniterra-desktop-package: exited ' + String(status) + ' without writing a bundle\\n'); process.exit(status); }",
    'rmSync(appPath, { recursive: true, force: true });',
    "mkdirSync(join(appPath, 'Contents', 'MacOS'), { recursive: true });",
    "if (bundle !== 'no-plist') {",
    "  const identifier = bundle === 'foreign-identity' ? 'com.example.other' : 'com.uniterra.desktop';",
    '  writeFileSync(',
    "    join(appPath, 'Contents', 'Info.plist'),",
    "    JSON.stringify({ CFBundleIdentifier: identifier, CFBundleName: 'uniterra', CFBundleDisplayName: 'uniterra', CFBundleShortVersionString: version, CFBundleExecutable: 'uniterra' }, undefined, 2) + '\\n',",
    '  );',
    '}',
    "if (bundle !== 'no-executable') {",
    "  const executable = join(appPath, 'Contents', 'MacOS', 'uniterra');",
    "  writeFileSync(executable, '#!/bin/sh\\nexit 0\\n');",
    '  chmodSync(executable, 0o755);',
    '}',
    "process.stdout.write('uniterra-desktop-package: wrote ' + appPath + '\\n');",
    '',
  ];
  return lines.join('\n');
}

/**
 * The vendored desktop package the packaging command needs to be a package.
 * @returns its package.json, ready to serialise.
 */
function vendoredDesktopPackage() {
  return {
    name: DESKTOP_PACKAGE,
    version: APP_VERSION,
    private: true,
    description: 'The vendored desktop package as the bench places it: enough of a package for `pnpm --filter @deepseek-ai/dsh-desktop exec` to run the stand-in packaging entry',
  };
}

/**
 * Write one file of the checkout, naming it when the machine refuses it.
 * @param path - the file.
 * @param text - its contents.
 * @param mode - the permission bits to set, when it must be executable.
 * @throws {import('./fault.mjs').BenchFault} when the file cannot be written.
 */
function write(path, text, mode) {
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
    if (mode !== undefined) chmodSync(path, mode);
  } catch (error) {
    throw fault('machine-not-prepared', 'the application state could not be placed: ' + path + ' cannot be written', {
      path,
      message: error.message,
    });
  }
}

/**
 * Place the application state one sample names.
 *
 * `checkout` is the placed checkout (or null); the published bundle and the
 * packaging stand-ins live inside it, so a machine with no checkout can carry
 * only the open stand-in and a development bundle in its `HOME`.
 * @param options - the machine and the state.
 * @param options.machine - the sample's scratch machine (`root`, `home`, `userHome`).
 * @param options.application - the normalised application description.
 * @param options.checkout - the placed checkout, or null.
 * @param steps - the sample's step log to append to.
 * @returns {object} what the machine now carries.
 */
export function placeApplication({ machine, application, checkout }, steps) {
  const toolsDirectory = join(machine.root, 'tools');
  const openPath = join(toolsDirectory, 'open');
  const openLog = join(machine.root, 'open.log');
  const openExit = application.open.outcome === 'exit' ? String(application.open.status) : '0';
  write(
    openPath,
    [
      '#!/bin/sh',
      '# The bench\'s stand-in `open`: first on the boot\'s PATH, so the desktop verb',
      '# never launches a real application. It records its arguments (the verb captures',
      '# its output, so a line on stdout would not be observable) and ends the way the',
      '# sample says.',
      'printf \'%s\\n\' "$*" >> ' + JSON.stringify(openLog),
      'exit ' + openExit,
      '',
    ].join('\n'),
    0o755,
  );

  const installedPath = join(machine.userHome, 'Applications', INSTALLED_APP_NAME);
  const legacyPath = join(machine.userHome, 'Applications', LEGACY_APP_NAME);
  // The digest a publication of this machine must record. The shell is the
  // placed `apps/desktop/lib/main.js`; when the build has not run yet, the
  // stand-in build entry will write the bench's fixed artifact contents, so the
  // expected digest is taken from that text.
  let shellDigest = checkout === null ? '' : digestOf(checkout.artifacts.files[0]);
  if (checkout !== null && shellDigest === '' && checkout.build.produces === 'artifacts') {
    shellDigest = createHash('sha256').update(artifactContents).digest('hex');
  }
  const detail = {
    published: application.published,
    installed: application.installed,
    packaging: application.packaging,
    open: application.open,
    legacy: application.legacy,
    openPath,
    openLog,
    recordPath: join(machine.home, 'uniterra', 'desktop-app.json'),
    appPath: checkout === null ? null : packagedAppPath(checkout.root),
    installedPath,
    legacyPath,
    version: APP_VERSION,
    publishedAt: PUBLISHED_AT,
    earlierAt: EARLIER_AT,
    shellDigest,
  };

  if (checkout !== null) {
    const vendoredRoot = checkout.vendoredRoot;
    const desktopRoot = join(vendoredRoot, 'apps', 'desktop');
    write(join(vendoredRoot, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n');
    write(join(desktopRoot, 'package.json'), JSON.stringify(vendoredDesktopPackage(), undefined, 2) + '\n');
    write(
      join(desktopRoot, 'scripts', 'package-target.ts'),
      '/**\n * The bench\'s stand-in packaging entry path. The verb passes this path to its\n * packaging command, and the stand-in `tsx` beside it is what actually runs.\n */\n',
    );
    write(
      join(desktopRoot, 'node_modules', '.bin', 'tsx'),
      packagingSource({ appPath: detail.appPath, packaging: application.packaging }),
      0o755,
    );

    if (application.published !== 'absent' && application.published !== 'app-gone') {
      if (application.published === 'foreign-product') {
        writeBundle(detail.appPath, { identifier: FOREIGN_IDENTIFIER, name: PRODUCT_NAME, executable: PRODUCT_NAME });
      } else {
        writeBundle(detail.appPath, { identifier: PRODUCT_IDENTIFIER, name: PRODUCT_NAME, executable: PRODUCT_NAME });
      }
    }

    if (application.published !== 'absent') {
      const shell = checkout.artifacts.files[0];
      const shellDigest = digestOf(shell);
      const fields = {};
      if (application.published === 'foreign-product') {
        fields.productName = 'example';
        fields.identifier = FOREIGN_IDENTIFIER;
      } else if (application.published === 'foreign-repository') {
        fields.repository = join(checkout.root, 'another-checkout');
      } else if (application.published === 'shell-changed') {
        fields.shellDigest = createHash('sha256').update('another build of this shell\n').digest('hex');
      } else if (application.published === 'app-path-differs') {
        fields.appPath = join(dirname(detail.appPath), 'another.app');
      } else if (application.published === 'app-gone') {
        // The record names the expected bundle; the bundle itself is not placed.
      }
      if (application.installed === 'current' || application.installed === 'foreign' || application.installed === 'unreadable-info') {
        fields.installedPath = installedPath;
        fields.installedFrom = PUBLISHED_AT;
      } else if (application.installed === 'another-publication') {
        fields.installedPath = installedPath;
        fields.installedFrom = EARLIER_AT;
      }
      const record = appRecord({
        repository: checkout.root,
        appPath: detail.appPath,
        shellDigest,
        fields,
      });
      write(detail.recordPath, JSON.stringify(record, undefined, 2) + '\n');
      if (application.published === 'unreadable') {
        write(detail.recordPath, '{"schemaVersion": 1, "productName": ');
      }
    }

    if (application.installed !== 'absent') {
      if (application.installed === 'foreign') {
        writeBundle(installedPath, { identifier: FOREIGN_IDENTIFIER, name: 'other', executable: 'other' });
      } else if (application.installed === 'unreadable-info') {
        writeBundle(installedPath, { identifier: PRODUCT_IDENTIFIER, name: PRODUCT_NAME, executable: PRODUCT_NAME, withPlist: false });
      } else {
        writeBundle(installedPath, { identifier: PRODUCT_IDENTIFIER, name: PRODUCT_NAME, executable: PRODUCT_NAME });
      }
    }
  }

  if (application.legacy === 'legacy') {
    writeBundle(legacyPath, { identifier: LEGACY_IDENTIFIER, name: 'Harness Dev', executable: 'Harness Dev' });
  } else if (application.legacy === 'foreign') {
    writeBundle(legacyPath, { identifier: FOREIGN_IDENTIFIER, name: 'Harness Dev', executable: 'Harness Dev' });
  }

  steps.push({
    kind: 'application',
    detail:
      'placed the desktop application state: published ' + application.published +
      ', installed ' + application.installed +
      ', packaging ' + application.packaging.outcome +
      (application.packaging.bundle === null ? '' : '/' + application.packaging.bundle) +
      ', open ' + application.open.outcome +
      (application.open.status === null ? '' : ' ' + String(application.open.status)) +
      ', legacy ' + application.legacy,
  });
  return detail;
}

/**
 * Read one bundle's own declaration off disk, without deciding what it means.
 * @param appPath - the `.app` directory.
 * @returns its presence, the Info.plist's fields as found, and its executable.
 */
function readBundle(appPath) {
  const plistPath = join(appPath, 'Contents', 'Info.plist');
  if (!existsSync(appPath)) return { path: appPath, present: false, info: null, executablePresent: false };
  let info = null;
  if (existsSync(plistPath)) {
    try {
      const parsed = JSON.parse(readFileSync(plistPath, 'utf8'));
      const text = field => (typeof parsed[field] === 'string' ? parsed[field] : null);
      info = {
        identifier: text('CFBundleIdentifier'),
        name: text('CFBundleName'),
        displayName: text('CFBundleDisplayName'),
        version: text('CFBundleShortVersionString'),
        executable: text('CFBundleExecutable'),
      };
    } catch {
      info = null;
    }
  }
  const executablePresent = info !== null && info.executable !== null && existsSync(join(appPath, 'Contents', 'MacOS', info.executable));
  return { path: appPath, present: true, info, executablePresent };
}

/**
 * Read the application record off disk, without deciding whether it is usable.
 * @param path - the record's absolute path.
 * @returns the record as it is on disk.
 */
function readRecord(path) {
  const absent = {
    file: path,
    kind: 'absent',
    schemaVersion: null,
    productName: null,
    identifier: null,
    version: null,
    shellDigest: null,
    repository: null,
    appPath: null,
    publishedAt: null,
    installedPath: null,
    installedFrom: null,
  };
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return absent;
    return { ...absent, kind: 'unreadable', why: 'the application record cannot be read: ' + String(error) };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    return { ...absent, kind: 'unreadable', why: 'the application record is not valid JSON: ' + error.message };
  }
  if (!isPlainObject(parsed)) return { ...absent, kind: 'unreadable', why: 'the application record must hold a JSON object' };
  const text = field => (typeof parsed[field] === 'string' ? parsed[field] : null);
  return {
    file: path,
    kind: 'object',
    schemaVersion: typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : null,
    productName: text('productName'),
    identifier: text('identifier'),
    version: text('version'),
    shellDigest: text('shellDigest'),
    repository: text('repository'),
    appPath: text('appPath'),
    publishedAt: text('publishedAt'),
    installedPath: text('installedPath'),
    installedFrom: text('installedFrom'),
  };
}

/**
 * Read the stand-in `open`'s call log: one line per invocation, its arguments.
 * @param path - the log file.
 * @returns the calls, in order (an absent log is no calls).
 */
function readOpenLog(path) {
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return { log: path, calls: [] };
  }
  return { log: path, calls: raw.split('\n').filter(line => line !== '') };
}

/**
 * Read back what the desktop application left on the machine after one boot.
 * @param options - the machine.
 * @param options.home - the Harness home (`$DSH_HOME`).
 * @param options.userHome - the boot's `HOME`.
 * @param options.application - the placed application description (for the paths).
 * @param options.checkout - the placed checkout, or null.
 * @returns the record, the published bundle, the installed copy and the development bundle.
 */
export function readDesktopApp({ home, userHome, application, checkout }) {
  const installedPath = join(userHome, 'Applications', INSTALLED_APP_NAME);
  const legacyPath = join(userHome, 'Applications', LEGACY_APP_NAME);
  return {
    record: readRecord(join(home, 'uniterra', 'desktop-app.json')),
    published: readBundle(checkout === null ? '' : packagedAppPath(checkout.root)),
    installed: readBundle(installedPath),
    legacy: readBundle(legacyPath),
    open: readOpenLog(join(userHome, '..', 'open.log')),
    paths: {
      appPath: checkout === null ? null : packagedAppPath(checkout.root),
      installedPath,
      legacyPath,
      recordPath: join(home, 'uniterra', 'desktop-app.json'),
      version: APP_VERSION,
      publishedAt: PUBLISHED_AT,
      earlierAt: EARLIER_AT,
      packagingTarget: PACKAGING_TARGET,
      desktopPackage: checkout === null ? null : join(checkout.vendoredRoot, 'apps', 'desktop'),
    },
  };
}
