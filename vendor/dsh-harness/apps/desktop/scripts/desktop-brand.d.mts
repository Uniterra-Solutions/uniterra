/** The identity one packaging run publishes. */
export interface DesktopBrand {
  readonly productName: string
  readonly appId: string
  readonly protocolName: string
  readonly schemes: readonly string[]
  readonly macIcon: string
  readonly smallIcon: string
  /** The product version the application presents, when the run names one. */
  readonly productVersion: string | undefined
}

/** Upstream identity, used when no brand variable is set. */
export const UPSTREAM_BRAND: {
  readonly productName: string
  readonly appId: string
  readonly protocolName: string
  readonly schemes: readonly string[]
}

export const BRAND_PRODUCT_NAME_ENV: string
export const BRAND_APP_ID_ENV: string
export const BRAND_SCHEMES_ENV: string
export const BRAND_PROTOCOL_NAME_ENV: string
export const BRAND_ICON_ENV: string
export const BRAND_SMALL_ICON_ENV: string
export const BRAND_PRODUCT_VERSION_ENV: string

/**
 * Resolve the application identity one packaging run publishes.
 * @param environment - Packaging environment.
 * @returns Published identity.
 */
export function desktopBrand(environment?: NodeJS.ProcessEnv): DesktopBrand

/**
 * The name a packaged application's bundle carries.
 * @param productName - Published application name.
 * @returns Bundle directory name.
 */
export function desktopBundleName(productName: string): string
