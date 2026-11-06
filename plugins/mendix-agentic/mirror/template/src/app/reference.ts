/**
 * Reference screenshots — the committed set (M5 plan D5, P0 step 5). NODE ONLY.
 *
 * `ui/baselines/<Module.Page>/` holds ONE shot per mirrored page — the default: width 1280, the
 * page's default role, the default case — as a PNG plus a `manifest.json`. It is tracked in git and
 * guards the mirror's own code between sessions: `diff --reference` shoots the same shot again and
 * compares pixel for pixel. It is NOT the session baseline (`out/shots/<page>/baseline/`, which
 * Gate 3 records before a design edit and `diff` compares with), and it carries no `styles.json`
 * (0.4–1.25 MB a page; which property moved is found with a git worktree — README).
 *
 * THE THEME CHECK. A reference is only comparable with a shot rendered with the same stylesheets.
 * The manifest records the sha256 of both sheets as the mirror's dev server SERVED them to the
 * page (shot-core.ts → ServedCss): `/@mirror/theme.css` — the live compile of the checkout's SCSS —
 * and `/@mirror/dist/widgets.css`. Not Studio Pro's `theme-cache/web/theme.compiled.css`: the
 * mirror never renders with that file, and an SCSS edit made in the checkout (Josh's workflow)
 * changes what the mirror serves long before Studio Pro compiles it; hashing Studio Pro's file
 * would call that edit a regression on every page. (Its hash is recorded too, for information.)
 * When either served hash differs from the reference's, the page is THEME CHANGED — `diff
 * --reference` exits 2 and says "theme changed since the reference — re-shoot".
 *
 * THEME CHANGED STILL COMPARES THE PIXELS (2026-09-19). It used to short-circuit: `pixels: null`,
 * no pixelmatch image, nothing measured. One pending SCSS edit changes the theme hash, so that made
 * ALL 62 pages theme-changed, and `scripts/verify.mjs` reads `differs=0 theme-changed=62` as
 * PENDING — exit 0 having compared zero pixels. A structural regression on a shared component shipped
 * green as long as the same change also touched one SCSS file. Both PNGs are in hand, so the diff is
 * taken anyway and the count is reported. The STATUS stays `theme-changed` and the gate keeps
 * reading it as PENDING (a pending SCSS edit must not be FAIL — that is the "red by design" disease
 * the three-outcome gate cured); what changed is that the pending line now says how many pixels
 * moved, so the one human look has data and an unexpected page is visible.
 *
 * WRITING (`diff --update-reference`): each page is shot TWICE in a row and written only when the
 * two PNGs are byte-identical (and saw the same sheets) — a nondeterministic render is refused, never
 * papered over with a tolerance. Commit the result in the same commit as the change that moved it,
 * or alone after a theme change.
 *
 * A PARTIAL SET (SPB-165). A page that cannot be shot cleanly — an unresolved marker, a page error,
 * an off-host fetch, a missing asset, a render that is not the same twice — no longer stops the
 * whole set. It is LEFT OUT: no picture is written for it, any old picture it had is deleted (an old
 * picture shot under another theme is exactly the rot the one-theme rule forbids), and it is listed
 * with its reason in `ui/baselines/left-out.json`. A failure that is not the page's own (the theme
 * did not compile or settle, the stylesheets never got ready, a version or build mismatch) still
 * writes nothing. The rule that a set is shot with ONE theme stands: every picture written in one
 * run must have seen the same served stylesheets, and a run that names pages may only add to a set
 * whose other pictures were shot with that same theme — otherwise it is refused and the whole set is
 * to be re-shot. `diff --reference` skips a left-out page with a line saying so, and says how many
 * it skipped (`VERDICT-LEFT-OUT pages=N`), so a partial set never reads as a whole one.
 *
 * MIRROR_REFERENCE_DIR (absolute) moves `ui/baselines/` — tests use a temporary folder, so a test
 * never rewrites a tracked file.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { isAbsolute, resolve } from "node:path";
import { assertNotRealCheckout, type MirrorConfig } from "../config.ts";
import { diffPixels } from "./diff-core.ts";
import { readHead } from "./provenance.ts";
import { shotBaseName, shotRoot, type ServedCss, type Shot } from "./shot-core.ts";

export const REFERENCE_DIR_ENV = "MIRROR_REFERENCE_DIR";

/** What `diff --reference` says when the served stylesheets moved (plan D5 b). */
export const THEME_CHANGED = "theme changed since the reference — re-shoot: npm run diff -- --update-reference";

