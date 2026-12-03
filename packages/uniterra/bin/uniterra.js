#!/usr/bin/env node
/**
 * The package's command: `npx @uniterra-solutions/uniterra`.
 *
 * The same package is also the desktop verb bundle a profile mounts; that row
 * imports `src/index.js` and never runs this file. This entry is the delivery:
 * it installs the version the package carries and hands every other command to
 * the installed CLI.
 */

import { main } from '../bootstrap/main.js';

process.exitCode = await main(process.argv.slice(2));
