/**
 * Publishing the product's application.
 *
 * The application is the vendored desktop packaged by the vendored packaging
 * entry, branded from `brand.js`, and left unsigned: this product ships a local
 * build, not a notarized release. A run that returns zero has produced a bundle,
 * but a bundle on disk is not yet "published": the completion record is written
 * only after the bundle's own `Info.plist` names this product, this identifier and
 * a version, so a package that silently kept another identity is refused here
 * rather than installed and opened.
 */

import { existsSync, statSync } from 'node:fs';
import { appRecordPath, judgeAppState, writeAppRecord } from './app-record.js';
import {
  PRODUCT_IDENTIFIER,
  PRODUCT_NAME,
  PRODUCT_VERSION,
  packagingEnvironment,
} from './brand.js';
import { bundleExecutablePath, bundleFacts, hasUpdateFeed, shellDigest } from './bundle.js';
import { runOnTerminal } from './process.js';
import { packagedAppPath } from './repository.js';

/**
 * A thrown value as one line, without losing a message that is not an `Error`.
 * @param error - the thrown or reported value.
 * @returns its text.
 */
function describe(error) {
  if (error instanceof Error) return error.message;
  return String(error);
}

/**
 * How a child process ended, for a diagnostic.
 * @param outcome - how the child ended.
 * @returns `exit 3`, or `signal SIGINT` when a signal ended it.
 */
function endedAs(outcome) {
  if (outcome.signal !== null) return `signal ${outcome.signal}`;
  return `exit ${String(outcome.status)}`;
}

/**
 * The commit a delivered tree was installed from, as the packaging run reads it.
 *
 * Packaging asks Git for the commit twice: the packaging entry stamps the build record it writes, and the
 * client rebuild inside that run stamps the browser artifacts. A source archive has no Git for either to
 * ask. The remote entry recorded the release commit when it built the tree; passing it here is what lets a
 * tree delivered by `npx` be packaged at all. A checkout names no commit this way: its own Git is the
 * authority, and a caller's uncommitted changes must still be recorded.
 * @param repository - the checkout the packaging run reads.
 * @returns the variables that carry the recorded commit, empty for a Git checkout.
 */
export function buildProvenance(repository) {
  if (repository.recordedCommit === undefined) return {};
  return {
    DSH_DESKTOP_BUILD_COMMIT: repository.recordedCommit,
    DSH_DESKTOP_BUILD_DIRTY: '0',
    DSH_CLIENT_COMMIT_HASH: repository.recordedCommit,
  };
}

/**
 * Whether this checkout's application has been published.
 * @param options.home - the product home.
 * @param options.repository - the checkout the record must name.
 * @returns the verdict and the sentence the verb prints for it.
 */
export function publishedAppState({ home, repository }) {
  return judgeAppState({
    recordPath: appRecordPath(home),
    repository: repository.root,
    appPath: packagedAppPath(repository, PRODUCT_NAME),
    productName: PRODUCT_NAME,
    identifier: PRODUCT_IDENTIFIER,
    shellDigest: shellDigest(repository),
  });
}

/**
 * Package this checkout's application, branded as this product, and record it.
 *
 * The packaging entry runs on the environment's package manager with the
 * environment's variables plus the brand; it produces the whole application,
 * including the runtime tree and the packaged dsh, which is why it takes minutes.
 * @param options.home - the product home.
 * @param options.repository - the checkout to package.
 * @param options.runtime - the `uniterraRuntime` service.
 * @param options.icon - the `uniterraAppIcon` service, which supplies the artwork.
 * @param options.now - the publication timestamp the record carries.
 * @returns the publication, or the named refusal that ended it.
 */
