// @vitest-environment node
/**
 * S1 — the compile and `css:verify`, on temporary copies of the checkout (never the real one).
 *
 * Acceptance 1: a fresh copy → PASS (the compile equals Studio Pro's file byte for byte).
 * Acceptance 2: one rule appended to the copy's compiled file → FAIL, at that byte.
 * CHANGED is decided by the OUTPUT, not by mtimes: an input touched but compiling to the same bytes
 * is PASS with a note ("touched"); CHANGED needs an edit that changes the compile.
 * (Acceptance 3 — edit → hot swap + CHANGED — is in hot-swap.browser.test.ts, against the dev server.)
 *
 * The suite's copy (SPB-164): every file it touches is picked from this app's theme by property
 * (./theme-picks.ts) — a partial imported from one place, an input that emits CSS, one that does not,
 * the files nothing imports — never named. A test whose pick this app's theme does not have is NOT RUN.
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { afterAll, describe, expect, it, type TestContext } from "vitest";
import { rewriteInterImport, remoteUrls } from "../../../theme/inter.ts";
import { cacheDirFor, sassArgs, sassVersion, STUDIO_PRO_SASS_FLAGS } from "../../../theme/sass.ts";
import { resolveScssUrl, scssImports, stripScssComments, studioProMapSources, themeInputGraph } from "../../../theme/graph.ts";
import { isThemeScss, listThemeScss, toCheckoutRel } from "../../../theme/sources.ts";
import { CSS_VERIFY_EXIT, firstDifference, verifyCss, type CssVerifyResult } from "../../../theme/verify.ts";
import { notHere } from "../support/not-here.ts";
import { configFor, copyCheckout, deleteInCopy, mtimeMs, readInCopy, realConfig, removeCopy, writeInCopy } from "./checkout-copy.ts";
import { editedReason, editedSinceCompile, ENTRY, themePicks } from "./theme-picks.ts";

const real = realConfig();
const COMPILED = "theme-cache/web/theme.compiled.css";
const copies: string[] = [];
const newCopy = (label: string) => {
  const c = copyCheckout(label);
  copies.push(c);
  return c;
};

afterAll(() => {
  for (const c of copies) removeCopy(c);
});

/** Runs the real CLI (`node --import tsx scripts/css-verify.mjs`) against `checkout`. */
function cli(checkout: string, ...args: string[]): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, ["--import", "tsx", resolve(real.uiRoot, "scripts", "css-verify.mjs"), ...args], {
    cwd: real.uiRoot,
    env: { ...process.env, MIRROR_CHECKOUT: checkout },
    encoding: "utf8",
    timeout: 60_000,
  });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

/**
 * Precondition for every case that expects an exact verdict or an exact list: no stylesheet input of
 * the real checkout edited since Studio Pro last compiled (a copy of it would be CHANGED already).
 * When there is one, the case is NOT RUN, naming the files and what clears it: the state of the
 * checkout, not a fault of the pipeline.
 */
function unedited(ctx: TestContext): void {
  const newer = editedSinceCompile(real.realCheckout);
  if (newer.length > 0) notHere(ctx, editedReason(newer));
}

/** What this app's theme offers the tests below (read from the real checkout; nothing written). */
const PICKS = themePicks(real.realCheckout);
/** A partial reached through exactly one import, which emits CSS (Studio Pro's map names it). */
const DEEP = PICKS.deep;
/** An input that emits CSS of its own: a real edit to it changes the compile. */
const EDITED = PICKS.emitting;
/** An input that emits no CSS of its own, so it is NOT in Studio Pro's source map. */
const UNMAPPED_INPUT = PICKS.unmapped;
/** Any input (theme/web first): touched without a change. */
const TOUCHED = PICKS.touchable;
/** Watched SCSS files that nothing imports. */
const ORPHANS = PICKS.orphans;

