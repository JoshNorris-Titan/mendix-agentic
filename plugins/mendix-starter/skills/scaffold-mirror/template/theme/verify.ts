/**
 * `css:verify` — is the mirror's stylesheet Studio Pro's stylesheet? (plan §6 S1)
 *
 * The compile always runs; the mtimes only say which files to name. Exactly one of:
 *   PASS     compiling `deployment/sass/main.scss` reproduces `theme-cache/web/theme.compiled.css`
 *            byte for byte. When inputs are newer than that file (touched — saved unchanged, edited
 *            and reverted, re-synced) the output is still Studio Pro's: PASS, with those files
 *            listed in `touched` and a note that they were touched but the output is unchanged.
 *   FAIL     no input is newer, but the output differs: the pipeline is wrong. Reports the first
 *            differing byte (offset, line, column, both lines).
 *   CHANGED  inputs were edited (or deleted) after Studio Pro last compiled AND the output differs
 *            from Studio Pro's (or no longer compiles); lists the files. Expected while designing —
 *            not a pipeline failure.
 *
 * "Input" means a file the compile actually reads (theme/graph.ts: the import graph from the
 * entry, plus Studio Pro's source map). A newer SCSS file nothing imports — the instance marker
 * `theme/web/_instance-id.scss`, an orphan partial — is reported in `newerNonInputs`, never CHANGED.
 *   ERROR    the check could not run: Studio Pro's compiled file or Mendix's Sass is missing.
 *
 * Exit codes (`scripts/css-verify.mjs`): PASS 0, FAIL 1, CHANGED 2, ERROR 3. `npm run verify`
 * counts only 0 as a pass.
 *
 * Erasable-only TypeScript, node: builtins only.
 */