/** ui/baselines, or MIRROR_REFERENCE_DIR (absolute) when set. */
export function referenceRoot(cfg: MirrorConfig): string {
  const override = process.env[REFERENCE_DIR_ENV];
  if (override) {
    if (!isAbsolute(override)) throw new Error(`${REFERENCE_DIR_ENV} must be an absolute path, got "${override}"`);
    // the reference folder is rmSync'd recursively on update: never inside the model checkout.
    assertNotRealCheckout(resolve(override), cfg);
    return resolve(override);
  }
  return resolve(cfg.uiRoot, "baselines");
}

export const referenceDir = (cfg: MirrorConfig, page: string): string => resolve(referenceRoot(cfg), page);

/** Where `diff --reference` writes the current shot, the pixelmatch image and report.json. */
export const referenceOutDir = (cfg: MirrorConfig, page: string): string => resolve(shotRoot(cfg), page, "reference");

export interface ReferenceManifest {
  schema: 1;
  page: string;
  /** The shot: file name, sha256 of its bytes, and what it shows. */
  png: string;
  pngSha256: string;
  width: number;
  height: number;
  role: string;
  /** The stylesheets it was rendered with, as served (the theme check). */
  css: ServedCss;
  /** sha256 of the checkout's theme-cache/web/theme.compiled.css (Studio Pro's last compile) — information only. */
  studioProCss: string | null;
  checkout: { instance: string; head: string | null };
  /** .claude/mendix-project.json → studioProVersion, which the session checked project, install and build against. */
  mendix: string;
  /**
   * How many unresolved markers the page showed — 0 for every page with sample data (a marker
   * there fails the shot). A page mirrored by M5 P3 without sample data shows one per unbound
   * data source; recording the count here means a page cannot quietly gain new ones.
   */
  unresolved: number;
}

const sha256 = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

function studioProCssHash(cfg: MirrorConfig): string | null {
  const f = resolve(cfg.checkout, "theme-cache", "web", "theme.compiled.css");
  return existsSync(f) ? sha256(readFileSync(f)) : null;
}

export interface Reference {
  manifest: ReferenceManifest;
  png: Buffer;
}

/** A page's reference, or undefined when it has none. Throws on a malformed one. */
export function readReference(cfg: MirrorConfig, page: string): Reference | undefined {
  const dir = referenceDir(cfg, page);
  const file = resolve(dir, "manifest.json");
  if (!existsSync(file)) return undefined;
  const manifest = JSON.parse(readFileSync(file, "utf8")) as ReferenceManifest;
  if (manifest.schema !== 1 || manifest.page !== page || !manifest.css?.theme || !manifest.css?.widgets) {
    throw new Error(`${file}: not a reference manifest for ${page} (schema 1, page, css.theme, css.widgets)`);
  }
  const png = readFileSync(resolve(dir, manifest.png));
  if (sha256(png) !== manifest.pngSha256) throw new Error(`${resolve(dir, manifest.png)}: its sha256 is not the manifest's — edited by hand? Re-shoot with --update-reference`);
  return { manifest, png };
}

/** Two consecutive shots of the same request: identical bytes and stylesheets, or why not. */
export function sameRender(a: Shot, b: Shot): string | null {
  if (a.css.theme !== b.css.theme || a.css.widgets !== b.css.widgets) return "the served stylesheets changed between the two shots";
  if (a.png.equals(b.png)) return null;
  const px = diffPixels(a.png, b.png);
  return `two consecutive shots differ (${px.changed} pixel(s)${px.sizeChanged ? `, size ${px.before.join("×")} vs ${px.after.join("×")}` : ""}) — rendering is not deterministic`;
}

