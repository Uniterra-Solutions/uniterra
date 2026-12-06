/**
 * The product's identity, declared once.
 *
 * Three things publish this identity and must agree: the packaging run that
 * brands the application bundle, the shell that names itself and its home, and
 * this CLI, which decides where the application is installed and which bundle is
 * the product's. The first two read it from the packaging environment and from
 * `apps/desktop/src/main.ts`; `scripts/check-cli-lifecycle.mjs` compares those
 * declarations with this file rather than trusting review.
 */

import { readFileSync } from 'node:fs';

/** The product's name: the bundle name, the menu bar, the About panel. */
export const PRODUCT_NAME = 'uniterra';

/**
 * The version this delivery publishes. The package's own manifest is the
 * authority: the CLI reads the same field, and the application's About panel and
 * the backend record carry this number rather than the vendored shell's.
 */
export const PRODUCT_VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;

/** The application identifier the bundled application and its registration carry. */
export const PRODUCT_IDENTIFIER = 'com.uniterra.desktop';

/** The directory the product owns under the user's home, as `DSH_HOME` names it. */
export const PRODUCT_HOME_DIRECTORY = '.uniterra';

/**
 * The URL schemes the application registers. `dsh` is the one the sign-in
 * completion link and the shell's deep-link handler use, so a launch from the
 * browser reaches this application; `uniterra` is the product's own name.
 */
export const PRODUCT_URL_SCHEMES = ['dsh', 'uniterra'];

/** The applications directory the product installs into, under the user's home. */
export const APPLICATIONS_DIRECTORY_NAME = 'Applications';

/** The bundle name an installed product application has. */
export const INSTALLED_APP_NAME = `${PRODUCT_NAME}.app`;

/**
 * The development bundles an earlier delivery staged into the applications
 * directory. They are this product's own artefacts, not another application, and
 * an install replaces them with the packaged application.
 */
export const LEGACY_APP_NAMES = ['Harness Dev.app'];

/** The identifier prefix those development bundles carry. */
export const LEGACY_IDENTIFIER_PREFIX = 'com.deepseek.harness.dev.';

/**
 * The packaging environment that publishes this identity.
 *
 * The names are the packaging path's own (`apps/desktop/scripts/desktop-brand.mjs`);
 * a change here without that module changes nothing, which is why a gate reads both.
 * @param {{ macIcon: string, smallIcon: string }} icons - absolute paths to the product's artwork.
 * @returns {Record<string, string>} variables merged into the packaging environment.
 */
export function packagingEnvironment(icons) {
  return {
    DSH_DESKTOP_BRAND_PRODUCT_NAME: PRODUCT_NAME,
    DSH_DESKTOP_BRAND_APP_ID: PRODUCT_IDENTIFIER,
    DSH_DESKTOP_BRAND_SCHEMES: PRODUCT_URL_SCHEMES.join(','),
    DSH_DESKTOP_BRAND_PROTOCOL_NAME: PRODUCT_NAME,
    DSH_DESKTOP_BRAND_ICON: icons.macIcon,
    DSH_DESKTOP_BRAND_SMALL_ICON: icons.smallIcon,
    DSH_DESKTOP_BRAND_PRODUCT_VERSION: PRODUCT_VERSION,
    // The browser build names the product in its page title; the shell reads the
    // same value from main.ts, so the window title never falls back to the
    // upstream placeholder.
    DSH_CLIENT_TITLE: PRODUCT_NAME,
  };
}
