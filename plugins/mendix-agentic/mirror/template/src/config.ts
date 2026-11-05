/**
 * Mirror configuration loader — Node side only (vite config, scripts).
 * Never import this from browser code: it reads the file system.
 *
 * Nothing about the app is written in this repo. Every app fact comes from the
 * WORKSPACE's `.claude/mendix-project.json` (the file scaffold-workspace writes):
 *
 *   name              → `instance` (the app's name; reported, never used as a guard)
 *   checkout          → the Mendix checkout, relative to the workspace root
 *   mpr               → the checkout's .mpr file name
 *   mcpPort           → the Studio Pro connection the read-only MCP pulls and the port use
 *   studioProVersion  → `mendixVersion`, and the default install `C:\Program Files\Mendix\<version>`
 *   mirror (optional) → { modules?, extraPages?, mendixInstall?, defaultRole?, plannedRoles?,
 *                         corpusFolders?, stylingFastLane?, remote? } (see `ProjectFile`)
 *
 * The mirror lives at `<workspace>/mirror/`, so the workspace root is this repo's parent folder.
 * `MIRROR_WORKSPACE=<absolute path>` points it at another workspace (a scratch try-out);
 * `MIRROR_CHECKOUT` overrides the checkout, `MIRROR_MENDIX_INSTALL` the install and
 * `MIRROR_MCP_PORT` the port, per run. Every test that writes anything must point the checkout
 * override at a temporary copy; `assertNotRealCheckout` is the guard for write paths.
 *
 * Path comparisons are made on CANONICAL paths (`canonicalPath`: `realpathSync.native` of the
 * nearest existing ancestor), so an 8.3 short name, a wrongly-cased path or a junction cannot
 * slip past a guard that compares strings.
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/** The workspace's `.claude/mendix-project.json`, as far as the mirror reads it. */
export interface ProjectFile {
  name: string;
  checkout: string;
  mpr?: string;
  mcpPort: number;
  studioProVersion: string;
  mirror?: {
    /** Modules whose pages the mirror holds. Default: every module not from the Marketplace. */
    modules?: string[];
    /** Single pages from other modules the mirror also holds (a Marketplace sign-in page, say). */
    extraPages?: string[];
    /** Mendix install root, when it is not `C:\Program Files\Mendix\<studioProVersion>`. */
    mendixInstall?: string;
    /** The role pages are shown as when neither the page nor the sample data names one. Default: the
     *  first role the model lists that is not Anonymous. */
    defaultRole?: string;
    /** Roles a design plans that the app does not have yet; the mirror offers them beside the model's. */
    plannedRoles?: string[];
    /** Extra folders of saved pages (relative to the mirror) the translator's round-trip test also reads. */
    corpusFolders?: string[];
    /** False: the styling fast lane is off, because this app's checkout is never written from the mirror. Default true. */
    stylingFastLane?: boolean;
    /** False: the mirror repo never gets a remote and is never pushed. Default true. */
    remote?: boolean;
    /** The milestone `scripts/verify.mjs` enforces through (SPB-164). Default M5. */
    verifyThrough?: string;
    /** True: the nightly check runs as a scheduled job on this machine (the suite's mirror/nightly.mjs). Default false. */
    nightly?: boolean;
    /** When the nightly check starts, "HH:MM" local time. Default "02:00". */
    nightlyTime?: string;
  };
}

/** The resolved settings, in the shape the older per-mirror `mirror.config.json` had (consumers read `file`). */
export interface MirrorConfigFile {
  checkout: string;
  instance: string;
  mcpPort: number;
  checkoutOverrideEnv: string;
  mendixInstall: string;
  mendixInstallOverrideEnv: string;
  mendixVersion: string;
}

