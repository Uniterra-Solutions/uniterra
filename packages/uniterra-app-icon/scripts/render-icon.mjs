#!/usr/bin/env node
/**
 * Render the bundle's icon assets from the supplied artwork.
 *
 * The artwork is a 1600×1600 JPEG of the product's mark on white. This script
 * derives the two files the bundle ships:
 *
 *   assets/uniterra.icns   the icon the staging puts into the desktop application
 *   assets/icon.png        the plugin's own icon in the plugin manager
 *
 * The composition is fixed by the plan's PRD (D7): the white background is kept,
 * the artwork's outer box occupies three quarters of the square canvas, and the
 * other quarter is split into one eighth of white on each side. The measurement
 * below is the artwork's outer box in the source, thresholded at any channel
 * below 245; it is re-measured when the artwork changes by thresholding the
 * source with the same rule (see README.md).
 *
 * Usage: node scripts/render-icon.mjs        (macOS: sips and iconutil)
 */

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const SOURCE = join(ROOT, 'assets', 'uniterra-mark.jpg');
const ICNS = join(ROOT, 'assets', 'uniterra.icns');
const PLUGIN_ICON = join(ROOT, 'assets', 'icon.png');

/** The source artwork's outer box, measured at 1600×1600 with any channel below 245. */
const ARTWORK = { x: 227, y: 312, width: 1141, height: 976 };
/** How much of the square canvas the artwork's outer box occupies (PRD D7). */
const ARTWORK_SHARE = 0.75;

/** Every size the iconset carries: the entry name is the file iconutil expects. */
const ICONSET = [
  { file: 'icon_16x16.png', size: 16 },
  { file: 'icon_16x16@2x.png', size: 32 },
  { file: 'icon_32x32.png', size: 32 },
  { file: 'icon_32x32@2x.png', size: 64 },
  { file: 'icon_128x128.png', size: 128 },
  { file: 'icon_128x128@2x.png', size: 256 },
  { file: 'icon_256x256.png', size: 256 },
  { file: 'icon_256x256@2x.png', size: 512 },
  { file: 'icon_512x512.png', size: 512 },
  { file: 'icon_512x512@2x.png', size: 1024 },
];

/** The edge of the square canvas the composition targets, from the measured box. */
const CANVAS = Math.round(Math.max(ARTWORK.width, ARTWORK.height) / ARTWORK_SHARE);

/**
 * Run one macOS image tool, mapping its failure to a one-line refusal.
 * @param tool - absolute tool path.
 * @param args - its arguments.
 */
function run(tool, args) {
  try {
    execFileSync(tool, args, { stdio: 'pipe' });
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`render-icon: ${tool} failed (${args.join(' ')}): ${reason}`);
  }
}

/**
 * The SHA-256 of a file, for the report.
 * @param path - the file.
 * @returns its hex digest.
 */
function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

const work = mkdtempSync(join(tmpdir(), 'uniterra-icon-'));
try {
  // The source's artwork is centred within a few pixels of the canvas centre, so
  // a centred crop of CANVAS×CANVAS puts the measured box at 3/4 of every edge.
  const canvas = join(work, 'canvas.png');
  run('/usr/bin/sips', [
    '-s',
    'format',
    'png',
    '-c',
    String(CANVAS),
    String(CANVAS),
    SOURCE,
    '--out',
    canvas,
  ]);

  const iconset = join(work, 'uniterra.iconset');
  execFileSync('/bin/mkdir', [iconset]);
  for (const { file, size } of ICONSET) {
    run('/usr/bin/sips', [
      '-s',
      'format',
      'png',
      '-z',
      String(size),
      String(size),
      canvas,
      '--out',
      join(iconset, file),
    ]);
  }
  run('/usr/bin/iconutil', ['-c', 'icns', iconset, '-o', ICNS]);
  run('/usr/bin/sips', ['-s', 'format', 'png', '-z', '512', '512', canvas, '--out', PLUGIN_ICON]);

  // The plugin's own icon is capped at 256 KiB by the plugin surface; a smaller
  // render is the honest fallback when the artwork's gradient will not compress.
  if (statSync(PLUGIN_ICON).size > 256 * 1024) {
    run('/usr/bin/sips', ['-s', 'format', 'png', '-z', '256', '256', canvas, '--out', PLUGIN_ICON]);
  }
  writeFileSync(
    join(ROOT, 'assets', 'artwork.txt'),
    [
      `source: ${sha256(SOURCE)}`,
      `canvas: ${String(CANVAS)}x${String(CANVAS)} (artwork box ${String(ARTWORK.width)}x${String(ARTWORK.height)}, share ${String(ARTWORK_SHARE)})`,
      `uniterra.icns: ${sha256(ICNS)}`,
      `icon.png: ${sha256(PLUGIN_ICON)}`,
      '',
    ].join('\n'),
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}

console.log(
  `render-icon: wrote ${ICNS} (${String(statSync(ICNS).size)} bytes) and ${PLUGIN_ICON} (${String(statSync(PLUGIN_ICON).size)} bytes)`,
);
