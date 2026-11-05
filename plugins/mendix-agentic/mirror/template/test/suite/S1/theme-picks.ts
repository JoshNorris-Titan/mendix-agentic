/**
 * What the S1 tests edit, picked from THIS app's theme by property, never by name (SPB-164): the suite's
 * S1 tests run in every app's mirror, and each app's theme has its own modules and partials.
 *
 * Everything here reads the checkout (the real one or a copy) and writes nothing. A pick that finds
 * nothing suitable returns undefined, and the test that needed it is NOT RUN with a reason
 * (test/suite/support/not-here.ts).
 */
import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { resolveScssUrl, scssImports, themeInputGraph, type InputGraph } from "../../../theme/graph.ts";
import { STUDIO_PRO_COMPILED_CSS } from "../../../theme/sass.ts";
import { listThemeScss, toCheckoutRel } from "../../../theme/sources.ts";

/** Studio Pro's compile entry, which every theme has; never a pick. */
export const ENTRY = "deployment/sass/main.scss";

export interface DeepInput {
  /** A partial of Studio Pro's compile, imported from exactly one place. */
  rel: string;
  /** The one file that imports it, and the URL it imports it by: deleting `rel` leaves exactly this unresolved. */
  from: string;
  url: string;
}

export interface ThemePicks {
  graph: InputGraph;
  /** A partial that Studio Pro's map names (it emits CSS), under themesource/, imported by exactly one `@import`/`@use`. */
  deep: DeepInput | undefined;
  /** An input that emits CSS of its own (in Studio Pro's map), under themesource/: an appended rule changes the compile. */
  emitting: string | undefined;
  /**
   * A themesource/ file imported ONLY by the entry: a rule appended to it is emitted exactly once, at
   * the top level of the stylesheet (a partial imported in several places would emit it several times).
   */
  topLevel: string | undefined;
  /** An input that is NOT in Studio Pro's map (it emits nothing itself), other than the entry: theme/web first. */
  unmapped: string | undefined;
  /** Any input but the entry, theme/web first (a touch that keeps its bytes). */
  touchable: string | undefined;
  /** Watched SCSS files the compile does not read (nothing imports them). */
  orphans: string[];
}

const lower = (s: string) => s.toLowerCase();
const canonical = (p: string): string => {
  try {
    return realpathSync.native(p);
  } catch {
    return resolve(p);
  }
};

export function themePicks(checkout: string): ThemePicks {
  const graph = themeInputGraph(checkout);
  const mapped = new Set(graph.mapped.map(lower));
  const spelled = new Map(graph.files.map((f) => [lower(f), f]));

  // Every import edge of the parsed graph: target → [{ from, url }].
  const incoming = new Map<string, Array<{ from: string; url: string }>>();
  for (const rel of graph.parsed) {
    if (/\.css$/i.test(rel)) continue;
    const abs = resolve(checkout, rel);
    let text: string;
    try {
      text = readFileSync(abs, "utf8");
    } catch {
      continue;
    }
    for (const ref of scssImports(text)) {
      const target = resolveScssUrl(dirname(abs), ref.url, ref.kind);
      if (!target) continue;
      const key = lower(toCheckoutRel(checkout, canonical(target)));
      incoming.set(key, [...(incoming.get(key) ?? []), { from: rel, url: ref.url }]);
    }
  }

  const deep = graph.parsed
    .filter((rel) => rel.startsWith("themesource/") && basename(rel).startsWith("_") && mapped.has(lower(rel)))
    .map((rel) => ({ rel, edges: incoming.get(lower(rel)) ?? [] }))
    .find((c) => c.edges.length === 1);

  const prefer = (list: string[]) =>
    [...list].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0))[0];
  const rank = (rel: string) => (rel.startsWith("theme/web/") ? (basename(rel) === "main.scss" ? 0 : 1) : rel.startsWith("themesource/") ? (basename(rel) === "main.scss" ? 2 : 3) : 4);

  const nonEntry = graph.files.filter((f) => f !== ENTRY && /\.scss$/i.test(f));
  const inputs = new Set(graph.files.map(lower));
  return {
    graph,
    deep: deep ? { rel: spelled.get(lower(deep.rel)) ?? deep.rel, from: deep.edges[0]!.from, url: deep.edges[0]!.url } : undefined,
    topLevel: graph.parsed.find((rel) => {
      const edges = incoming.get(lower(rel)) ?? [];
      return rel.startsWith("themesource/") && /\.scss$/i.test(rel) && edges.length === 1 && edges[0]!.from === ENTRY;
    }),
    emitting: graph.mapped.find((f) => f.startsWith("themesource/") && /\.scss$/i.test(f)),
    unmapped: prefer(nonEntry.filter((f) => !mapped.has(lower(f)))),
    touchable: prefer(nonEntry),
    orphans: listThemeScss(checkout)
      .map((f) => f.rel)
      .filter((rel) => !inputs.has(lower(rel))),
  };
}

