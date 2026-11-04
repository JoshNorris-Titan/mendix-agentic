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

/** The browser's copy of the project's settings. Outside vite (Node, Vitest) it is the 11.15.0 default
 *  unless a test sets `globalThis.__MIRROR_SETTINGS__`. */
export const MIRROR_SETTINGS: MirrorSettings =
  typeof __MIRROR_SETTINGS__ !== "undefined"
    ? __MIRROR_SETTINGS__
    : ((globalThis as { __MIRROR_SETTINGS__?: MirrorSettings }).__MIRROR_SETTINGS__ ??
      { name: "app", mendixVersion: "11.15.0", defaultRole: null, plannedRoles: [], widgetVersions: {} });
