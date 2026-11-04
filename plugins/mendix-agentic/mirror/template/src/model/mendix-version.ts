/**
 * Which Studio Pro version the app is on, for the few places the engine behaves differently between
 * versions (SPB-126: the suite's engine serves apps on 11.12 and on 11.15). Node code passes
 * `loadConfig().mendixVersion`; browser code reads `MIRROR_SETTINGS.mendixVersion`, which vite fills
 * from the workspace's `.claude/mendix-project.json` (vite.config.ts → define `__MIRROR_SETTINGS__`).
 *
 * Every version switch names the version a behaviour was measured on, so the switch can go once no
 * project is older than it.
 */

/** `"11.12.2"` → `[11, 12, 2]`; missing parts are 0; anything after the third number is ignored. */
export function parseVersion(v: string): [number, number, number] {
  const m = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(v.trim());
  if (!m) throw new Error(`not a Mendix version: ${JSON.stringify(v)}`);
  return [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)];
}

/** True when `version` is `min` or newer. */
export function versionAtLeast(version: string, min: string): boolean {
  const a = parseVersion(version), b = parseVersion(min);
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i]! > b[i]!;
  return true;
}

export interface MirrorSettings {
  name: string;
  mendixVersion: string;
  defaultRole: string | null;
  plannedRoles: readonly string[];
  /** Each pluggable widget's version in this app's checkout (`widgets/*.mpk` → package.xml), keyed by
   *  widget id, e.g. `com.mendix.widget.web.fileuploader.FileUploader` → `"2.5.0"`. */
  widgetVersions: Readonly<Record<string, string>>;
}

declare const __MIRROR_SETTINGS__: MirrorSettings | undefined;

const DEFAULTS: MirrorSettings = { name: "app", mendixVersion: "11.15.0", defaultRole: null, plannedRoles: [], widgetVersions: {} };

/** The settings in force at this moment: vite's define in the browser, else the global copy that
 *  vite.config.ts and src/config.ts → loadConfig() set in Node, else the 11.15.0 defaults. */
// In the browser vite's define is a constant: read it once, so every access returns the same objects.
const DEFINED: MirrorSettings | undefined = typeof __MIRROR_SETTINGS__ !== "undefined" ? __MIRROR_SETTINGS__ : undefined;

function current(): MirrorSettings {
  if (DEFINED) return DEFINED;
  return (globalThis as { __MIRROR_SETTINGS__?: MirrorSettings }).__MIRROR_SETTINGS__ ?? DEFAULTS;
}

/** The project's settings, read at each use, so Node code that loads the config after importing this
 *  module still sees them. A value computed at a module's top level is fixed when that module loads:
 *  in a plain Node script, call loadConfig() before importing what reads roles or the version. */
export const MIRROR_SETTINGS: MirrorSettings = {
  get name() { return current().name; },
  get mendixVersion() { return current().mendixVersion; },
  get defaultRole() { return current().defaultRole; },
  get plannedRoles() { return current().plannedRoles; },
  get widgetVersions() { return current().widgetVersions; },
};
