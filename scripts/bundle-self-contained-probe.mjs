/**
 * Which imports of a bundle leave the package, and does it load?
 *
 *   <node> bundle-self-contained-probe.mjs <package-dir> <kind>=<url>…
 *
 * Leaving is decided by reading the package's own files: a relative specifier
 * is joined to the file that writes it, and the result is compared with the
 * package directory. Nothing outside the package is ever followed — that is the
 * finding. Bare specifiers are dependencies and are never followed either.
 *
 * Printing one JSON document: { written, refused, outcomes, walked }.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [packageArg, ...entryArgs] = process.argv.slice(2);
const root = packageArg.replace(/\/+$/u, '');
const entries = entryArgs.map((one) => {
  const at = one.indexOf('=');
  return { kind: one.slice(0, at), url: one.slice(at + 1) };
});

function modulesOf(dir) {
  const out = [];
  const visit = (at) => {
    let children = [];
    try {
      children = readdirSync(at, { withFileTypes: true });
    } catch {
      return;
    }
    for (const child of children) {
      const full = join(at, child.name);
      if (child.isSymbolicLink()) continue;
      if (child.isDirectory()) {
        if (child.name !== 'node_modules') visit(full);
      } else if (/\.(?:m?js|cjs)$/u.test(child.name)) {
        out.push(full);
      }
    }
  };
  visit(dir);
  return out;
}

function writtenOf(file) {
  let source = '';
  try {
    source = readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const pattern = /(?:^|[;\s}])(?:import|export)\s+(?:[^'"()`]*?\s+from\s+)?(['"])([^'"]+)\1|import\s*\(\s*(['"])([^'"]+)\3\s*\)/gu;
  const out = [];
  for (const match of source.matchAll(pattern)) {
    const specifier = match[2] ?? match[4];
    if (typeof specifier !== 'string' || !specifier.startsWith('.')) continue;
    out.push({
      file: relative(root, file),
      specifier,
      leaves: relative(root, join(file, '..', specifier)).startsWith('..'),
      line: source.slice(0, match.index).split('\n').length,
    });
  }
  return out;
}

const files = modulesOf(root);
const written = files.flatMap((file) => writtenOf(file));
const outcomes = [];
for (const entry of entries) {
  try {
    await import(entry.url);
    outcomes.push({ kind: entry.kind, outcome: 'PASS', message: null });
  } catch (error) {
    outcomes.push({ kind: entry.kind, outcome: String(error?.code ?? error?.name ?? 'ERROR'), message: String(error?.message ?? error).split('\n')[0] });
  }
}
process.stdout.write(JSON.stringify({ written, outcomes, walked: files.length }));