/** Replaces the page's reference with `shot` (its folder as a whole); returns the manifest and whether the PNG changed. */
export function writeReference(cfg: MirrorConfig, shot: Shot): { manifest: ReferenceManifest; changed: boolean } {
  const page = shot.request.page.name;
  let before: Reference | undefined;
  try {
    before = readReference(cfg, page);
  } catch {
    before = undefined; // a damaged reference is replaced, and reads as changed
  }
  const png = `${shotBaseName(page, shot.request.width, shot.request.role, shot.request.case)}.png`;
  const manifest: ReferenceManifest = {
    schema: 1,
    page,
    png,
    pngSha256: sha256(shot.png),
    width: shot.request.width,
    height: shot.request.height,
    role: shot.request.role,
    css: shot.css,
    studioProCss: studioProCssHash(cfg),
    checkout: { instance: cfg.instance, head: readHead(cfg.checkout).sha },
    mendix: cfg.mendixVersion,
    unresolved: shot.unresolved.length,
  };
  const dir = referenceDir(cfg, page);
  assertNotRealCheckout(dir, cfg);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, png), shot.png);
  writeFileSync(resolve(dir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
  return { manifest, changed: before?.manifest.pngSha256 !== manifest.pngSha256 };
}

export type ReferenceStatus = "same" | "differs" | "theme-changed";

export interface ReferenceComparison {
  page: string;
  status: ReferenceStatus;
  /** For "theme-changed": which served sheet moved, reference → current (sha256 prefixes). */
  themeChanges: string[];
  /**
   * Always measured, `theme-changed` included — see the header. Under a theme change these pixels
   * were compared across two different stylesheets, so they are information, not a verdict.
   */
  pixels: { changed: number; total: number; sizeChanged: boolean; before: [number, number]; after: [number, number] };
  /** The pixelmatch image, when pixels changed. */
  diffPng: string | null;
}

/** Did the pixels move? True for a `theme-changed` page that moved — which is the whole point. */
export const referenceMoved = (r: ReferenceComparison): boolean => r.pixels.changed > 0 || r.pixels.sizeChanged;

/**
 * Of the `theme-changed` pages, how many actually moved pixels and how many pixels in total. This
 * is what the PENDING line reports: "62 theme-changed" alone says nothing, "62 theme-changed, 3 of
 * them moved pixels" is a thing to look at.
 */
export function themeChangedMovement(results: readonly ReferenceComparison[]): { pages: number; pixels: number } {
  const tc = results.filter((r) => r.status === "theme-changed");
  return { pages: tc.filter(referenceMoved).length, pixels: tc.reduce((n, r) => n + r.pixels.changed, 0) };
}

/**
 * Compares a fresh shot with the page's reference. Writes the current PNG, the pixelmatch diff
 * image (when pixels differ) and report.json to out/shots/<page>/reference/ — the folder as a whole.
 */
export function compareWithReference(cfg: MirrorConfig, ref: Reference, shot: Shot): ReferenceComparison {
  const page = ref.manifest.page;
  const out = referenceOutDir(cfg, page);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, ref.manifest.png), shot.png);
  const themeChanges = (["theme", "widgets"] as const)
    .filter((k) => ref.manifest.css[k] !== shot.css[k])
    .map((k) => `${k === "theme" ? "/@mirror/theme.css" : "/@mirror/dist/widgets.css"} ${ref.manifest.css[k].slice(0, 12)} → ${shot.css[k].slice(0, 12)}`);
  // The pixels are compared unconditionally — a theme change is a reason to distrust the verdict,
  // never a reason to skip the measurement (see the header).
  const px = diffPixels(ref.png, shot.png);
  const diffPng = px.diffPng ? resolve(out, ref.manifest.png.replace(/\.png$/, ".diff.png")) : null;
  if (px.diffPng && diffPng) writeFileSync(diffPng, px.diffPng);
  const pixels = { changed: px.changed, total: px.total, sizeChanged: px.sizeChanged, before: px.before, after: px.after };
  const moved = px.changed > 0 || px.sizeChanged;
  const status: ReferenceStatus = themeChanges.length > 0 ? "theme-changed" : moved ? "differs" : "same";
  const result: ReferenceComparison = { page, status, themeChanges, pixels, diffPng };
  writeFileSync(resolve(out, "report.json"), `${JSON.stringify(result, null, 2)}\n`);
  return result;
}