export interface MirrorConfig {
  /** Absolute path of the mirror repo (`<workspace>/mirror`). */
  uiRoot: string;
  /** Absolute path of the workspace root (the folder holding `.claude/mendix-project.json`). */
  workspace: string;
  /** Absolute path of the project file that was read. */
  configFile: string;
  /** The project file as parsed. */
  project: ProjectFile;
  /** Resolved settings. */
  file: MirrorConfigFile;
  /** The checkout every reader should use: the override when set, else the configured one. */
  checkout: string;
  /** The configured checkout, ignoring any override. Never write here. */
  realCheckout: string;
  /** True when the override environment variable is set. */
  checkoutOverridden: boolean;
  /** Name of the override environment variable. */
  checkoutOverrideEnv: string;
  /** The app's name (`mendix-project.json` → name). */
  instance: string;
  /** Mendix install root, e.g. `C:\Program Files\Mendix\11.15.0` (the override when set). */
  mendixInstall: string;
  /** True when the install override environment variable is set. */
  mendixInstallOverridden: boolean;
  /** Name of the install override environment variable. */
  mendixInstallOverrideEnv: string;
  /** Version the app is on (`mendix-project.json` → studioProVersion). */
  mendixVersion: string;
  /** `<install>\modeler\tools\node\node_modules`. */
  mendixNodeModules: string;
  /** `<install>\modeler\tools\node\node_modules\mendix` — the real client package (the Vite `mendix` alias). */
  mendixPackage: string;
  /** `<mendixPackage>\widgets\web` — the core widget oracles. */
  mendixWidgets: string;
  /** Mendix's own Sass: `<install>\modeler\tools\sass\win-x64\dart.exe` + `sass.snapshot`. */
  sassExe: string;
  sassSnapshot: string;
  /** `<checkout>\deployment`, `<checkout>\deployment\web`, `<checkout>\deployment\web\widgets`. */
  deployment: string;
  deploymentWeb: string;
  deploymentWidgets: string;
  /** The MCP port of the app's Studio Pro (`mendix-project.json` → mcpPort; MIRROR_MCP_PORT overrides). */
  mcpPort: number;
  /** Configured page modules (empty = every non-Marketplace module, resolved from the model). */
  modules: readonly string[];
  /** Configured extra pages. */
  extraPages: readonly string[];
  /** `mirror.defaultRole`, or null (then the first non-Anonymous role of the model). */
  defaultRole: string | null;
  /** `mirror.plannedRoles` (default empty). */
  plannedRoles: readonly string[];
  /** `mirror.corpusFolders`, absolute (default empty). */
  corpusFolders: readonly string[];
  /** `mirror.stylingFastLane` (default true). */
  stylingFastLane: boolean;
  /** `mirror.remote` (default true). */
  remote: boolean;
}

/** The settings browser code may read, passed in by vite as `__MIRROR_SETTINGS__` (vite.config.ts). */
export interface BrowserSettings {
  name: string;
  mendixVersion: string;
  defaultRole: string | null;
  plannedRoles: readonly string[];
  widgetVersions: Readonly<Record<string, string>>;
}

/** `widgetVersions` is read by the caller (vite.config.ts, from the checkout's widget packages). */
export function browserSettings(cfg: MirrorConfig, widgetVersions: Readonly<Record<string, string>> = {}): BrowserSettings {
  return { name: cfg.instance, mendixVersion: cfg.mendixVersion, defaultRole: cfg.defaultRole, plannedRoles: cfg.plannedRoles, widgetVersions };
}

export interface LoadConfigOptions {
  /** Environment to read the overrides from. Default: `process.env`. */
  env?: Record<string, string | undefined>;
  /** Mirror repo root. Default: the parent of this file's directory. */
  uiRoot?: string;
  /** Workspace root. Default: MIRROR_WORKSPACE, else the mirror's parent folder. */
  workspace?: string;
}

const HERE = dirname(fileURLToPath(import.meta.url));

/** The mirror repo root, derived from this file's location (`<mirror>/src/config.ts`). */
export const UI_ROOT: string = resolve(HERE, "..");

const CHECKOUT_ENV = "MIRROR_CHECKOUT";
const INSTALL_ENV = "MIRROR_MENDIX_INSTALL";