export interface ColourRule {
  /** A class whose ONE rule in the compiled stylesheet is `.cls { color: … }`, and which nothing else in it names. */
  cls: string;
  /** The single theme input that spells the class, once, as `.cls { color: …; }`. */
  rel: string;
  /** That declaration in the SCSS source, exactly as written (`color: var(--x)`). */
  rule: RegExp;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");

/**
 * A rule the hot-swap test can edit and SEE: a class styled by exactly one compiled rule that sets
 * only its colour, written once in exactly one input. Changing that declaration's value is then
 * the one thing that can change an element's colour, so a probe element carrying the class shows
 * the edit or the pipeline is broken. First in the compiled stylesheet's order.
 */
export function pickColourRule(checkout: string): ColourRule | undefined {
  const css = readFileSync(resolve(checkout, ...STUDIO_PRO_COMPILED_CSS), "utf8");
  const graph = themeInputGraph(checkout);
  const texts = graph.files.filter((f) => /\.s[ac]ss$/i.test(f)).map((f) => [f, readFileSync(resolve(checkout, f), "utf8")] as const);
  for (const m of css.matchAll(/\n\.([a-z][\w-]*) \{\n {2}color: [^;\n]+;\n\}/g)) {
    const cls = m[1]!;
    const token = new RegExp(`\\.${escapeRe(cls)}(?![\\w-])`, "g");
    if ((css.match(token) ?? []).length !== 1) continue;
    const hits = texts.filter(([, t]) => (t.match(token) ?? []).length > 0);
    if (hits.length !== 1 || (hits[0]![1].match(token) ?? []).length !== 1) continue;
    const rule = new RegExp(`(\\.${escapeRe(cls)}\\s*\\{\\s*color:\\s*)([^;{}]+?)(\\s*;\\s*\\})`);
    if (!rule.test(hits[0]![1])) continue;
    return { cls, rel: hits[0]![0], rule };
  }
  return undefined;
}

export interface LocalFontFace {
  family: string;
  /** As FontFace reports it: the declared weight, or "normal". */
  weight: string;
  style: string;
  /** Checkout-relative file the face's only `src` url points at. */
  file: string;
}

/**
 * The @font-face rules of a compiled stylesheet whose single `src` is a file the checkout serves:
 * `./fonts/…` (deployment/web/fonts, beside the theme) or `/resources/…` (deployment/web/resources).
 */
export function localFontFaces(css: string): LocalFontFace[] {
  const out: LocalFontFace[] = [];
  for (const m of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const body = m[1]!;
    const family = /font-family:\s*["']?([^"';]+)["']?\s*;/.exec(body)?.[1];
    const urls = [...body.matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/g)].map((u) => u[1]!);
    if (!family || urls.length !== 1) continue;
    const url = urls[0]!.replace(/[?#].*$/, "");
    const file = url.startsWith("./fonts/") ? `deployment/web/fonts/${url.slice("./fonts/".length)}` : url.startsWith("/resources/") ? `deployment/web${url}` : undefined;
    if (!file) continue;
    out.push({
      family,
      weight: /font-weight:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "normal",
      style: /font-style:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "normal",
      file: decodeURIComponent(file),
    });
  }
  return out;
}

/**
 * The real checkout's stylesheet inputs edited (or deleted) since Studio Pro last compiled. A copy of
 * such a checkout is CHANGED already, so a case expecting an exact verdict or file list cannot run
 * on it until Josh saves + F5s in Studio Pro (or reverts): that case is NOT RUN, naming these files.
 */
export function editedSinceCompile(checkout: string): string[] {
  const ref = statSync(resolve(checkout, ...STUDIO_PRO_COMPILED_CSS)).mtimeMs;
  const g = themeInputGraph(checkout);
  return [...g.files.filter((rel) => statSync(resolve(checkout, rel)).mtimeMs > ref), ...g.deleted];
}

export const editedReason = (files: string[]) =>
  `the real checkout has stylesheet inputs edited since Studio Pro last compiled (${files.join(", ")}), so a fresh copy is CHANGED, not PASS: save + F5 in Studio Pro, or revert, then rerun`;
