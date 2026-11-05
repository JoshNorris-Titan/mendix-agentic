// @vitest-environment node
/**
 * S5 — `blast` (src/app/blast.ts): the compiled-CSS rule diff, token following (on :root, on
 * classes, inside @media — per scope), class extraction from compiled pages, reach through
 * page-level and runtime classes (:is/:where/:has optional), the file argument's canonical form;
 * file mode in a TEMPORARY COPY; and selector mode on the real checkout (read-only: the compile
 * writes to ui/.cache only).
 *
 * The suite's copy (SPB-164): the unit cases use synthetic names (Sample.*); the cases on the checkout
 * pick their file, classes and pages from this app's theme and compiled pages, never by name.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import selectorParser from "postcss-selector-parser";
import { afterAll, describe, expect, it } from "vitest";
import {
  blastFile,
  blastSelector,
  changedRules,
  classesInSource,
  compareCompiles,
  flattenCss,
  formatBlast,
  indexCompiledSources,
  reachOfSelectorList,
  requiredClasses,
  resolveScssArg,
  rootValues,
  rulesUsing,
  tokenClosure,
  tokenScopes,
  type SourceIndex,
} from "../../../src/app/blast.ts";
import { configFor, copyCheckout, readInCopy, removeCopy, writeInCopy } from "../../../src/app/checkout-copy.ts";
import { runBlast } from "../../../src/app/cli.ts";
import { readAtHead, readHead } from "../../../src/app/provenance.ts";
import { loadConfig } from "../../../src/config.ts";
import { checkCompiledOutput } from "../../../src/expr/compiled-files.ts";
import { themePicks } from "../S1/theme-picks.ts";
import { notHere } from "../support/not-here.ts";
import { carriers, pageLevelClasses } from "./picks.ts";

describe("compiled-CSS rule diff", () => {
  const BEFORE = `:root { --a: 1px; --b: red; }
:root { --a: 1px; --c: blue; }
.card { padding: 12px !important; }
@media (max-width: 767px) { .card { margin: 0; } }
.x { color: var(--b); }
.y { --d: var(--c); }
.z { border-color: var(--d); }`;

  it("a duplicate block removed is ONE removed rule (multiset), a changed declaration one modified rule", () => {
    const after = BEFORE.replace(":root { --a: 1px; --b: red; }\n", "").replace("12px", "13px");
    const changed = changedRules(flattenCss(BEFORE), flattenCss(after));
    expect(changed.map((c) => [c.kind, c.selector, c.before.map((d) => `${d.prop}:${d.value}`), c.after.map((d) => `${d.prop}:${d.value}`)])).toEqual([
      ["removed", ":root", ["--a:1px", "--b:red"], []],
      ["modified", ".card", ["padding:12px"], ["padding:13px"]],
    ]);
  });

  it("at-rule context is part of a rule's identity", () => {
    const after = BEFORE.replace("margin: 0", "margin: 1px");
    const changed = changedRules(flattenCss(BEFORE), flattenCss(after));
    expect(changed).toHaveLength(1);
    expect(changed[0]).toMatchObject({ kind: "modified", context: "@media (max-width: 767px)", selector: ".card" });
  });

  it("tokens: effective :root values, the closure of tokens defined from them, the rules that use them", () => {
    const rules = flattenCss(BEFORE);
    expect(rootValues(rules)).toEqual(new Map([["--a", "1px"], ["--b", "red"], ["--c", "blue"]]));
    const closure = tokenClosure(["--c"], rules);
    expect([...closure].sort()).toEqual(["--c", "--d"]);
    expect(rulesUsing(closure, rules).map((r) => r.selector)).toEqual([".z"]);
    expect(rulesUsing(new Set(["--b"]), rules).map((r) => r.selector)).toEqual([".x"]);
  });
});

describe("classes in compiled pages, and reach", () => {
  it("reads class props, button classes, static classes and the literals of dynamic-class expressions", () => {
    const src = `<$Container class={"mx-name-a tt-stack tt-page"} />
<$ActionButton class={"mx-name-b"} buttonClass={"btn-primary"} />
<$Text class={DynamicClassProperty({
    "staticClasses": "mx-name-c",
    "dynamicClasses": { "expr": { "type": "conditional", "then": { "type": "literal", "value": "status-badge badge-draft" }, "else": { "type": "literal", "value": "" } } }
})} />`;
    expect([...classesInSource(src)].sort()).toEqual(["badge-draft", "btn-primary", "mx-name-a", "mx-name-b", "mx-name-c", "status-badge", "tt-page", "tt-stack"]);
  });

  const index: SourceIndex = {
    pages: new Map([
      ["Sample.A", new Set(["cardhover", "card15pxpad"])],
      ["Sample.B", new Set(["cardhover"])],
      ["Sample.P", new Set<string>()],
    ]),
    components: new Map([
      ["Sample.A", new Set(["$Container", "(content)"])],
      ["Sample.B", new Set(["$FormGroup", "$TextBox", "(content)"])],
      ["Sample.P", new Set(["$FormGroup", "(popup)"])],
    ]),
    layoutOf: new Map(),
    layouts: new Map(),
    all: new Set(["cardhover", "card15pxpad"]),
  };

  it("page-level classes must all be carried; classes inside :not() are not required", () => {
    expect(reachOfSelectorList(".cardhover.card15pxpad:hover h3, .cardhover:not(.card15pxpad)", index).map((p) => [p.part, p.pages])).toEqual([
      [".cardhover.card15pxpad:hover h3", ["Sample.A"]],
      [".cardhover:not(.card15pxpad)", ["Sample.A", "Sample.B"]],
    ]);
  });

  it("runtime classes reach the pages that render their widget; element-only selectors are not attributable", () => {
    expect(reachOfSelectorList(".form-group .control-label", index)[0]).toMatchObject({ runtime: ["form-group", "control-label"], pages: ["Sample.B", "Sample.P"] });
    expect(reachOfSelectorList(".mx-window-body .form-group", index)[0]!.pages).toEqual(["Sample.P"]);
    expect(reachOfSelectorList("body, :root", index).map((p) => p.pages)).toEqual([null, null]);
  });
});

describe("tokens declared outside a top-level :root (L1) and selector lists with :is() (L2)", () => {
  const index: SourceIndex = {
    pages: new Map([
      ["Sample.Row", new Set(["tt-row", "card"])],
      ["Sample.Card", new Set(["card"])],
      ["Sample.None", new Set(["other"])],
    ]),
    components: new Map([
      ["Sample.Row", new Set(["(content)"])],
      ["Sample.Card", new Set(["(content)"])],
      ["Sample.None", new Set(["(content)"])],
    ]),
    layoutOf: new Map(),
    layouts: new Map(),
    all: new Set(["tt-row", "tt-stack", "card", "other"]),
  };
  const META = { target: "x.scss", checkout: "C:/fake", baseline: null, compile: { currentMs: 0, sass: "dart.exe" } };
  const canChange = (r: ReturnType<typeof compareCompiles>) => r.pages.filter((p) => p.via.includes("rule") || p.via.includes("token-changed")).map((p) => p.page);

  it("a token declared on a class list: its changed value is followed to the rules using it (not '0 pages')", () => {
    const before = `:root { --tt-gap: 16px; }
.tt-row, .tt-stack, .tt-grid { --tt-gap-x: var(--tt-gap); }
.tt-row > * { margin-left: var(--tt-gap-x); }`;
    const after = before.replace("--tt-gap-x: var(--tt-gap)", "--tt-gap-x: 40px");
    const r = compareCompiles(before, after, index, META);
    expect(r.tokens).toHaveLength(1);
    const t = r.tokens[0]!;
    expect([t.name, t.effect, t.before, t.after]).toEqual(["--tt-gap-x", "changed", null, null]);
    expect(t.scopes.map((s) => [s.selector, s.before, s.after])).toEqual([
      [".tt-row", "var(--tt-gap)", "40px"],
      [".tt-stack", "var(--tt-gap)", "40px"],
      [".tt-grid", "var(--tt-gap)", "40px"],
    ]);
    expect(canChange(r)).toEqual(["Sample.Row"]);
    const text = formatBlast(r).join("\n");
    expect(text).not.toContain("another :root");
    expect(text).toContain("CHANGED   --tt-gap-x  in 3 of the 3 scope(s) declaring it");
    expect(text).toContain(".tt-row: var(--tt-gap) → 40px");
    expect(text).toMatch(/pages whose computed styles can change .*: 1\n {2}Sample.Row/);
  });

  it("a token declared inside @media: a changed value there is a change", () => {
    const before = `:root { --pad: 4px; }
@media (max-width: 767px) { :root { --pad: 8px; } }
.card { padding: var(--pad); }`;
    const r = compareCompiles(before, before.replace("--pad: 8px", "--pad: 12px"), index, META);
    const t = r.tokens[0]!;
    expect([t.name, t.effect, t.before, t.after]).toEqual(["--pad", "changed", "4px", "4px"]);
    expect(t.scopes).toEqual([{ context: "@media (max-width: 767px)", selector: ":root", before: "8px", after: "12px" }]);
    expect(canChange(r)).toEqual(["Sample.Card", "Sample.Row"]);
    expect(formatBlast(r).join("\n")).toContain(":root [@media (max-width: 767px)]: 8px → 12px");
  });

  it("a deleted duplicate on a class changes nothing, and says so without claiming a :root", () => {
    const before = `.tt-row { --tt-gap-x: 8px; }
.tt-row { --tt-gap-x: 8px; }
.tt-row > * { margin-left: var(--tt-gap-x); }`;
    const r = compareCompiles(before, before.replace(".tt-row { --tt-gap-x: 8px; }\n", ""), index, META);
    expect(r.changed.map((c) => c.kind)).toEqual(["removed"]);
    expect(r.tokens.map((t) => [t.name, t.effect, t.scopes])).toEqual([["--tt-gap-x", "unchanged", []]]);
    expect(canChange(r)).toEqual([]);
    const text = formatBlast(r).join("\n");
    expect(text).not.toContain(":root");
    expect(text).toContain("unchanged (1) — every selector that declares each still gives it the same value");
  });

  // An edit to a :root token that a LATER :root block overrides (Atlas's default theme value under
  // an app theme's own) changes no effective value: reported as not changed, reaching no page.
  it("a :root token shadowed by a later :root: editing the earlier value is not a change, and reaches no page through the token", () => {
    const before = `:root { --detail: var(--brand-700); }
:root { --detail: #696e70; }
.card { color: var(--detail); }`;
    const r = compareCompiles(before, before.replace("--detail: var(--brand-700)", "--detail: #ff0000"), index, META);
    const t = r.tokens.find((x) => x.name === "--detail");
    if (t) expect(t.effect).not.toBe("changed");
    expect(r.pages.filter((p) => p.via.includes("token-changed")).map((p) => p.page)).toEqual([]);
  });

  it("an !important declaration wins its scope; a token removed from a class scope is 'removed'", () => {
    const before = `.card { --c: red !important; } .card { --c: blue; } .card > b { color: var(--c); }`;
    expect([...tokenScopes(flattenCss(before)).get("--c")!.values()].map((x) => [x.selector, x.value])).toEqual([[".card", "red"]]);
    const r = compareCompiles(before, before.replace(".card { --c: red !important; } .card { --c: blue; }", ""), index, META);
    expect(r.tokens[0]).toMatchObject({ name: "--c", effect: "removed", scopes: [{ selector: ".card", before: "red", after: null }] });
  });

  it("selector lists are split by the parser, never on ', ' (:is(.a, .b) stays one selector)", () => {
    const rules = flattenCss(`:is(.a, .b) .c, .d { --t: 1px; color: red; }`);
    expect(rules[0]!.selectors).toEqual([":is(.a, .b) .c", ".d"]);
    expect([...tokenScopes(rules).get("--t")!.values()].map((s) => s.selector)).toEqual([":is(.a, .b) .c", ".d"]);
  });

  it("classes inside :is / :where / :has are optional; outside them, required", () => {
    const parts = (sel: string) => selectorParser().astSync(sel).nodes.map((n) => requiredClasses(n));
    expect(parts(":is(.card, .zzz) .tt-row")).toEqual([["tt-row"]]);
    expect(parts(".card:where(.x, .y) > .tt-row:has(.other)")).toEqual([["card", "tt-row"]]);
    expect(reachOfSelectorList(":is(.tt-row, .tt-stack) .card", index).map((p) => [p.part, p.pages])).toEqual([[":is(.tt-row, .tt-stack) .card", ["Sample.Row", "Sample.Card"]]]);
    expect(reachOfSelectorList(".card:has(.tt-row)", index)[0]!.pages).toEqual(["Sample.Row", "Sample.Card"]);
  });
});


/** What the checkout cases below use, picked from this app (read-only). */
const REAL = loadConfig({ env: {} });
const THEME = themePicks(REAL.realCheckout);