export function loadConfig(options: LoadConfigOptions = {}): MirrorConfig {
  const env = options.env ?? process.env;
  const uiRoot = resolve(options.uiRoot ?? UI_ROOT);
  const workspace = resolve(options.workspace ?? (env.MIRROR_WORKSPACE || resolve(uiRoot, "..")));
  const configFile = resolve(workspace, ".claude", "mendix-project.json");
  if (!existsSync(configFile)) {
    throw new Error(
      `mirror: no project file at ${configFile}. The mirror lives in <workspace>/mirror and reads the ` +
        `workspace's .claude/mendix-project.json; set MIRROR_WORKSPACE to use another workspace.`,
    );
  }
  const project = JSON.parse(readFileSync(configFile, "utf8")) as ProjectFile;
  for (const key of ["name", "checkout", "studioProVersion"] as const) {
    if (typeof project[key] !== "string" || project[key].length === 0) {
      throw new Error(`${configFile}: "${key}" must be a non-empty string`);
    }
  }
  const portRaw = env.MIRROR_MCP_PORT || project.mcpPort;
  const mcpPort = Number(portRaw);
  if (!Number.isInteger(mcpPort) || mcpPort <= 0) throw new Error(`${configFile}: "mcpPort" must be a port number (got ${JSON.stringify(portRaw)})`);

  const realCheckout = resolve(workspace, project.checkout);
  let checkout = realCheckout;
  const override = env[CHECKOUT_ENV];
  if (override !== undefined && override !== "") {
    if (!isAbsolute(override)) throw new Error(`${CHECKOUT_ENV} must be an absolute path, got "${override}"`);
    checkout = resolve(override);
    if (!existsSync(checkout)) throw new Error(`${CHECKOUT_ENV} points at a folder that does not exist: ${checkout}`);
  }
  const installOverride = env[INSTALL_ENV];
  let mendixInstall = resolve(project.mirror?.mendixInstall ?? join("C:\\Program Files\\Mendix", project.studioProVersion));
  if (installOverride !== undefined && installOverride !== "") {
    if (!isAbsolute(installOverride)) throw new Error(`${INSTALL_ENV} must be an absolute path, got "${installOverride}"`);
    mendixInstall = resolve(installOverride);
    if (!existsSync(mendixInstall)) throw new Error(`${INSTALL_ENV} points at a folder that does not exist: ${mendixInstall}`);
  }
  const mendixNodeModules = resolve(mendixInstall, "modeler", "tools", "node", "node_modules");
  const mendixPackage = resolve(mendixNodeModules, "mendix");
  const deployment = resolve(checkout, "deployment");
  const file: MirrorConfigFile = {
    checkout: realCheckout,
    instance: project.name,
    mcpPort,
    checkoutOverrideEnv: CHECKOUT_ENV,
    mendixInstall,
    mendixInstallOverrideEnv: INSTALL_ENV,
    mendixVersion: project.studioProVersion,
  };
  const cfg: MirrorConfig = {
    uiRoot,
    workspace,
    configFile,
    project,
    file,
    checkout,
    realCheckout,
    checkoutOverridden: checkout !== realCheckout,
    checkoutOverrideEnv: CHECKOUT_ENV,
    instance: project.name,
    mendixInstall,
    mendixInstallOverridden: installOverride !== undefined && installOverride !== "",
    mendixInstallOverrideEnv: INSTALL_ENV,
    mendixVersion: project.studioProVersion,
    mendixNodeModules,
    mendixPackage,
    mendixWidgets: resolve(mendixPackage, "widgets", "web"),
    sassExe: resolve(mendixInstall, "modeler", "tools", "sass", "win-x64", "dart.exe"),
    sassSnapshot: resolve(mendixInstall, "modeler", "tools", "sass", "win-x64", "sass.snapshot"),
    deployment,
    deploymentWeb: resolve(deployment, "web"),
    deploymentWidgets: resolve(deployment, "web", "widgets"),
    mcpPort,
    modules: project.mirror?.modules ?? [],
    extraPages: project.mirror?.extraPages ?? [],
    defaultRole: project.mirror?.defaultRole ?? null,
    plannedRoles: project.mirror?.plannedRoles ?? [],
    corpusFolders: (project.mirror?.corpusFolders ?? []).map((f) => resolve(uiRoot, f)),
    stylingFastLane: project.mirror?.stylingFastLane !== false,
    remote: project.mirror?.remote !== false,
  };
  // Node code reads the same settings browser code gets from vite (src/model/mendix-version.ts →
  // MIRROR_SETTINGS): the last app loaded wins. The widget versions vite.config.ts read for this same
  // app are kept (only vite reads the widget packages).
  const g = globalThis as { __MIRROR_SETTINGS__?: BrowserSettings };
  const prev = g.__MIRROR_SETTINGS__;
  g.__MIRROR_SETTINGS__ = browserSettings(cfg, prev?.name === cfg.instance ? prev.widgetVersions : {});
  return cfg;
}

/** Forward-slash form of a Windows path, for Vite aliases and `/@fs/` URLs. */
export function toPosix(p: string): string {
  return p.split(sep).join("/");
}

/**
 * The canonical form of a path: `realpathSync.native` of its nearest existing ancestor (which
 * expands 8.3 short names, resolves junctions and symlinks and restores the on-disk case), with the
 * part that does not exist yet appended as given. A path that does not exist at all is only
 * `resolve`d.
 */
export function canonicalPath(p: string): string {
  const abs = resolve(p);
  const rest: string[] = [];
  let cur = abs;
  for (;;) {
    try {
      const real = realpathSync.native(cur);
      return rest.length ? join(real, ...rest.reverse()) : real;
    } catch {
      const up = dirname(cur);
      if (up === cur) return abs;
      rest.push(basename(cur));
      cur = up;
    }
  }
}

