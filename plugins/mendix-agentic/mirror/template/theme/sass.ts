/**
 * Compiles the checkout's own stylesheet exactly as Studio Pro does (plan §6 S1).
 *
 * Studio Pro's command line, read from `Mendix.Modeler.WebUI.Atlas.dll` (11.12.2, UTF-16 string
 * table), is
 *
 *     dart.exe sass.snapshot --no-unicode --error-css --embed-sources --quiet -s <style> "<in>" "<out>"
 *
 * with `<style>` = `expanded` for a local run (`compressed` when `isProduction`), `<in>` =
 * `deployment/sass/main.scss` (Studio Pro regenerates it; its `@use` lines are relative, which is
 * why the entry is compiled in place) and `<out>` = `theme-cache/web/theme.compiled.css`. No load
 * paths. A source map is written beside the output (Sass's default when writing a file), and the
 * CSS ends in `/*# sourceMappingURL=theme.compiled.css.map *\/` — so the output file must be
 * named `theme.compiled.css` for the bytes to match. Only the `.map`'s `sources` differ (they are
 * relative to the output folder); the CSS is byte-identical (proved by test/S1 and `css:verify`).
 *
 * `sass.bat` is not used: Node will not spawn a `.bat` without a shell.
 *
 * Erasable-only TypeScript, node: builtins only — imported by plain Node from theme/vite-plugin.ts.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { setPriority } from "node:os";
import { resolve } from "node:path";
import { assertNotRealCheckout, isInside, type MirrorConfig } from "../src/config.ts";

/** Flags Studio Pro passes before `-s <style>`. Order as in Studio Pro. */
export const STUDIO_PRO_SASS_FLAGS: readonly string[] = ["--no-unicode", "--error-css", "--embed-sources", "--quiet"];

export type SassStyle = "expanded" | "compressed";

/** The output file name Studio Pro uses; it is baked into the CSS's sourceMappingURL comment. */
export const COMPILED_CSS_NAME = "theme.compiled.css";

/** Entry, relative to the checkout. */
export const SASS_ENTRY = ["deployment", "sass", "main.scss"] as const;

/** Studio Pro's own compiled output, relative to the checkout — the byte-for-byte reference. */
export const STUDIO_PRO_COMPILED_CSS = ["theme-cache", "web", "theme.compiled.css"] as const;

/** Upper bound for one compile (Studio Pro has a `max-sass-compile-time` setting of its own). */
export const SASS_TIMEOUT_MS = 60_000;

export interface SassPaths {
  sassExe: string;
  sassSnapshot: string;
  checkout: string;
}

/** Full argument list for `dart.exe`, snapshot first. */
export function sassArgs(paths: SassPaths, outFile: string, style: SassStyle = "expanded"): string[] {
  return [paths.sassSnapshot, ...STUDIO_PRO_SASS_FLAGS, "-s", style, resolve(paths.checkout, ...SASS_ENTRY), outFile];
}

export interface CompileResult {
  /** True when Sass exited 0. On a Sass error, `--error-css` still writes an error stylesheet. */
  ok: boolean;
  /** The compiled CSS as written (the error stylesheet when !ok and Sass wrote one). */
  css: Buffer | null;
  outFile: string;
  /**
   * The source map Sass writes beside `outFile`. A compile served from ./sass-cache.ts does NOT
   * write one (its `sources` are relative to the folder the original compile used), so with
   * `fromCache` this path names a file that is not there. Nothing in the mirror reads it.
   */
  mapFile: string;
  durationMs: number;
  exitCode: number | null;
  /** Sass's stderr (errors only: `--quiet` silences warnings). */
  stderr: string;
  args: string[];
  /** True when ./sass-cache.ts answered from `ui/.cache/theme/sass/` instead of running Sass. */
  fromCache?: boolean;
}

/**
 * Compiles `<checkout>/deployment/sass/main.scss` into `<outDir>/theme.compiled.css` (+ `.map`).
 * `outDir` must be outside the real checkout (the compile never writes there).
 */
