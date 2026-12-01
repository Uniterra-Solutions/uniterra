/**
 * What the application told the user about a disabled plugin on one boot.
 *
 * The popup is a window, and this bench renders no window: it observes a boot
 * through the launcher's process and the state the boot leaves on disk. So the
 * contract's "a dialog appeared and what it named" is split into the two facts
 * that are observable without a renderer:
 *
 *   owed    this boot disabled a plugin for the first time, so a popup naming it
 *           is due (REQ-F-F3-4). Read off the check's own start diagnostic, which
 *           tells a plugin it just disabled ("temporarily disabled") from one it
 *           disabled on an earlier boot ("still disabled");
 *   named   exactly what the application announced, as name@version with the
 *           requirement that failed, from the same diagnostic.
 *
 * A plugin that is still disabled is not newly named: the dialog is for the
 * plugins this boot disabled. A plugin the check re-enabled is reported too,
 * because the next boot's announcement shrinks.
 *
 * The rendered popup is reported as not observable, with the reason, and is
 * never guessed: `popup.observable` is false on every machine this bench makes,
 * because the bench carries no renderer. A flow that needs the rendered window
 * needs a machine-readable manager surface first (see `README.md` § What is not
 * observable).
 */

/** The check's own diagnostic prefix; the shape its README fixes. */
const diagnosticPrefix = 'uniterra-startup-check: ';

/** A plugin this boot disabled for the first time. */
const newlyDisabledLine = /^temporarily disabled "(.+)": (.+)$/;

/** A plugin already disabled on an earlier boot. */
const stillDisabledLine = /^still disabled "(.+)": (.+)$/;

/** A plugin whose requirements are met again, so it was selected again. */
const reEnabledLine = /^re-enabled "(.+)": (.+)$/;

/**
 * Split the `name@version` a diagnostic quotes, keeping scoped package names
 * whole.
 * @param quoted - the quoted `name@version` text.
 * @returns the name and the version.
 */
function nameAndVersion(quoted) {
  const at = quoted.lastIndexOf('@');
  if (at <= 0) return { name: quoted, version: null };
  return { name: quoted.slice(0, at), version: quoted.slice(at + 1) };
}

/**
 * Read the announcement a boot made.
 * @param options - the boot and the machine.
 * @param options.stderr - the boot's stderr lines.
 * @param options.manager - the inventory read off the machine after the boot.
 * @returns {{
 *   owed: boolean,
 *   named: object[],
 *   stillDisabled: object[],
 *   reEnabled: object[],
 *   evidence: string[],
 *   surface: string,
 *   popup: { observable: boolean, why: string },
 * }} the announcement, and the honest statement about the rendered popup.
 */
export function readAnnouncement({ stderr, manager }) {
  const named = [];
  const stillDisabled = [];
  const reEnabled = [];
  const evidence = [];
  for (const line of stderr) {
    if (!line.startsWith(diagnosticPrefix)) continue;
    const rest = line.slice(diagnosticPrefix.length);
    for (const [kind, pattern] of [['newly', newlyDisabledLine], ['still', stillDisabledLine], ['re-added', reEnabledLine]]) {
      const match = pattern.exec(rest);
      if (match === null) continue;
      const { name, version } = nameAndVersion(match[1]);
      const entry = { name, version, reason: match[2] };
      if (kind === 'newly') named.push(entry);
      if (kind === 'still') stillDisabled.push(entry);
      if (kind === 're-added') reEnabled.push(entry);
      evidence.push(line);
      break;
    }
  }
  const why = 'the bench renders no window: it observes a boot through the launcher process and the state the boot leaves, so a popup that a UI application draws is not visible to it. What is observable is whether a popup is owed and exactly which plugins the application named — `named` above.';
  return {
    owed: named.length > 0,
    named,
    stillDisabled,
    reEnabled,
    evidence,
    surface: 'boot stderr: the startup check\'s start diagnostic (the set the manager\'s dialog must name)',
    ...(manager.kind === 'absent' && named.length === 0
      ? { notNamedBecause: manager.why }
      : {}),
    popup: { observable: false, why },
  };
}