const cmpForm = (p: string) => (process.platform === "win32" ? canonicalPath(p).toLowerCase() : canonicalPath(p));

/** True when `child` is `parent` or inside it — compared on canonical paths, case-insensitively on Windows. */
export function isInside(parent: string, child: string): boolean {
  const rel = relative(cmpForm(parent), cmpForm(child));
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
}

/**
 * The nearest folder, from `target` itself (when it is a folder) up to the drive root, that holds a
 * `*.mpr` — i.e. the Mendix checkout `target` lies in — or null. Any checkout counts, not only the
 * configured one: `main2`, `main3`, another app.
 */
export function mendixCheckoutOf(target: string): string | null {
  let dir = canonicalPath(target);
  try {
    if (!statSync(dir).isDirectory()) dir = dirname(dir);
  } catch {
    dir = dirname(dir);
  }
  for (;;) {
    try {
      if (readdirSync(dir, { withFileTypes: true }).some((e) => e.isFile() && /\.mpr$/i.test(e.name))) return dir;
    } catch {
      // a folder that does not exist (yet) or cannot be listed holds no .mpr we could write into
    }
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/**
 * Throws when `target` lies inside the real, configured checkout — or inside ANY Mendix checkout
 * (a folder with a `*.mpr` in it or in an ancestor). Call it before every write or delete a script
 * or test makes under a checkout path; with the override pointed at a temp copy (which carries no
 * `.mpr`) it passes. Compared on canonical paths (`canonicalPath`).
 */
export function assertNotRealCheckout(target: string, config: MirrorConfig = loadConfig()): void {
  if (isInside(config.realCheckout, target)) {
    throw new Error(
      `refusing to write inside the real checkout (${config.realCheckout}): ${target}. ` +
        `Point ${config.checkoutOverrideEnv} at a temporary copy.`,
    );
  }
  const checkout = mendixCheckoutOf(target);
  if (checkout !== null) {
    throw new Error(
      `refusing to write inside a Mendix checkout (${checkout} holds a .mpr): ${target}. ` +
        `Point ${config.checkoutOverrideEnv} at a temporary copy.`,
    );
  }
}

/**
 * The Mendix version the project was last built with: `deployment/model/metadata.json` →
 * `RuntimeVersion`, written by Studio Pro on every build (F5 / deploy). It is the version whose
 * compiled output (`deployment/web/**`) the mirror reads.
 */
export function readProjectMendixVersion(checkout: string): { version: string; source: string } {
  const source = resolve(checkout, "deployment", "model", "metadata.json");
  if (!existsSync(source)) {
    throw new Error(`cannot read the project's Mendix version: ${source} is missing (has the project been built?)`);
  }
  const meta = JSON.parse(readFileSync(source, "utf8")) as { RuntimeVersion?: unknown };
  if (typeof meta.RuntimeVersion !== "string" || !/^\d+\.\d+\.\d+/.test(meta.RuntimeVersion)) {
    throw new Error(`${source} has no usable RuntimeVersion (got ${JSON.stringify(meta.RuntimeVersion)})`);
  }
  return { version: meta.RuntimeVersion, source };
}

/**
 * The version of a Mendix install: `<install>/modeler/studiopro.deps.json` lists the
 * `Mendix.Modeler.Core/<version>` library, which is the build of Studio Pro itself.
 */
export function readInstallMendixVersion(install: string): { version: string; source: string } {
  const source = resolve(install, "modeler", "studiopro.deps.json");
  if (!existsSync(source)) {
    throw new Error(`cannot read the Mendix install's version: ${source} is missing`);
  }
  const deps = JSON.parse(readFileSync(source, "utf8")) as { libraries?: Record<string, unknown> };
  const key = Object.keys(deps.libraries ?? {}).find((k) => k.startsWith("Mendix.Modeler.Core/"));
  const version = key?.slice("Mendix.Modeler.Core/".length).trim();
  if (!version || !/^\d+\.\d+\.\d+/.test(version)) {
    throw new Error(`${source} does not list Mendix.Modeler.Core/<version>`);
  }
  return { version, source };
}

/**
 * The compiled pages were built by this install: `deployment/web/rollup.config.mjs` imports
 * Mendix's rollup plugins by absolute path, `…/Mendix/<version>/modeler/…`.
 */
export function readBuildInstallVersion(checkout: string): { version: string; source: string } {
  const source = resolve(checkout, "deployment", "web", "rollup.config.mjs");
  if (!existsSync(source)) {
    // Studio Pro 11.15 builds without rollup.config.mjs (tested on the POC, 2026-10-22). Its bundle
    // chunks are named after the install path they came from:
    // `dist/chunks/vendors-Program_Files_Mendix_11_15_0_modeler_tools_node_node_modules_mendix_…js`.
    const chunks = resolve(checkout, "deployment", "web", "dist", "chunks");
    const names = existsSync(chunks) ? readdirSync(chunks) : [];
    const versions = new Set(
      names.map((n) => /Mendix_(\d+)_(\d+)_(\d+)_modeler/.exec(n)).filter((m) => m !== null).map((m) => `${m[1]}.${m[2]}.${m[3]}`),
    );
    if (versions.size === 1) return { version: [...versions][0]!, source: chunks };
    // Studio Pro 11.12 names neither (SPB Starter on 11.12.6, 2026-10-28): the build's
    // deployment/variables.gradle states the install it ran from, `mendixInstallDir = ".../Mendix/<version>"`.
    // That file outlives the web bundle, so it counts only beside a built one (dist/ with chunks in it).
    const gradle = resolve(checkout, "deployment", "variables.gradle");
    if (versions.size === 0 && names.length > 0 && existsSync(gradle)) {
      const g = /mendixInstallDir\s*=\s*"[^"]*[\\/]Mendix[\\/](\d+\.\d+\.\d+)"/.exec(readFileSync(gradle, "utf8"));
      if (g?.[1]) return { version: g[1], source: gradle };
    }
    throw new Error(
      versions.size > 1
        ? `cannot read the build's Mendix version: ${chunks} names more than one install (${[...versions].join(", ")})`
        : `cannot read the build's Mendix version: neither ${source}, nor a Mendix_<version>_modeler chunk in ${chunks}, ` +
          `nor (beside built chunks) a mendixInstallDir in ${gradle}`,
    );
  }
  const m = /Mendix\/(\d+\.\d+\.\d+)\/modeler\//.exec(readFileSync(source, "utf8"));
  if (!m?.[1]) throw new Error(`${source} does not name a Mendix/<version>/modeler path`);
  return { version: m[1], source };
}

export interface MendixVersionCheck {
  /** True when every source could be read and all of them equal `pinned`. */
  ok: boolean;
  /** `.claude/mendix-project.json` → studioProVersion. */
  pinned: string;
  /** Each source: its version, or the reason it could not be read. */
  project: { version: string | null; source: string; error?: string };
  install: { version: string | null; source: string; error?: string };
  build: { version: string | null; source: string; error?: string };
  /** One line: "Mendix 11.12.2 (…)" when ok, else what disagrees. */
  message: string;
}

/**
 * The same check the golden harness makes (test/golden/harness.ts → checkOracleVersion), without
 * throwing: the project's Mendix version (the last build's metadata), the install the mirror loads
 * the client and Sass from, and the install that built `deployment/web` must all equal the pinned
 * version. The dev server shows the result in the banner; `shot` and `diff` refuse to run on a
 * mismatch (src/app/shot-core.ts → openMirror).
 */
export function checkMendixVersions(cfg: MirrorConfig): MendixVersionCheck {
  const read = (fn: () => { version: string; source: string }, source: string): MendixVersionCheck["project"] => {
    try {
      return fn();
    } catch (err) {
      return { version: null, source, error: err instanceof Error ? err.message : String(err) };
    }
  };
  const project = read(() => readProjectMendixVersion(cfg.checkout), resolve(cfg.checkout, "deployment", "model", "metadata.json"));
  const install = read(() => readInstallMendixVersion(cfg.mendixInstall), resolve(cfg.mendixInstall, "modeler", "studiopro.deps.json"));
  // the error names each file it tried; rollup.config.mjs, the chunks and variables.gradle all live under deployment/
  const build = read(() => readBuildInstallVersion(cfg.checkout), resolve(cfg.checkout, "deployment"));
  const sources = [
    ["project (last build's metadata)", project],
    ["install (client + Sass)", install],
    ["build (the install that compiled deployment/web)", build],
  ] as const;
  const bad = sources.filter(([, s]) => s.version !== cfg.mendixVersion);
  const ok = bad.length === 0;
  const message = ok
    ? `Mendix ${cfg.mendixVersion} (project, install and build agree with .claude/mendix-project.json)`
    : `MENDIX VERSION MISMATCH — pinned ${cfg.mendixVersion} (.claude/mendix-project.json → studioProVersion); ` +
      bad.map(([label, s]) => `${label} ${s.version ?? `unreadable: ${s.error ?? "?"}`}`).join("; ");
  return { ok, pinned: cfg.mendixVersion, project, install, build, message };
}