describe("Studio Pro's Sass invocation", () => {
  it("uses the flags from Mendix.Modeler.WebUI.Atlas.dll, snapshot first, entry in place", () => {
    expect(STUDIO_PRO_SASS_FLAGS).toEqual(["--no-unicode", "--error-css", "--embed-sources", "--quiet"]);
    const args = sassArgs({ sassExe: real.sassExe, sassSnapshot: real.sassSnapshot, checkout: real.checkout }, "X:/out/theme.compiled.css");
    expect(args).toEqual([
      real.sassSnapshot,
      "--no-unicode",
      "--error-css",
      "--embed-sources",
      "--quiet",
      "-s",
      "expanded",
      resolve(real.checkout, "deployment", "sass", "main.scss"),
      "X:/out/theme.compiled.css",
    ]);
  });

  it("is Mendix's own Sass 1.49.11", async () => {
    expect(await sassVersion(real)).toBe("1.49.11");
  });
});

describe("css:verify on a temporary copy", () => {
  it("acceptance 1: a fresh copy → PASS, byte for byte (function and CLI)", async (ctx) => {
    unedited(ctx);
    const copy = newCopy("pass");
    // mtimes survived the copy (to the millisecond), or PASS/CHANGED would be meaningless
    expect(Math.abs(mtimeMs(resolve(copy, COMPILED)) - mtimeMs(resolve(real.realCheckout, COMPILED)))).toBeLessThan(1);
    const cfg = configFor(copy);
    expect(cfg.checkout).toBe(copy);
    expect(cfg.checkoutOverridden).toBe(true);

    const r = await verifyCss(cfg);
    expect(r.status, r.message).toBe("PASS");
    expect(r.exitCode).toBe(0);
    expect(r.changed).toEqual([]);
    expect(r.compile!.size).toBe(statSync(resolve(copy, COMPILED)).size);
    // An Atlas theme compiles in ~1–2 s alone; under the whole unit suite in parallel it has taken 10–15 s.
    expect(r.compile!.durationMs).toBeLessThan(30_000);
    expect(r.scssChecked).toBeGreaterThan(100);

    const out = cli(copy, "--json");
    expect(out.code, out.stderr).toBe(0);
    const json = JSON.parse(out.stdout) as CssVerifyResult;
    expect(json.status).toBe("PASS");
    expect(json.schema).toBe(1);
    expect(json.checkout).toBe(copy);
    expect(json.compiledCss!.path).toBe(resolve(copy, COMPILED));
    expect(json.compiledCss!.mtime).toBe(new Date(mtimeMs(resolve(copy, COMPILED))).toISOString());
    expect(json.changed).toEqual([]);
  }, 120_000);

  it("acceptance 2: one rule appended to the copy's compiled file → FAIL at that byte (function and CLI)", async (ctx) => {
    unedited(ctx); // the compile must equal Studio Pro's file up to the appended rule
    const copy = newCopy("fail");
    const original = readFileSync(resolve(copy, COMPILED));
    const rule = ".mirror-s1-appended { color: red; }\n";
    writeInCopy(copy, COMPILED, Buffer.concat([original, Buffer.from(rule)]));

    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("FAIL");
    expect(r.exitCode).toBe(1);
    expect(r.changed).toEqual([]);
    const d = r.firstDifference!;
    expect(d.offset).toBe(original.length);
    expect(d.expected).toBe(".mirror-s1-appended { color: red; }");
    expect(d.actual).toBeNull(); // the mirror's compile ends there
    expect(d.expectedSize).toBe(original.length + rule.length);
    expect(d.actualSize).toBe(original.length);

    const out = cli(copy);
    expect(out.code).toBe(1);
    expect(out.stdout).toContain("css:verify FAIL");
    expect(out.stdout).toContain(`first diff    byte ${original.length}`);
    expect(out.stdout).toContain(".mirror-s1-appended { color: red; }");
  }, 120_000);

  it("FAIL names the line and column of a changed byte mid-file", async (ctx) => {
    unedited(ctx);
    const copy = newCopy("fail-mid");
    const css = readInCopy(copy, COMPILED);
    // a pixel declaration in the middle of the file: the first `<property>: <n>px;` after its midpoint
    const half = Math.floor(css.length / 2);
    const m = /\n {2,}([a-z-]+): (\d+)px;/.exec(css.slice(half));
    if (!m) return notHere(ctx, "this app's compiled stylesheet has no `<property>: <n>px;` declaration in its second half");
    const was = `${m[1]}: ${m[2]}px;`;
    const now = `${m[1]}: ${Number(m[2]) + 1}px;`;
    const at = half + m.index + m[0].indexOf(was);
    expect(css.slice(at, at + was.length)).toBe(was);
    writeInCopy(copy, COMPILED, css.slice(0, at) + now + css.slice(at + was.length));
    const r = await verifyCss(configFor(copy));
    expect(r.status).toBe("FAIL");
    const d = r.firstDifference!;
    expect(d.expected).toContain(now);
    expect(d.actual).toContain(was);
    expect(d.line).toBe(css.slice(0, at).split("\n").length);
  }, 120_000);

  // Until 2026-09-13 a touch alone was CHANGED (mtime only, no compile) — the Gate 3 finding: a
  // save without an edit, or an edit reverted, turned verify red with nothing changed.
  it("an input only TOUCHED after the compile (same bytes) → PASS with a note, the file listed as touched (exit 0)", async (ctx) => {
    if (!TOUCHED) return notHere(ctx, "this app's theme has no input but the entry");
    unedited(ctx);
    const copy = newCopy("touched");
    const rel = TOUCHED;
    writeInCopy(copy, rel, readInCopy(copy, rel));
    expect(mtimeMs(resolve(copy, rel))).toBeGreaterThan(mtimeMs(resolve(copy, COMPILED)));
    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("PASS");
    expect(r.message).toContain("touched since Studio Pro last compiled, but the output is unchanged");
    expect(r.changed).toEqual([]);
    expect(r.touched.map((f) => f.path)).toEqual([rel]);
    expect(r.compile).not.toBeNull();
    const out = cli(copy, "--json");
    expect(out.code, out.stdout).toBe(0);
    expect((JSON.parse(out.stdout) as CssVerifyResult).touched.map((f) => f.path)).toEqual([rel]);
    expect(cli(copy).stdout).toContain(`touched       ${rel}`);
  }, 120_000);

  it("an input edited and then reverted → PASS (touched); a real edit to it → CHANGED (exit 2), with the first difference", async (ctx) => {
    if (!EDITED) return notHere(ctx, "this app's theme has no input under themesource/ that emits CSS");
    unedited(ctx);
    const copy = newCopy("changed");
    const rel = EDITED;
    const original = readInCopy(copy, rel);
    writeInCopy(copy, rel, `${original}\n.mirror-s1-edit { color: red; }\n`);
    writeInCopy(copy, rel, original);
    const reverted = await verifyCss(configFor(copy));
    expect(reverted.status, reverted.message).toBe("PASS");
    expect(reverted.touched.map((f) => f.path)).toEqual([rel]);

    writeInCopy(copy, rel, `${original}\n.mirror-s1-edit { color: red; }\n`);
    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("CHANGED");
    expect(r.changed.map((f) => f.path)).toEqual([rel]);
    expect(r.touched).toEqual([]);
    expect(r.compile).not.toBeNull();
    expect(r.firstDifference).not.toBeNull();
    const out = cli(copy, "--json");
    expect(out.code).toBe(2);
    expect((JSON.parse(out.stdout) as CssVerifyResult).changed.map((f) => f.path)).toEqual([rel]);
  }, 120_000);

  it("two css:verify runs at once in one process do not share (or delete) an output folder", async (ctx) => {
    unedited(ctx);
    const copy = newCopy("concurrent");
    const cfg = configFor(copy);
    const dirs = [cacheDirFor(cfg.uiRoot, "verify", cfg.checkout), cacheDirFor(cfg.uiRoot, "verify", cfg.checkout)];
    expect(dirs[0]).not.toBe(dirs[1]);
    expect(dirs.map((d) => /-(\d+)$/.exec(d)?.[1])).toEqual([String(process.pid), String(process.pid)]); // pruneStaleCacheDirs reads the pid there
    const [a, b, c] = await Promise.all([verifyCss(cfg), verifyCss(cfg), verifyCss(cfg)]);
    expect([a.status, b.status, c.status], [a.message, b.message, c.message].join("\n")).toEqual(["PASS", "PASS", "PASS"]);
  }, 120_000);

  it("touching SCSS the compile does not read (the theme's orphan partials, a new unimported partial) leaves PASS", async (ctx) => {
    const home = DEEP?.rel ?? EDITED;
    if (!home) return notHere(ctx, "this app's theme has no input under themesource/ to put a new partial beside");
    unedited(ctx);
    const copy = newCopy("non-inputs");
    const ref = mtimeMs(resolve(copy, COMPILED));
    // The copy keeps the real checkout's mtimes: a non-input already newer there (a marker file a
    // script rewrites) is listed too, and must be.
    const alreadyNewer = ORPHANS.filter((rel) => mtimeMs(resolve(copy, rel)) > ref);
    const touched = ORPHANS.slice(0, 2);
    const created = `${home.slice(0, home.lastIndexOf("/"))}/_mirror-s1-unused.scss`;
    for (const rel of touched) writeInCopy(copy, rel, `${readInCopy(copy, rel)}// touched\n`);
    writeInCopy(copy, created, ".mirror-s1-unused { color: red; }\n");
    for (const rel of [...touched, created]) expect(mtimeMs(resolve(copy, rel))).toBeGreaterThan(ref);

    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("PASS");
    expect(r.changed).toEqual([]);
    expect(r.newerNonInputs.map((f) => f.path).sort()).toEqual([...new Set([created, ...touched, ...alreadyNewer])].sort());
    const out = cli(copy, "--json");
    expect(out.code, out.stdout).toBe(0);
    expect((JSON.parse(out.stdout) as CssVerifyResult).status).toBe("PASS");
    expect(cli(copy).stdout).toContain(`not an input  ${touched[0] ?? created}`);
  }, 120_000);

  it("editing an input deep in the import graph → CHANGED, listing exactly that file", async (ctx) => {
    if (!DEEP) return notHere(ctx, "this app's theme has no partial under themesource/ that emits CSS and is imported from exactly one place");
    unedited(ctx);
    const copy = newCopy("deep-input");
    writeInCopy(copy, DEEP.rel, `${readInCopy(copy, DEEP.rel)}\n.mirror-s1-deep { color: red; }\n`);
    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("CHANGED");
    expect(r.changed.map((f) => f.path)).toEqual([DEEP.rel]);
    // The copy keeps the real checkout's mtimes, so non-inputs already newer there show up here too;
    // what matters is that the edited input is classed as an input, never as a non-input.
    expect(r.newerNonInputs.map((f) => f.path)).not.toContain(DEEP.rel);
    expect(cli(copy, "--json").code).toBe(2);
  }, 120_000);

  it("editing an input that is not in Studio Pro's source map → CHANGED, listing exactly that file", async (ctx) => {
    if (!UNMAPPED_INPUT) return notHere(ctx, "every input of this app's theme but the entry is in Studio Pro's source map");
    expect(studioProMapSources(real.realCheckout)!.map((a) => toCheckoutRel(real.realCheckout, a))).not.toContain(UNMAPPED_INPUT);
    unedited(ctx);
    const copy = newCopy("unmapped-input");
    // a real edit (touching alone is PASS now — see "only TOUCHED" above)
    writeInCopy(copy, UNMAPPED_INPUT, `${readInCopy(copy, UNMAPPED_INPUT)}\n.mirror-s1-unmapped { color: red; }\n`);
    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("CHANGED");
    expect(r.changed.map((f) => f.path)).toEqual([UNMAPPED_INPUT]);
  }, 120_000);

  it("deleting an input of Studio Pro's compile → CHANGED, marked deleted (a deletion touches no mtime)", async (ctx) => {
    if (!DEEP) return notHere(ctx, "this app's theme has no partial under themesource/ that emits CSS and is imported from exactly one place");
    unedited(ctx);
    const copy = newCopy("deleted-input");
    deleteInCopy(copy, DEEP.rel);
    const r = await verifyCss(configFor(copy));
    expect(r.status, r.message).toBe("CHANGED");
    const folder = mtimeMs(resolve(copy, DEEP.rel, ".."));
    expect(folder).toBeGreaterThan(mtimeMs(resolve(copy, COMPILED))); // the deletion bumped it
    expect(r.changed).toEqual([{ path: DEEP.rel, mtime: new Date(folder).toISOString(), mtimeMs: folder, deleted: true }]);
    expect(r.inputGraph!.unresolved).toEqual([{ from: DEEP.from, url: DEEP.url }]);
    expect(cli(copy).stdout).toContain(`changed       ${DEEP.rel}  (deleted; folder `);
  }, 120_000);

  it("a checkout without Studio Pro's compiled file → ERROR (exit 3)", () => {
    const empty = mkdtempSync(resolve(tmpdir(), "mirror-s1-empty-"));
    copies.push(empty);
    const out = cli(empty, "--json");
    expect(out.code).toBe(3);
    expect((JSON.parse(out.stdout) as CssVerifyResult).status).toBe("ERROR");
  }, 60_000);

  it("exit codes are distinct, and only PASS is 0", () => {
    expect(CSS_VERIFY_EXIT).toEqual({ PASS: 0, FAIL: 1, CHANGED: 2, ERROR: 3 });
  });
});