/** `diff --reference`'s exit code: 2 when a theme changed, else 1 when a page differs, else 0. */
export function referenceExit(results: readonly ReferenceComparison[]): 0 | 1 | 2 {
  return results.some((r) => r.status === "theme-changed") ? 2 : results.some((r) => r.status === "differs") ? 1 : 0;
}

export function referenceSummaryLine(r: ReferenceComparison): string {
  const label = r.status === "same" ? "SAME         " : r.status === "differs" ? "DIFFERS      " : "THEME CHANGED";
  const px = r.pixels;
  const measured = `pixels ${px.changed}${px.sizeChanged ? `  size ${px.before.join("×")} → ${px.after.join("×")}` : ""}`;
  // A theme-changed page reports its pixels too: "THEME CHANGED" alone never said whether the page
  // actually moved, and a run where every page is theme-changed is a run that proved nothing.
  if (r.status === "theme-changed") {
    return `${r.page.padEnd(28)} ${label}  ${measured} under the new theme  ${r.themeChanges.join("; ")} — ${THEME_CHANGED}`;
  }
  return `${r.page.padEnd(28)} ${label}  ${measured}`;
}

// ------------------------------------------------------------------ a partial set (SPB-165)

/** The set's list of the pages it leaves out: ui/baselines/left-out.json. */
export const LEFT_OUT_FILE = "left-out.json";

/** ShotFailure kinds that CAN be the page's own; `failureOwner` decides from the kind and the message. */
export const PAGE_FAILURE_KINDS: readonly string[] = ["page", "unresolved", "page-error", "off-host", "asset"];

/**
 * Whose a failed shot is, for `--update-reference`:
 * - "page": the page's own, and reproducible — an unresolved marker, a page that throws, an off-host
 *   fetch, an asset that answers HTTP ≥ 400 or a font face that fails, a page document that failed, a
 *   focused editable. The page is left out of the set.
 * - "load": what a busy machine does to a good page — it never became ready in time, its main thread
 *   could not be held for the capture, or a local request failed without an answer. NOT the page's own:
 *   the run retries the page once, and if it happens again the run writes nothing (a good page must never
 *   be left out, and its valid old picture deleted, because the machine was loaded).
 * - "run": not one page's at all (theme, stylesheets, version, build, usage): the run writes nothing.
 */
export function failureOwner(kind: string, message: string): "page" | "load" | "run" {
  if (!PAGE_FAILURE_KINDS.includes(kind)) return "run";
  if (kind === "page" && /never became ready within|could not be held for the capture/.test(message)) return "load";
  if (kind === "asset") {
    const lines = message.split("\n").map((l) => l.trim()).filter((l) => /^(HTTP \d|request failed|font face failed)/.test(l));
    if (lines.length > 0 && lines.every((l) => l.startsWith("request failed"))) return "load";
  }
  return "page";
}

export interface LeftOutPage {
  page: string;
  /** A ShotFailure kind, or "not-deterministic" for two shots that differ. */
  kind: string;
  /** Why, in the shot's own words. */
  reason: string;
}

export interface LeftOutList {
  schema: 1;
  /** The served stylesheets the set's pictures were shot with. */
  css: ServedCss | null;
  pages: LeftOutPage[];
}

export const leftOutPath = (cfg: MirrorConfig): string => resolve(referenceRoot(cfg), LEFT_OUT_FILE);

/** The set's left-out list; an empty one when there is none. Throws on a malformed file. */
export function readLeftOut(cfg: MirrorConfig): LeftOutList {
  const file = leftOutPath(cfg);
  if (!existsSync(file)) return { schema: 1, css: null, pages: [] };
  const list = JSON.parse(readFileSync(file, "utf8")) as LeftOutList;
  if (list?.schema !== 1 || !Array.isArray(list.pages) || list.pages.some((p) => typeof p?.page !== "string" || typeof p?.kind !== "string" || typeof p?.reason !== "string")) {
    throw new Error(`${file}: not a left-out list (schema 1, pages: [{ page, kind, reason }])`);
  }
  return list;
}

