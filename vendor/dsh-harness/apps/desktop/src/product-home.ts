/** Resolve the home a packaged launch uses, never writing into another installation's home. */

import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * Where a home records the environment this product provisioned. Only the
 * product's installer writes it, so its presence is this product's claim on the
 * directory; another dsh installation's home has no such record.
 */
const ENVIRONMENT_RECORD = join('runtime', 'record.json')

/** The home a launch uses, and the inherited home it declined to use. */
export interface ProductHome {
  /** Absolute home this launch reads and writes. */
  readonly home: string
  /** An inherited `DSH_HOME` this product did not prepare, when one was present. */
  readonly ignored?: string
}

/**
 * Whether a directory is a home this product prepared.
 * @param directory - absolute candidate home.
 * @returns true when the product's environment record is there.
 */
export function isProductHome(directory: string): boolean {
  return existsSync(join(directory, ENVIRONMENT_RECORD))
}

/**
 * Resolve the home a launch owns.
 *
 * An explicit `DSH_HOME` is honoured only when it is the product's default home
 * or a home this product prepared. Any other inherited value (an independently
 * installed dsh's home, or an unrelated directory) is declined: the launch uses
 * the product's default home instead of writing a gateway record, lock or log
 * into another installation's home.
 * @param environment - process environment carrying an optional `DSH_HOME`.
 * @param directory - the product-owned directory under the user's home.
 * @param base - the user's home directory.
 * @returns the home to use, and the declined value when one was inherited.
 */
export function resolveProductHome(
  environment: NodeJS.ProcessEnv,
  directory = '.uniterra',
  base = homedir(),
): ProductHome {
  const defaultHome = join(base, directory)
  const inherited = (environment.DSH_HOME ?? '').trim()
  if (inherited === '') return { home: defaultHome }
  const candidate = resolve(inherited)
  if (candidate === defaultHome || isProductHome(candidate)) return { home: candidate }
  return { home: defaultHome, ignored: candidate }
}