export function compileTheme(
  paths: SassPaths,
  outDir: string,
  options: {
    style?: SassStyle;
    config?: MirrorConfig;
    /** OS scheduling priority for the Sass process (`os.constants.priority.*`). Default: inherited. */
    priority?: number;
  } = {},
): Promise<CompileResult> {
  if (options.config) assertNotRealCheckout(outDir, options.config);
  if (isInside(paths.checkout, outDir)) {
    throw new Error(`compile output must not be inside the checkout: ${outDir}`);
  }
  mkdirSync(outDir, { recursive: true });
  const outFile = resolve(outDir, COMPILED_CSS_NAME);
  const mapFile = `${outFile}.map`;
  rmSync(outFile, { force: true });
  rmSync(mapFile, { force: true });
  const args = sassArgs(paths, outFile, options.style ?? "expanded");
  const started = performance.now();
  return new Promise((done) => {
    const child = execFile(
      paths.sassExe,
      args,
      { cwd: paths.checkout, windowsHide: true, timeout: SASS_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024 },
      (error, _stdout, stderr) => {
        const durationMs = Math.round(performance.now() - started);
        let css: Buffer | null = null;
        try {
          css = readFileSync(outFile);
        } catch {
          css = null;
        }
        const exitCode = error ? (typeof error.code === "number" ? error.code : null) : 0;
        const stderrText = String(stderr ?? "") || (error && typeof error.code !== "number" ? String(error.message) : "");
        done({ ok: !error && css !== null, css, outFile, mapFile, durationMs, exitCode, stderr: stderrText.trim(), args });
      },
    );
    if (options.priority !== undefined && child.pid !== undefined) {
      try {
        setPriority(child.pid, options.priority);
      } catch {
        // best effort: the compile still runs, at the inherited priority
      }
    }
  });
}

/** Sass's version string, e.g. `1.49.11`. */
export function sassVersion(paths: Pick<SassPaths, "sassExe" | "sassSnapshot">): Promise<string> {
  return new Promise((done, fail) => {
    execFile(paths.sassExe, [paths.sassSnapshot, "--version"], { windowsHide: true, timeout: 30_000 }, (error, stdout) => {
      if (error) fail(error);
      else done(String(stdout).trim());
    });
  });
}

let cacheDirSeq = 0;

/**
 * A private output folder under `ui/.cache/theme/`: one per CALL — purpose, checkout, a per-process
 * sequence number and the process id (`<purpose>-<key>-<seq>-<pid>`) — so a dev server, a
 * `css:verify` run, a test on another checkout, and two compiles of the same checkout running at
 * once in one process (the banner's css:verify beside a test's, two blasts) never write, or delete,
 * each other's files. The pid stays last: `pruneStaleCacheDirs` reads it from there.
 */
export function cacheDirFor(uiRoot: string, purpose: string, checkout: string): string {
  const key = createHash("sha1").update(resolve(checkout).toLowerCase()).digest("hex").slice(0, 10);
  cacheDirSeq += 1;
  return resolve(uiRoot, ".cache", "theme", `${purpose}-${key}-${cacheDirSeq}-${process.pid}`);
}

/**
 * Removes `ui/.cache/theme/*-<pid>` folders whose process is gone (a dev server stopped with
 * Ctrl+C never runs its cleanup). Folders of live processes are left alone.
 */
export function pruneStaleCacheDirs(uiRoot: string): void {
  const dir = resolve(uiRoot, ".cache", "theme");
  let names: string[];
  try {
    names = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of names) {
    const pid = Number(/-(\d+)$/.exec(name)?.[1]);
    if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) continue;
    let alive = true;
    try {
      process.kill(pid, 0);
    } catch (err) {
      alive = (err as NodeJS.ErrnoException).code === "EPERM";
    }
    if (!alive) rmSync(resolve(dir, name), { recursive: true, force: true });
  }
}

/** Paths for `compileTheme` from the mirror config. */
export function sassPathsFrom(cfg: MirrorConfig): SassPaths {
  return { sassExe: cfg.sassExe, sassSnapshot: cfg.sassSnapshot, checkout: cfg.checkout };
}

/** Throws a readable error when the Mendix Sass is not where the config says. */
export function assertSassInstalled(paths: Pick<SassPaths, "sassExe" | "sassSnapshot">): void {
  for (const p of [paths.sassExe, paths.sassSnapshot]) {
    try {
      statSync(p);
    } catch {
      throw new Error(`Mendix's Sass is missing: ${p} (.claude/mendix-project.json → mirror.mendixInstall)`);
    }
  }
}