describe("helpers", () => {
  it("firstDifference: equal → null; prefix → offset at the shorter end", () => {
    expect(firstDifference(Buffer.from("a\nb"), Buffer.from("a\nb"))).toBeNull();
    expect(firstDifference(Buffer.from("a\nbc\n"), Buffer.from("a\nbX\n"))).toMatchObject({
      offset: 3,
      line: 2,
      column: 2,
      expected: "bc",
      actual: "bX",
    });
  });

  it("the watched SCSS set is themesource/** plus the flat theme/web and deployment/sass", () => {
    expect(isThemeScss("themesource/sample_theme/web/custom.scss")).toBe(true);
    expect(isThemeScss("themesource/atlas_core/web/core/widgets/_badge.scss")).toBe(true);
    expect(isThemeScss("theme/web/custom-variables.scss")).toBe(true);
    expect(isThemeScss("deployment/sass/main.scss")).toBe(true);
    expect(isThemeScss("theme/web/js/x.scss")).toBe(false);
    expect(isThemeScss("deployment/sass/sub/x.scss")).toBe(false);
    expect(isThemeScss("themesource/sample_theme/web/design-properties.json")).toBe(false);
    expect(isThemeScss("deployment/web/theme.compiled.css")).toBe(false);
  });

  it("the input graph of the real checkout (read-only): every import resolves, it contains every source Studio Pro's map names, and no non-input", () => {
    const g = themeInputGraph(real.realCheckout);
    expect(g.unresolved).toEqual([]);
    expect(g.mapRead).toBe(true);
    expect(g.deleted).toEqual([]);
    // the parse is complete: nothing Studio Pro's compile drew on is missing from it
    const parsed = new Set(g.parsed.map((p) => p.toLowerCase()));
    expect(g.mapped.filter((m) => !parsed.has(m.toLowerCase()))).toEqual([]);
    expect(g.mapped.length).toBeGreaterThan(0);
    // inputs that emit no CSS themselves, hence absent from the map, are in the graph
    for (const rel of [ENTRY, "deployment/sass/custom-icons.scss", ...(UNMAPPED_INPUT ? [UNMAPPED_INPUT] : [])]) {
      expect(g.files).toContain(rel);
      expect(g.mapped).not.toContain(rel);
    }
    for (const rel of [TOUCHED, DEEP?.rel, EDITED]) if (rel) expect(g.files).toContain(rel);
    // the watched SCSS files nothing imports are not inputs, and Studio Pro's compile drew on none of them
    const inputs = new Set(g.files.map((f) => f.toLowerCase()));
    const mapped = new Set(g.mapped.map((f) => f.toLowerCase()));
    const orphans = listThemeScss(real.realCheckout)
      .map((f) => f.rel)
      .filter((rel) => !inputs.has(rel.toLowerCase()));
    expect(orphans.filter((rel) => mapped.has(rel.toLowerCase()))).toEqual([]);
  });

  it("scssImports: comments, strings, url(), plain-CSS imports, built-ins, @forward, load-css", () => {
    const src = [
      `@use "sass:math";`,
      `@use "../../deployment/sass/custom-icons.scss" as module0;`,
      `//@import '../../../theme/web/custom-variables.scss';`,
      `/* @import 'commented-block'; */`,
      `@import url('https://fonts.googleapis.com/css2?family=Inter&display=swap');`,
      `@import "plain.css", 'a', "b" screen;`,
      `@import 'variables', "core/x";`,
      `.x { background: url(http://example.com/a.png); } // @import 'after-url';`,
      `@forward "fwd" show y;`,
      `@include meta.load-css("loaded");`,
      `$s: "not // a comment"; @import "after-string";`,
    ].join("\n");
    expect(stripScssComments(src)).not.toContain("custom-variables");
    expect(scssImports(src)).toEqual([
      { url: "../../deployment/sass/custom-icons.scss", kind: "use" },
      { url: "a", kind: "import" },
      { url: "variables", kind: "import" },
      { url: "core/x", kind: "import" },
      { url: "fwd", kind: "forward" },
      { url: "after-string", kind: "import" },
      { url: "loaded", kind: "load-css" },
    ]);
  });

  it("resolveScssUrl follows Dart Sass: extension, partial, index, .import files; nothing else", () => {
    const dir = mkdtempSync(resolve(tmpdir(), "mirror-s1-resolve-"));
    copies.push(dir);
    const touch = (rel: string) => {
      mkdirSync(resolve(dir, rel, ".."), { recursive: true });
      writeFileSync(resolve(dir, rel), "");
    };
    for (const rel of ["_partial.scss", "plain.scss", "withext.scss", "pkg/_index.scss", "legacy.import.scss", "legacy.scss", "mod.css"]) touch(rel);
    expect(resolveScssUrl(dir, "partial", "import")).toBe(resolve(dir, "_partial.scss"));
    expect(resolveScssUrl(dir, "plain", "use")).toBe(resolve(dir, "plain.scss"));
    expect(resolveScssUrl(dir, "withext.scss", "use")).toBe(resolve(dir, "withext.scss"));
    expect(resolveScssUrl(dir, "pkg", "use")).toBe(resolve(dir, "pkg", "_index.scss"));
    expect(resolveScssUrl(dir, "legacy", "import")).toBe(resolve(dir, "legacy.import.scss"));
    expect(resolveScssUrl(dir, "legacy", "use")).toBe(resolve(dir, "legacy.scss"));
    expect(resolveScssUrl(dir, "mod", "use")).toBe(resolve(dir, "mod.css"));
    expect(resolveScssUrl(dir, "missing", "import")).toBeNull();
    expect(resolveScssUrl(dir, "#{$x}/y", "import")).toBeNull();
  });

  const INTER = 'url("https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap")';

  it("this app's compiled stylesheet: the Google Inter import is its only possible remote reference, and the serve-time rewrite removes every one", () => {
    const css = readFileSync(resolve(real.realCheckout, COMPILED), "utf8");
    const remote = remoteUrls(css);
    expect(remote.filter((u) => u !== INTER), "a remote reference other than the Inter import").toEqual([]);
    const { css: served, rewritten } = rewriteInterImport(css);
    expect(rewritten).toBe(remote.length);
    expect(remoteUrls(served)).toEqual([]);
    if (rewritten > 0) {
      expect(served.split("\n")[1]).toBe('@import url("./inter/inter.css?wght=400,500,600,700");');
      // nothing else changes
      expect(served.split("\n").slice(2).join("\n")).toBe(css.split("\n").slice(2).join("\n"));
    } else {
      expect(served).toBe(css);
    }
  });

  it("the Google Inter import, where a theme has one, is the remote reference the serve-time rewrite removes (synthetic stylesheet)", () => {
    const css = `/* header */\n@import ${INTER};\n.x { color: red; }\n`;
    expect(remoteUrls(css)).toEqual([INTER]);
    const { css: served, rewritten } = rewriteInterImport(css);
    expect(rewritten).toBe(1);
    expect(remoteUrls(served)).toEqual([]);
    expect(served.split("\n")[1]).toBe('@import url("./inter/inter.css?wght=400,500,600,700");');
    // nothing else changes
    expect(served.split("\n").slice(2).join("\n")).toBe(css.split("\n").slice(2).join("\n"));
  });
});