describe("blast file mode in a temporary copy: a token declared on a class list (the L1 reproduction)", () => {
  let copy: string | undefined;
  let against: string | undefined;
  afterAll(() => {
    removeCopy(copy);
    if (against) rmSync(against, { recursive: true, force: true });
  });

  // L1: a token declared on a class list (not :root) whose value changed was reported as reaching
  // "0 pages". The probe declares one on two classes this app's compiled pages carry, uses it from
  // a rule on the first, and changes its value: every page carrying that class can change.
  it("changing a token declared on page classes reaches exactly the pages carrying the class that uses it", async (ctx) => {
    // a file only the entry imports, so the probe's rules are emitted once, at the top level
    const rel = THEME.topLevel;
    if (!rel) return notHere(ctx, "this app's theme has no themesource/ file that only the entry imports");
    const missing = checkCompiledOutput(resolve(REAL.checkout, "deployment", "web"));
    if (missing.length > 0) return notHere(ctx, `this app's checkout has no complete build output (${missing.join("; ")})`);
    const index = indexCompiledSources(REAL.checkout);
    // `using`: the page class most pages carry; `other`: a second class carried only by pages that
    // carry `using` too, so the declaring rule's own reach adds no page the token's does not.
    const classes = pageLevelClasses(index);
    const using = classes[0];
    const carrying = using ? carriers(index, using) : [];
    const other = classes.find((c) => c !== using && carriers(index, c).every((p) => carrying.includes(p)));
    if (!using || !other) return notHere(ctx, "this app's compiled pages carry no two page-level classes where one's pages include the other's");

    copy = copyCheckout("s5-blast");
    const original = readInCopy(copy, rel);
    const probe = (value: string) =>
      `${original}\n.${using}, .${other} { --mirror-s5-gap: ${value}; }\n.${using} > * { margin-left: var(--mirror-s5-gap); }\n`;
    writeInCopy(copy, rel, probe("40px"));
    against = mkdtempSync(resolve(tmpdir(), "mirror-s5-against-"));
    const baselineFile = resolve(against, rel.slice(rel.lastIndexOf("/") + 1));
    writeFileSync(baselineFile, probe("var(--mirror-s5-base, 16px)"));

    const r = await blastFile(configFor(copy), rel, { against: baselineFile });
    const t = r.tokens.find((x) => x.name === "--mirror-s5-gap")!;
    expect(t, "the token is followed").toBeTruthy();
    expect(t.effect).toBe("changed");
    expect(t.scopes.map((s) => s.selector).sort()).toEqual([`.${other}`, `.${using}`].sort());
    const changing = r.pages.filter((p) => p.via.includes("rule") || p.via.includes("token-changed")).map((p) => p.page);
    const usingToken = r.pages.filter((p) => p.via.includes("token")).map((p) => p.page);
    // every page that uses the token can change — the finding was "0 pages"
    expect(changing.length).toBeGreaterThan(0);
    expect(changing.sort()).toEqual(carrying);
    expect(changing.sort()).toEqual(usingToken.sort());
    expect(formatBlast(r).join("\n")).not.toContain("another :root");
  }, 180_000);
});