import { readFileSync, rmSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { MirrorConfig } from "../src/config.ts";
import {
  assertSassInstalled,
  cacheDirFor,
  pruneStaleCacheDirs,
  SASS_ENTRY,
  sassPathsFrom,
  STUDIO_PRO_COMPILED_CSS,
  type CompileResult,
} from "./sass.ts";
import { compileThemeCached } from "./sass-cache.ts";
import { themeInputGraph } from "./graph.ts";
import { listThemeScss } from "./sources.ts";

export type CssVerifyStatus = "PASS" | "FAIL" | "CHANGED" | "ERROR";

export const CSS_VERIFY_EXIT: Readonly<Record<CssVerifyStatus, number>> = { PASS: 0, FAIL: 1, CHANGED: 2, ERROR: 3 };

export interface FirstDifference {
  /** Byte offset of the first differing byte (or the shorter file's length). */
  offset: number;
  /** 1-based line and column (in bytes) of that offset in Studio Pro's file. */
  line: number;
  column: number;
  /** That line in Studio Pro's file / in the mirror's compile (`null` past end of file). */
  expected: string | null;
  actual: string | null;
  expectedSize: number;
  actualSize: number;
}

export interface CssVerifyResult {
  /** Shape version of this object, for consumers (S5's provenance banner). */
  schema: 1;
  status: CssVerifyStatus;
  exitCode: number;
  message: string;
  checkout: string;
  checkoutOverridden: boolean;
  /** Studio Pro's compiled stylesheet — the reference. `null` when it is missing. */
  compiledCss: { path: string; mtime: string; mtimeMs: number; size: number } | null;
  /**
   * CHANGED: the stylesheet's INPUTS (files the compile reads — theme/graph.ts) newer than the
   * compiled stylesheet, and inputs of Studio Pro's compile that were since deleted
   * (`deleted: true`; their mtime is that of the nearest surviving folder, which the deletion
   * bumped), newest first. Empty otherwise. This is the list the provenance banner shows.
   */
  changed: Array<{ path: string; mtime: string; mtimeMs: number; deleted?: true }>;
  /**
   * PASS only: inputs newer than the compiled stylesheet whose compile nonetheless reproduces it
   * byte for byte — touched, not changed. Same shape as `changed`; empty otherwise.
   */
  touched: Array<{ path: string; mtime: string; mtimeMs: number }>;
  /**
   * SCSS files in the theme folders that are newer than the compiled stylesheet but that the
   * compile does not read (e.g. `theme/web/_instance-id.scss`). Informational: never CHANGED.
   */
  newerNonInputs: Array<{ path: string; mtime: string; mtimeMs: number }>;
  /** How many stylesheet inputs were checked. */
  scssChecked: number;
  /** The input graph behind `changed` (null when the check stopped before building it). */
  inputGraph: { files: number; mapRead: boolean; unresolved: Array<{ from: string; url: string }> } | null;
  /** The mirror's compile (null only when the check stopped before it: ERROR). */
  compile: { durationMs: number; size: number; exitCode: number | null; stderr: string; args: string[] } | null;
  /** FAIL, and CHANGED when the edited theme compiled: where the output first differs from Studio Pro's. */
  firstDifference: FirstDifference | null;
}

function lineAt(buf: Buffer, offset: number): { text: string | null; line: number; column: number } {
  if (offset >= buf.length) {
    let line = 1;
    for (let i = 0; i < buf.length; i++) if (buf[i] === 0x0a) line++;
    return { text: null, line, column: 1 };
  }
  let start = offset;
  while (start > 0 && buf[start - 1] !== 0x0a) start--;
  let end = offset;
  while (end < buf.length && buf[end] !== 0x0a) end++;
  let line = 1;
  for (let i = 0; i < start; i++) if (buf[i] === 0x0a) line++;
  const text = buf.subarray(start, end).toString("utf8").replace(/\r$/, "");
  return { text: text.length > 240 ? `${text.slice(0, 240)}…` : text, line, column: offset - start + 1 };
}

/** The first difference between Studio Pro's bytes and the mirror's, or null when equal. */
export function firstDifference(expected: Buffer, actual: Buffer): FirstDifference | null {
  if (expected.equals(actual)) return null;
  const n = Math.min(expected.length, actual.length);
  let offset = 0;
  while (offset < n && expected[offset] === actual[offset]) offset++;
  const e = lineAt(expected, offset);
  const a = lineAt(actual, offset);
  return {
    offset,
    line: offset < expected.length ? e.line : a.line,
    column: offset < expected.length ? e.column : a.column,
    expected: e.text,
    actual: a.text,
    expectedSize: expected.length,
    actualSize: actual.length,
  };
}

const iso = (ms: number) => new Date(ms).toISOString();

/** mtime of the nearest existing ancestor folder of a (deleted) path. */
function folderMtime(abs: string): number {
  let dir = dirname(abs);
  for (;;) {
    try {
      return statSync(dir).mtimeMs;
    } catch {
      const up = dirname(dir);
      if (up === dir) return 0;
      dir = up;
    }
  }
}

export interface VerifyOptions {
  /** Keep the compile output in `ui/.cache/theme/` instead of deleting it (debugging). */
  keepOutput?: boolean;
}

export async function verifyCss(cfg: MirrorConfig, options: VerifyOptions = {}): Promise<CssVerifyResult> {
  const base = {
    schema: 1 as const,
    checkout: cfg.checkout,
    checkoutOverridden: cfg.checkoutOverridden,
    changed: [] as CssVerifyResult["changed"],
    touched: [] as CssVerifyResult["touched"],
    newerNonInputs: [] as CssVerifyResult["newerNonInputs"],
    scssChecked: 0,
    inputGraph: null as CssVerifyResult["inputGraph"],
    compile: null,
    firstDifference: null,
    compiledCss: null as CssVerifyResult["compiledCss"],
  };
  const result = (status: CssVerifyStatus, message: string, extra: Partial<CssVerifyResult> = {}): CssVerifyResult => ({
    ...base,
    ...extra,
    status,
    exitCode: CSS_VERIFY_EXIT[status],
    message,
  });

  const refPath = resolve(cfg.checkout, ...STUDIO_PRO_COMPILED_CSS);
  let refStat;
  try {
    refStat = statSync(refPath);
  } catch {
    return result("ERROR", `Studio Pro's compiled stylesheet is missing: ${refPath} (run the app once from Studio Pro)`);
  }
  base.compiledCss = { path: refPath, mtime: iso(refStat.mtimeMs), mtimeMs: refStat.mtimeMs, size: refStat.size };

  // Only files the compile reads count (theme/graph.ts): an SCSS file nothing imports cannot have
  // changed the output, however new it is.
  const graph = themeInputGraph(cfg.checkout);
  base.scssChecked = graph.files.length;
  base.inputGraph = { files: graph.files.length, mapRead: graph.mapRead, unresolved: graph.unresolved };
  if (graph.files.length === 0) {
    return result("ERROR", `no theme input found: ${resolve(cfg.checkout, ...SASS_ENTRY)} is missing`);
  }
  const inputs = new Set(graph.files.map((f) => f.toLowerCase()));
  const newer: CssVerifyResult["changed"] = [];
  for (const rel of graph.files) {
    const mtimeMs = statSync(resolve(cfg.checkout, rel)).mtimeMs;
    if (mtimeMs > refStat.mtimeMs) newer.push({ path: rel, mtime: iso(mtimeMs), mtimeMs });
  }
  // Inputs of Studio Pro's compile that no longer exist are changes too. A deleted file has no
  // mtime; its nearest surviving folder's mtime (which the deletion bumped) stands in for it.
  for (const rel of graph.deleted) {
    const mtimeMs = folderMtime(resolve(cfg.checkout, rel));
    newer.push({ path: rel, mtime: iso(mtimeMs), mtimeMs, deleted: true });
  }
  newer.sort((a, b) => b.mtimeMs - a.mtimeMs);
  base.newerNonInputs = listThemeScss(cfg.checkout)
    .filter((f) => f.mtimeMs > refStat.mtimeMs && !inputs.has(f.rel.toLowerCase()))
    .map((f) => ({ path: f.rel, mtime: iso(f.mtimeMs), mtimeMs: f.mtimeMs }));
  const edited = `${newer.length} stylesheet input${newer.length === 1 ? "" : "s"} edited since Studio Pro last compiled (${iso(refStat.mtimeMs)})`;
  const changedResult = (why: string, extra: Partial<CssVerifyResult>) => {
    base.changed = newer;
    return result("CHANGED", `${edited}; ${why} — the mirror shows the edits, Studio Pro's stylesheet does not have them yet`, extra);
  };

  // The compile runs whether or not inputs are newer: an mtime says a file was written, not that
  // the output moved (a save without an edit, an edit reverted, a sync that rewrites a file).
  const paths = sassPathsFrom(cfg);
  try {
    assertSassInstalled(paths);
  } catch (err) {
    return result("ERROR", (err as Error).message);
  }
  pruneStaleCacheDirs(cfg.uiRoot);
  const outDir = cacheDirFor(cfg.uiRoot, "verify", cfg.checkout);
  try {
    const compiled: CompileResult = await compileThemeCached(paths, outDir, { config: cfg });
    const compile = {
      durationMs: compiled.durationMs,
      size: compiled.css?.length ?? 0,
      exitCode: compiled.exitCode,
      stderr: compiled.stderr,
      args: compiled.args,
    };
    if (!compiled.ok || !compiled.css) {
      if (newer.length > 0) return changedResult(`the edited theme does not compile (Sass exit ${compiled.exitCode}): ${compiled.stderr || "no output"}`, { compile });
      return result("FAIL", `Sass failed on an unedited checkout (exit ${compiled.exitCode}): ${compiled.stderr || "no output"}`, {
        compile,
      });
    }
    const reference = readFileSync(refPath);
    const diff = firstDifference(reference, compiled.css);
    if (diff) {
      if (newer.length > 0) {
        return changedResult(`the output differs from Studio Pro's from byte ${diff.offset} (line ${diff.line})`, { compile, firstDifference: diff });
      }
      return result(
        "FAIL",
        `the mirror's compile differs from Studio Pro's at byte ${diff.offset} (line ${diff.line}, column ${diff.column}); ` +
          `sizes ${diff.expectedSize} (Studio Pro) vs ${diff.actualSize} (mirror)`,
        { compile, firstDifference: diff },
      );
    }
    const same = `compile reproduces Studio Pro's stylesheet byte for byte (${reference.length} bytes, ${compiled.durationMs} ms)`;
    if (newer.length > 0) {
      // Deleted inputs cannot leave the output byte-identical (their import no longer resolves), so
      // every entry here is a file that exists.
      base.touched = newer.map((f) => ({ path: f.path, mtime: f.mtime, mtimeMs: f.mtimeMs }));
      return result(
        "PASS",
        `${same}; note: ${newer.length} input${newer.length === 1 ? " was" : "s were"} touched since Studio Pro last compiled, but the output is unchanged`,
        { compile },
      );
    }
    return result("PASS", same, { compile });
  } finally {
    if (!options.keepOutput) rmSync(outDir, { recursive: true, force: true });
  }
}

/** Human-readable report, one fact per line. */
export function formatVerify(r: CssVerifyResult): string {
  const lines = [`css:verify ${r.status} — ${r.message}`, `  checkout      ${r.checkout}${r.checkoutOverridden ? " (override)" : ""}`];
  const local = (ms: number) => new Date(ms).toLocaleString("sv-SE"); // YYYY-MM-DD HH:MM:SS, local time
  if (r.compiledCss) {
    lines.push(`  compiled css  ${r.compiledCss.path} (${local(r.compiledCss.mtimeMs)} local, ${r.compiledCss.size} bytes)`);
  }
  lines.push(`  inputs        ${r.scssChecked} files the compile reads`);
  for (const u of r.inputGraph?.unresolved ?? []) lines.push(`  unresolved    ${u.from}: ${u.url}`);
  for (const f of r.changed) {
    lines.push(`  changed       ${f.path}  ${f.deleted ? `(deleted; folder ${local(f.mtimeMs)} local)` : `${local(f.mtimeMs)} local`}`);
  }
  for (const f of r.touched ?? []) lines.push(`  touched       ${f.path}  ${local(f.mtimeMs)} local (newer, but the output is unchanged)`);
  for (const f of r.newerNonInputs) lines.push(`  not an input  ${f.path}  ${local(f.mtimeMs)} local (newer, but nothing imports it)`);
  if (r.compile) lines.push(`  compile       ${r.compile.durationMs} ms, ${r.compile.size} bytes, exit ${r.compile.exitCode}`);
  if (r.compile?.stderr) lines.push(`  sass stderr   ${r.compile.stderr.split("\n").join("\n                ")}`);
  const d = r.firstDifference;
  if (d) {
    lines.push(`  first diff    byte ${d.offset}, line ${d.line}, column ${d.column}`);
    lines.push(`  studio pro    ${d.expected === null ? "<end of file>" : JSON.stringify(d.expected)}`);
    lines.push(`  mirror        ${d.actual === null ? "<end of file>" : JSON.stringify(d.actual)}`);
  }
  return lines.join("\n");
}