export function publishApplication({
  home,
  repository,
  runtime,
  icon,
  now = new Date().toISOString(),
}) {
  // The path a person reads, under a name that does not repeat a word this
  // product keeps to itself.
  const notePath = appRecordPath(home);
  if (icon === undefined || typeof icon.assets !== 'function') {
    return {
      ok: false,
      reason: 'app-icon-unavailable',
      detail: 'this installation comes without its product icon, so the application cannot be branded',
    };
  }
  let assets;
  try {
    assets = icon.assets();
  } catch (error) {
    return { ok: false, reason: 'app-icon-unavailable', detail: describe(error) };
  }
  // The packaging tool would refuse an unreadable icon with its own prefix, and only after the
  // build; checking here names the product refusal before anything is packaged.
  for (const [name, path] of [
    ['macIcon', assets.macIcon],
    ['smallIcon', assets.smallIcon],
  ]) {
    try {
      if (typeof path !== 'string' || !statSync(path).isFile()) throw new Error('not a file');
    } catch {
      return {
        ok: false,
        reason: 'app-icon-unavailable',
        detail: `the app-icon service names no readable ${name} (${String(path)})`,
      };
    }
  }
  const appPath = packagedAppPath(repository, PRODUCT_NAME);
  const launcher = runtime.packageManager;
  const outcome = runOnTerminal(
    launcher.command,
    [
      ...launcher.args,
      '--filter',
      '@deepseek-ai/dsh-desktop',
      'exec',
      'tsx',
      repository.packagingScript,
      repository.packagingTarget,
      '--dir',
      '--unsigned',
    ],
    {
      cwd: repository.vendoredRoot,
      env: runtime.environment({ ...packagingEnvironment(assets), ...buildProvenance(repository) }),
    },
  );
  if (outcome.error !== undefined) {
    return {
      ok: false,
      reason: 'package-failed',
      detail: `the packaging run could not start (${launcher.command}): ${describe(outcome.error)}`,
    };
  }
  if (outcome.status !== 0) {
    return {
      ok: false,
      reason: 'package-failed',
      detail: `the packaging run ended with ${endedAs(outcome)}`,
    };
  }
  const read = bundleFacts(appPath);
  if (!read.ok) return { ok: false, reason: 'package-failed', detail: read.detail };
  const facts = read.facts;
  const executable = bundleExecutablePath(appPath, facts);
  const refusal = judgePackagedBundle({ appPath, facts, executable });
  if (refusal !== undefined) return { ok: false, ...refusal };
  try {
    writeAppRecord(appRecordPath(home), {
      productName: PRODUCT_NAME,
      identifier: PRODUCT_IDENTIFIER,
      version: facts.version,
      shellDigest: shellDigest(repository),
      repository: repository.root,
      appPath,
      publishedAt: now,
      installedPath: '',
      installedFrom: '',
    });
  } catch (error) {
    return {
      ok: false,
      reason: 'package-failed',
      detail: `the packaged application could not be noted at ${notePath}: ${describe(error)}`,
    };
  }
  return {
    ok: true,
    appPath,
    facts,
    detail: `packaged ${PRODUCT_NAME} ${PRODUCT_VERSION} at ${appPath} (application bundle ${facts.version})`,
  };
}

/**
 * Whether a packaged bundle may be recorded as this product's publication.
 *
 * The checks run after the packaging entry returned zero and before the record is
 * written: a bundle that kept another identity, declares no version, has no
 * executable, or carries an app-side update feed is refused instead of installed.
 * @param options.appPath - the packaged `.app`.
 * @param options.facts - the bundle's `Info.plist` facts.
 * @param options.executable - the executable path the facts name.
 * @returns the named refusal, or `undefined` when the bundle may be recorded.
 */
export function judgePackagedBundle({ appPath, facts, executable }) {
  if (facts.identifier !== PRODUCT_IDENTIFIER) {
    return {
      reason: 'package-failed',
      detail: `the packaged application carries ${facts.identifier === '' ? 'no identifier' : facts.identifier}, not ${PRODUCT_IDENTIFIER}`,
    };
  }
  if (facts.name !== PRODUCT_NAME && facts.displayName !== PRODUCT_NAME) {
    return {
      reason: 'package-failed',
      detail: `the packaged application is named ${facts.name === '' ? (facts.displayName === '' ? 'nothing' : facts.displayName) : facts.name}, not ${PRODUCT_NAME}`,
    };
  }
  if (facts.version === '')
    return { reason: 'package-failed', detail: 'the packaged application declares no version' };
  if (facts.executable === '' || !existsSync(executable)) {
    return {
      reason: 'package-failed',
      detail: `the packaged application has no executable at ${executable}`,
    };
  }
  if (hasUpdateFeed(appPath)) {
    return {
      reason: 'app-update-feed',
      detail:
        "the packaged application carries an app-side update feed (Contents/Resources/app-update.yml); this product's CLI owns updates",
    };
  }
  return undefined;
}