/** One page's outcome in an `--update-reference` run: two identical clean shots, or why it is left out. */
export type ReferenceOutcome = { page: string; shot: Shot } | { page: string; leftOut: LeftOutPage };

export interface ReferenceSetWrite {
  written: { manifest: ReferenceManifest; changed: boolean }[];
  /** Every page the set now leaves out: this run's, and (for a run that names pages) the ones listed before it. */
  leftOut: LeftOutPage[];
  /** Pages this run left out whose old picture was deleted, so the set keeps one theme. */
  deleted: string[];
}

const sameCss = (a: ServedCss, b: ServedCss) => a.theme === b.theme && a.widgets === b.widgets;

/**
 * Writes what one `--update-reference` run shot. `whole` is true when the run covered every mirrored
 * page; false when it named pages, and then the other pages' pictures stay — so they must have been
 * shot with the same served stylesheets as this run's, or nothing is written.
 *
 * Throws, writing nothing, when no page was shot cleanly, when the clean shots saw different
 * stylesheets, or when a named-page run would leave the set with two themes.
 */
export function writeReferenceSet(cfg: MirrorConfig, outcomes: readonly ReferenceOutcome[], whole: boolean): ReferenceSetWrite {
  const shots = outcomes.flatMap((o) => ("shot" in o ? [o.shot] : []));
  const leftNow = outcomes.flatMap((o) => ("leftOut" in o ? [o.leftOut] : []));
  if (shots.length === 0) {
    throw new Error(`no page was shot cleanly (${leftNow.map((l) => l.page).join(", ") || "none was shot"}), so there is no set to write — nothing was written`);
  }
  const css = shots[0]!.css;
  const other = shots.find((s) => !sameCss(s.css, css));
  if (other) {
    throw new Error(
      `the served stylesheets moved during the run (${shots[0]!.request.page.name} and ${other.request.page.name} saw different ones): a set is shot with one theme — nothing was written; re-run it`,
    );
  }
  const before = readLeftOut(cfg);
  const inRun = new Set(outcomes.map((o) => o.page));
  if (!whole) {
    const root = referenceRoot(cfg);
    const others = existsSync(root)
      ? readdirSync(root, { withFileTypes: true })
          .filter((d) => d.isDirectory() && !d.name.startsWith(".") && !inRun.has(d.name))
          .map((d) => d.name)
      : [];
    for (const page of others) {
      let ref: Reference | undefined;
      try {
        ref = readReference(cfg, page);
      } catch (err) {
        throw new Error(`${page}'s picture can't be read (${(err as Error).message}), so this run can't show the set keeps one theme — nothing was written; re-shoot the whole set: npm run diff -- --update-reference`);
      }
      if (ref && !sameCss(ref.manifest.css, css)) {
        throw new Error(
          `${page}'s picture was shot with other stylesheets than this run's: naming pages would leave the set with two themes — nothing was written; re-shoot the whole set: npm run diff -- --update-reference`,
        );
      }
    }
  }
  const leftOut = [...(whole ? [] : before.pages.filter((p) => !inRun.has(p.page))), ...leftNow].sort((a, b) => a.page.localeCompare(b.page));
  const written = shots.map((s) => writeReference(cfg, s));
  const deleted: string[] = [];
  for (const l of leftNow) {
    const dir = referenceDir(cfg, l.page);
    if (existsSync(dir)) {
      assertNotRealCheckout(dir, cfg);
      rmSync(dir, { recursive: true, force: true });
      deleted.push(l.page);
    }
  }
  const file = leftOutPath(cfg);
  assertNotRealCheckout(file, cfg);
  if (leftOut.length === 0) rmSync(file, { force: true });
  else writeFileSync(file, `${JSON.stringify({ schema: 1, css, pages: leftOut } satisfies LeftOutList, null, 2)}\n`);
  return { written, leftOut, deleted };
}

/** The machine line `diff --reference` prints before VERDICT-THEME: how many selected pages the set leaves out. */
export const leftOutVerdict = (n: number): string => `diff --reference: VERDICT-LEFT-OUT pages=${n}`;
