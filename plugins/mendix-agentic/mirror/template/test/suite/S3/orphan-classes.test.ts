// @vitest-environment node
/**
 * S3 — orphan classes (ST-31). Every class a compiled page of this app's OWN modules puts on a widget
 * must match a selector somewhere in the CSS the app ships (the compiled theme plus the widgets' and
 * client's own sheets), or be listed in the app's allow list with a reason. A rule-less class invites
 * a wrong "dead code" call — ST-31 found a button class's rule deleted on the claim that the button
 * carried no class — and hides which of a page's names still do anything.
 *
 * The app's own pages: every page of a module not installed from the Marketplace (src/model/read.ts →
 * listAppModules), of a module named in `mirror.modules`, and every page named in `mirror.extraPages`.
 *
 * THE ALLOW LIST IS THE APP'S: `test/orphan-classes.allow.json` in this mirror (outside test/suite/, so
 * an upgrade never touches it), `{ "classes": { "<class>": { "pages": [...], "reason": "..." } } }`.
 * A mirror that still keeps it at the old place, `test/S3/orphan-classes.allow.json`, is read from
 * there. No file is an empty list.
 *
 * Two clocks. Pages and CSS are read from the last build (F5); a class that only the theme's SCSS on
 * disk defines is PENDING — it lands at the next F5 — and passes with a note, so an edit in flight
 * never reads as an orphan. SCSS comments are stripped first: a comment naming a class is not a rule.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadConfig } from "../../../src/config.ts";
import { compiledFileNames, compiledSource } from "../../../src/expr/compiled-files.ts";
import { listAppModules } from "../../../src/model/read.ts";
import { notHere } from "../support/not-here.ts";

interface AllowEntry {
  pages: string[];
  reason: string;
}

const cfg = loadConfig();

/** The app's allow list: its file, the legacy place, or none. */
const ALLOW_FILE = [resolve(cfg.uiRoot, "test", "orphan-classes.allow.json"), resolve(cfg.uiRoot, "test", "S3", "orphan-classes.allow.json")].find((f) => existsSync(f));
const ALLOW: Record<string, AllowEntry> = ALLOW_FILE ? ((JSON.parse(readFileSync(ALLOW_FILE, "utf8")) as { classes?: Record<string, AllowEntry> }).classes ?? {}) : {};
const ALLOW_NAME = ALLOW_FILE ? ALLOW_FILE.slice(cfg.uiRoot.length + 1).replace(/\\/g, "/") : "test/orphan-classes.allow.json";

function filesUnder(dir: string, ext: RegExp, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) filesUnder(p, ext, out);
    else if (ext.test(e.name)) out.push(p);
  }
  return out;
}

/** Every `.name` in a stylesheet. Over-collects (a `.png` in a url) — that only ever allows more. */
function classNames(css: string): Set<string> {
  const out = new Set<string>();
  for (const m of css.matchAll(/\.(-?[_a-zA-Z][\w-]*)/g)) out.add(m[1]!);
  return out;
}

const stripScssComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/** Why there is nothing to check, or undefined. */
const NOT_HERE: string | undefined = !existsSync(join(cfg.deploymentWeb, "pages"))
  ? `the app has not been built (no ${join(cfg.deploymentWeb, "pages")}): run it once in Studio Pro`
  : undefined;

/** The app's own modules and extra pages (see the header). */
function ownPages(): { modules: Set<string>; pages: Set<string> } {
  return { modules: new Set([...listAppModules(cfg.checkout), ...cfg.modules]), pages: new Set(cfg.extraPages) };
}

/** class → the app's own pages that put it on a widget (widget names excluded). */
function pageClasses(web: string): Map<string, Set<string>> {
  const own = ownPages();
  const use = new Map<string, Set<string>>();
  for (const file of compiledFileNames(web, "pages").filter((f) => f.endsWith(".js"))) {
    const page = file.replace(/\.js$/, "");
    if (!own.modules.has(page.split(".")[0]!) && !own.pages.has(page)) continue;
    for (const m of compiledSource(web, `pages/${file}`).matchAll(/class=\{"([^"]*)"\}/g)) {
      for (const token of m[1]!.split(/\s+/)) {
        if (!token || token.startsWith("mx-name-")) continue;
        if (!use.has(token)) use.set(token, new Set());
        use.get(token)!.add(page);
      }
    }
  }
  return use;
}

interface Scan {
  built: Set<string>;
  onDisk: Set<string>;
  used: Map<string, Set<string>>;
  unstyled: string[];
}
let scan: Scan | undefined;
function getScan(): Scan {
  if (scan) return scan;
  const web = cfg.deploymentWeb;
  const built = classNames(filesUnder(web, /\.css$/).map((f) => readFileSync(f, "utf8")).join("\n"));
  const onDisk = classNames(
    [...filesUnder(join(cfg.checkout, "themesource"), /\.scss$/), ...filesUnder(join(cfg.checkout, "theme", "web"), /\.scss$/)]
      .map((f) => stripScssComments(readFileSync(f, "utf8")))
      .join("\n"),
  );
  const used = pageClasses(web);
  scan = { built, onDisk, used, unstyled: [...used.keys()].filter((c) => !built.has(c)).sort() };
  return scan;
}

describe("S3 orphan classes", () => {
  it("every class on one of the app's own pages is styled, pending, or allow-listed with a reason", (ctx) => {
    if (NOT_HERE) return notHere(ctx, NOT_HERE);
    const { onDisk, used, unstyled } = getScan();
    if (used.size === 0) return notHere(ctx, "no compiled page of the app's own modules puts a class on a widget");
    const pending = unstyled.filter((c) => onDisk.has(c));
    if (pending.length) console.info(`orphan-classes: PENDING (defined in SCSS on disk, not yet built): ${pending.join(", ")}`);
    const orphans = unstyled.filter((c) => !onDisk.has(c) && !ALLOW[c]).map((c) => `${c}  (${[...used.get(c)!].join(", ")})`);
    const list = orphans.map((o) => `\n  ${o}`).join("");
    expect(orphans, `${orphans.length} unstyled class(es) — define them, strip them, or add them to ${ALLOW_NAME} with a reason:${list}`).toEqual([]);
  });

  it("the allow-list holds only real orphans", (ctx) => {
    if (NOT_HERE) return notHere(ctx, NOT_HERE);
    if (!Object.keys(ALLOW).length) return notHere(ctx, `the app's allow list (${ALLOW_NAME}) is empty or absent`);
    const { built, onDisk, used } = getScan();
    const stale = Object.keys(ALLOW)
      .filter((c) => !used.has(c) || built.has(c) || onDisk.has(c))
      .map((c) => `${c}: ${!used.has(c) ? "on no page any more" : "styled now"}`);
    expect(stale, `remove these from ${ALLOW_NAME}`).toEqual([]);
  });

  it("every allow-list entry gives a reason", (ctx) => {
    if (!Object.keys(ALLOW).length) return notHere(ctx, `the app's allow list (${ALLOW_NAME}) is empty or absent`);
    for (const [c, e] of Object.entries(ALLOW)) expect(e.reason?.length ?? 0, c).toBeGreaterThan(20);
  });
});
