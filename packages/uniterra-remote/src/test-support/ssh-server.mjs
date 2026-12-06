/**
 * The pieces of `ssh2`'s server and key parser that these tests need.
 *
 * `ssh2` is a CommonJS package whose ESM wrapper re-exports only some of its
 * names, so the server class is taken from its CommonJS surface rather than from
 * a named import that does not exist. This is the one place that knows how the
 * package is laid out, so a test that imports from here keeps working if that
 * changes.
 */

import { createRequire } from 'node:module';

const ssh2 = createRequire(import.meta.url)('ssh2');

/** The far-machine server these tests make connections to. */
export const Server = ssh2.Server;

/** The client these tests measure the far machine with. */
export const Client = ssh2.Client;

/** The key parser, used the way the product uses it. */
export const utils = ssh2.utils;