describe("the file argument is canonicalised and must be a theme SCSS source (L9)", () => {
  const cfg = loadConfig({ env: {} });
  /** Inputs to spell wrongly: one under themesource/, one under theme/web/. */
  const deep = THEME.emitting;
  const flat = THEME.graph.files.find((f) => f.startsWith("theme/web/") && f.endsWith(".scss"));

  it("a wrongly-cased path resolves to the on-disk case (git lookups are case-sensitive)", (ctx) => {
    if (!deep || !flat) return notHere(ctx, "this app's theme lacks an input under themesource/ or theme/web/");
    expect(resolveScssArg(cfg, deep.toUpperCase())).toBe(deep);
    expect(resolveScssArg(cfg, resolve(cfg.checkout, ...flat.split("/")).toUpperCase())).toBe(flat);
  });

  it("…and git finds the canonical name at HEAD (read-only)", (ctx) => {
    if (readHead(cfg.checkout).sha === null) return notHere(ctx, "this app's checkout is not a git work tree of its own");
    // an input committed at HEAD under its on-disk name
    const tracked = [deep, flat, ...THEME.graph.files].find((rel) => rel && rel.endsWith(".scss") && readAtHead(cfg.checkout, rel) !== null);
    if (!tracked) return notHere(ctx, "no theme input of this app is committed at HEAD");
    expect(readAtHead(cfg.checkout, resolveScssArg(cfg, tracked.toUpperCase())!)).not.toBeNull();
  });

  it("a file outside the SCSS roots is refused with a readable error, not a raw ENOENT (CLI exit 2)", async (ctx) => {
    // a file of the checkout that is not theme SCSS: the build's widgets.css, else Studio Pro's compiled theme
    const outside = ["deployment/web/dist/widgets.css", "theme-cache/web/theme.compiled.css"].find((rel) => existsSync(resolve(cfg.checkout, rel)));
    if (!outside) return notHere(ctx, "this app's checkout has neither deployment/web/dist/widgets.css nor theme-cache/web/theme.compiled.css");
    expect(() => resolveScssArg(cfg, outside)).toThrow(/is not one of the theme's SCSS sources/);
    const err: string[] = [];
    expect(await runBlast([outside], { log: () => undefined, error: (l) => err.push(l) })).toBe(2);
    expect(err.join("\n")).toMatch(/^blast: .*not one of the theme's SCSS sources/);
    expect(err.join("\n")).not.toMatch(/ENOENT/);
    expect(resolveScssArg(cfg, ".sample-class")).toBeUndefined(); // a selector, not a file
  });
});

describe("blast selector mode on the real checkout (read-only)", () => {
  // A class with a rule of its own in the compiled stylesheet (selector exactly `.cls`, no token
  // declared by any rule naming it), carried by some compiled pages and not by others: blast must
  // name exactly the pages that carry it.
  it("a page class reaches exactly the pages carrying it — and not the others", async (ctx) => {
    const cfg = loadConfig();
    const missing = checkCompiledOutput(resolve(cfg.checkout, "deployment", "web"));
    if (missing.length > 0) return notHere(ctx, `this app's checkout has no complete build output (${missing.join("; ")})`);
    const index = indexCompiledSources(cfg.checkout);
    const rules = flattenCss(readFileSync(resolve(cfg.realCheckout, "theme-cache", "web", "theme.compiled.css"), "utf8"));
    const total = index.pages.size;
    const cls = pageLevelClasses(index).find((c) => {
      const n = carriers(index, c).length;
      if (n === 0 || n === total) return false;
      const token = new RegExp(`\\.${c.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&")}(?![\\w-])`);
      const naming = rules.filter((r) => !r.selector.startsWith("@") && r.selectors.some((s) => token.test(s)));
      return naming.some((r) => r.selectors.includes(`.${c}`)) && naming.every((r) => r.decls.every((d) => !d.prop.startsWith("--")));
    });
    if (!cls) return notHere(ctx, "no class of this app's compiled stylesheet has its own rule and is carried by some compiled pages but not all");
    const carrying = carriers(index, cls);

    const report = await blastSelector(cfg, `.${cls}`);
    expect(report.matched.some((r) => r.selectors.includes(`.${cls}`)), "a matched rule is the class's own").toBe(true);
    const pages = report.pages.map((p) => p.page).sort();
    expect(pages).toEqual(carrying);
    const notCarrying = [...index.pages.keys()].find((p) => !carrying.includes(p))!;
    expect(pages).not.toContain(notCarrying);
    expect(report.searched.pages).toBe(index.pages.size);
  }, 60_000);
});
