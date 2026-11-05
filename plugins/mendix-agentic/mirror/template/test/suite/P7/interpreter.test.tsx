/**
 * P7 — THE EQUIVALENCE PROOF: an interpreted page and a generated page are the same page.
 *
 * `src/pages/render.tsx` renders a mirrored page by walking the model JSON through
 * `translator/specs.ts`, instead of from a checked-in `.tsx` that `npm run seed:all` printed from
 * the same walk. This file is what says the two cannot disagree: every page that STILL HAS A
 * MODULE in `src/pages/` is rendered both ways, for every role, and wherever that module is still
 * the generator's own output the two DOMs must be identical character for character. (Which pages
 * those are is derived, not declared — see below.)
 *
 * It scopes itself: `import.meta.glob` over `src/pages/` finds the page modules that exist (the materialized
 * pages, if the app has any), and, so the proof is never vacuous, ALSO generates a module for every mirrored
 * page from its fixture (`seed(fixtures/model/<Page>.json)`, written under out/suite/P7/generated/, gitignored, and
 * imported from there). A generated module is verbatim seed output by construction, so it must match. The pages
 * with no module are covered by `npm run diff -- --reference`, which compares every page against its committed
 * baseline pixel for pixel.
 *
 * WHICH PAGES MUST MATCH IS DERIVED, NEVER DECLARED (2026-09-19). The rule is `seedCheckClass` —
 * the same classification `npm run seed:check`, `seed:all`'s clobber guard and `npm run sync`
 * share — and nothing else:
 *
 *   VERBATIM       the file is still `seed(fixtures/model/<Page>.json)` byte for byte, so the two
 *                  renderers are walking the same tree and MUST produce the same DOM. This is the
 *                  equivalence proof, and it is the whole of it: it says that deleting a verbatim
 *                  file loses nothing.
 *   anything else  EDITED (a Gate 2 Lane A edit, a hand-built page, a stub page) or VERBATIM+PROP
 *                  (a mirror-only prop). The file deliberately says something the model does not,
 *                  so the two are NOT required to agree — and are not required to differ either.
 *                  The page is still rendered both ways, so an interpreter that crashes on it is
 *                  still caught.
 *
 * This replaced a hand-maintained `interpreterMatches` boolean in `src/pages/materialized.ts` that
 * `npm run materialize` hard-coded to `true`. It was right when the file was written and wrong the
 * moment anyone edited it, so the FIRST Lane A edit turned `npm run check` red — with a message
 * that read as an interpreter bug and never named the flag. Deriving it means the same edit now
 * moves the page out of the must-match set by itself.
 *
 * WHY NOT DERIVE "MUST DIFFER" TOO, from the same classifier? Because the classifier answers a
 * question about SOURCE TEXT and the flag answered one about the DOM, and two pages prove they are
 * not the same question: a hand-written page can be EDITED — not seed output — and render exactly what the
 * model renders, because what was written by hand was that page. A bidirectional derivation would demand they DIFFER and go red on a clean tree. The
 * signal that direction used to carry — "the divergence is gone, this page can be dematerialized"
 * — is `npm run seed:check -- <Page>`, `npm run reconcile -- <Page>` and `npm run dematerialize`'s
 * own refusal, all of which read the file rather than a boolean somebody maintained.
 *
 * WHAT IS COMPARED: `document.body`'s HTML, which includes a popup page's portalled window and
 * underlay. It is a BYTE comparison, class order included — strictly stronger than `compareDom`,
 * which is used only to describe a failure — after canonicalizing the values that no two renders
 * of anything can share (below).
 *
 * THE CANONICALIZATION IS CALIBRATED, NOT ASSUMED. Each page's module is rendered TWICE and the
 * two must canonicalize to the same bytes. That is what proves the rules are exactly sufficient:
 * if one were missing, the module would not even match itself; and the three negative controls at
 * the bottom prove they are not so broad that they hide real content.
 *
 * Roles: every role in USER_ROLES, or the page's own default role with `MIRROR_P6_ROLES=default` (`npm run check`
 * sets it, `gate` and `nightly` do not — the same deferral P6 makes, for the same reason).
 *
 * Suite test (SPB-164): it runs in every app's mirror, on that app's pages. An app that mirrors no page yet has
 * nothing to render: NOT RUN. The "two different pages" control needs two mirrored pages.
 */
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { createElement } from "react";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { loadConfig } from "../../../src/config.ts";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import { SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { installDocumentWorld } from "../../../src/data/world.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import type { PageComponent } from "../../../src/pages/pages.ts";
import { seedCheckClass, seedCheckPage, SEED_CHECK_LABEL, type SeedCheckClass } from "../../../translator/cli.ts";
import { loadDesignDefinitions } from "../../../translator/design-defs.ts";
import { readPageTsxIndex } from "../../../translator/patch/pages.ts";
import { pageNames, seed } from "../../../translator/seed.ts";
import { compareDom } from "../../golden/compare.ts";
import type { Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";

const NO_PAGE = "the app mirrors no page yet (src/pages/registry.ts is empty)";

/**
 * The page renderers and the golden harness, loaded on first use: they read the checkout's compiled client (deployment/web/), which a
 * checkout Studio Pro never built does not have, so a static import would fail the whole file in an app that
 * has nothing to render yet.
 */
const loadPage = async (page: string): Promise<PageComponent> => (await import("../../../src/pages/pages.ts")).loadPage(page);
const pageFromModel = async (page: string, json: unknown): Promise<PageComponent> => (await import("../../../src/pages/render.tsx")).pageFromModel(page, json as never);

const MODULES = import.meta.glob<Record<string, unknown>>("../../../src/pages/*.tsx");
const MODELS = import.meta.glob<unknown>("../../../fixtures/model/*.json", { eager: true, import: "default" });

/** Does this build still hold a checked-in module for `page` (a materialized page)? */
function hasModule(page: string): boolean {
  const { component } = pageNames(page);
  return MODULES[`../../../src/pages/${component.replace(/Page$/, "")}.tsx`] !== undefined;
}

const model = (page: string): unknown => {
  const m = MODELS[`../../../fixtures/model/${page}.json`];
  if (m === undefined) throw new Error(`no fixtures/model/${page}.json`);
  return m;
};

/**
 * Is this page's file still `seed(fixtures/model/<Page>.json)`? Read from DISK, once per run, by
 * the one classifier every other command in the repo reports (`translator/cli.ts`). It is a file
 * read and a re-seed per materialized page, a fraction of a second each.
 */
const cfg = loadConfig();
const defs = loadDesignDefinitions(cfg.checkout);
const tsxIndex = readPageTsxIndex(cfg.uiRoot);
const classOf = (page: string): SeedCheckClass => seedCheckClass(seedCheckPage(cfg.uiRoot, page, defs, tsxIndex));

const defaultRoleOf = (page: string): UserRole => SAMPLE_DATA.pages[page]?.defaultRole ?? SAMPLE_DATA.defaultRole;
const DEFAULT_ROLE_ONLY = process.env.MIRROR_P6_ROLES === "default";
const rolesFor = (page: string): readonly UserRole[] => (DEFAULT_ROLE_ONLY ? [defaultRoleOf(page)] : USER_ROLES);

/**
 * A GENERATED module for every mirrored page: `seed(<fixture>)` printed as a page module under out/suite/P7/generated/,
 * one folder per test process, with imports pointing back at src/. This is what `npm run seed:all` would write into src/pages/, so the
 * interpreter is proved equal to it even while no page is materialized. Written at collection time (a few ms per page).
 */
// One folder per test process: a check and the background gate may run this file at the same time.
const GENERATED_ROOT = resolve(cfg.uiRoot, "out", "suite", "P7", "generated");
const GENERATED_DIR = resolve(GENERATED_ROOT, `run-${process.pid}`);
// Folders a killed run left behind (its process gone), and the older shared files, are cleared first.
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as { code?: string }).code === "EPERM"; } };
for (const n of (() => { try { return readdirSync(GENERATED_ROOT); } catch { return []; } })()) {
  const m = /^run-(\d+)$/.exec(n);
  if (!m ? n.endsWith(".tsx") : !alive(Number(m[1]))) rmSync(resolve(GENERATED_ROOT, n), { recursive: true, force: true });
}
function generate(page: string): string {
  mkdirSync(GENERATED_DIR, { recursive: true });
  const { component } = pageNames(page);
  const tsx = seed(model(page) as never, { page, importBase: "../../../../../src", source: `fixtures/model/${page}.json`, designDefinitions: defs }).tsx;
  const file = resolve(GENERATED_DIR, `${component.replace(/Page$/, "")}.tsx`);
  writeFileSync(file, tsx, "utf8");
  return file;
}
const generatedFiles = new Map(MIRRORED_PAGES.map((p) => [p.name, generate(p.name)] as const));
// This run's folder goes when the file is done, so runs don't pile up under out/.
afterAll(() => rmSync(GENERATED_DIR, { recursive: true, force: true }));
async function loadGenerated(page: string): Promise<PageComponent> {
  const mod = (await import(/* @vite-ignore */ generatedFiles.get(page)!)) as Record<string, PageComponent>;
  return mod[pageNames(page).component]!;
}

// ------------------------------------------------------------------------ canonicalization

/**
 * The values that differ between ANY two renders — of two different pages, and of the same page
 * twice. Every one is a per-mount counter or a `Math.random()` id inside real widget code, so
 * none of them can be reproduced and none of them is addressable by a stylesheet. The first three
 * are test/golden/compare.ts's N3, N4 and N5, where the reasoning is written out; the last three
 * were found by rendering each page twice and reading what moved.
 *
 * PRESENCE, POSITION and every REFERENCE are still compared exactly: each distinct value is
 * replaced by its order of first appearance, so a reference that points at a different element is
 * still a difference (proved in the controls).
 */
const CANON: ReadonlyArray<{ re: RegExp; tag: string; what: string }> = [
  {
    re: /<textarea tabindex="-1" aria-hidden="true" style="[^"]*">[^<]*<\/textarea>/g,
    tag: "autosizeClone",
    what: "TextArea's off-screen measuring clone (one per document, as react-textarea-autosize keeps it): its inline style is copied from whichever text area it measured LAST, so it depends on render order, not on the page (found on a page with two text areas)",
  },
  { re: /«r[0-9a-z]+»|:r[0-9a-z]+:|_r_[0-9a-z]+_/g, tag: "useId", what: "React useId, across React 18/19 builds (N3)" },
  { re: /([A-Za-z][A-Za-z0-9]*@[0-9]+)/g, tag: "mount", what: "a pluggable widget's `<Name>@<n>` mount counter — Data grid 2 (N4)" },
  { re: /toggle-password-button-(?:mirror-)?[0-9]+/g, tag: "togglePassword", what: "the Toggle show password button's id, from Math.random() in the real widget (N5)" },
  { re: /scrollcontainer_mirror_[0-9]+/g, tag: "scrollContainer", what: "the scroll container's data-scrollcontainer-id, counted per document (DIVERGENCES C11)" },
  { re: /downshift-[0-9]+-/g, tag: "downshift", what: "downshift's own instance counter, inside the Combobox widget" },
  { re: /datepicker_0\.[0-9]+/g, tag: "datepicker", what: "the date filter's popover id, from Math.random() in the real widget" },
  { re: /DateFilter[0-9]+-/g, tag: "dateFilter", what: "the date filter's label id counter" },
];

/** The canonical HTML on both sides around their first differing byte (the raw DOM diff can show only CANON noise). */
function canonicalContext(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  return `…${a.slice(Math.max(0, i - 160), i + 120)}… vs …${b.slice(Math.max(0, i - 160), i + 120)}…`;
}

/** Replaces each distinct unreproducible value by its order of first appearance. */
function canonicalHtml(html: string): string {
  const seen = new Map<string, string>();
  let out = html;
  for (const { re, tag } of CANON) {
    out = out.replace(re, (raw) => {
      let v = seen.get(raw);
      if (v === undefined) {
        v = `<${tag}#${seen.size + 1}>`;
        seen.set(raw, v);
      }
      return v;
    });
  }
  return out;
}

// ------------------------------------------------------------------------------------ rendering

let mounted: Rendered | undefined;

async function reset(): Promise<void> {
  await mounted?.unmount();
  mounted = undefined;
  installDocumentWorld(undefined);
  document.body.innerHTML = ""; // a popup portals its window and underlay into <body>
}

afterEach(async () => {
  await reset();
  history.replaceState(null, "", "/");
});

/** Renders one page component as one role; returns the whole document body's HTML and a copy of it. */
async function bodyOf(Page: PageComponent, role: UserRole): Promise<{ html: string; dom: HTMLElement }> {
  await reset();
  history.replaceState(null, "", `/?role=${role}`);
  const { render } = await import("../../golden/harness.ts");
  mounted = await render(createElement(Page));
  dropForeignStatus();
  return { html: canonicalHtml(document.body.innerHTML), dom: document.body.cloneNode(true) as HTMLElement };
}

/**
 * Downshift (inside the Combobox widget) keeps ONE screen-reader status element for the whole
 * document, appends it to `document.body`, writes "Selected value: X." into it and clears it again
 * on a 500 ms timer. It belongs to no page, it is invisible (clipped to 1px), and whether it holds
 * text at the moment of a snapshot depends on which page rendered before this one — which is why
 * two renders of the SAME module disagreed about it before this. Removed from both sides.
 */
function dropForeignStatus(): void {
  for (const el of document.querySelectorAll("#a11y-status-message")) el.remove();
}

/** A readable description of where two rendered bodies differ. */
function describeDifference(a: ParentNode, b: ParentNode): string {
  const diffs = compareDom(a, b).diffs;
  return diffs.length ? diffs.slice(0, 6).join("\n") : "(compareDom sees no structural difference: it is in class ORDER, or in something compareDom normalizes)";
}

// ---------------------------------------------------------------------------------------- tests

/** One row per module that gets compared: a materialized page's own file, and every page's generated module. */
interface Case {
  page: string;
  kind: "materialized" | "generated";
  cls: SeedCheckClass;
  load: () => Promise<PageComponent>;
}
const cases: Case[] = [
  ...MIRRORED_PAGES.filter((p) => hasModule(p.name)).map((p): Case => ({ page: p.name, kind: "materialized", cls: classOf(p.name), load: () => loadPage(p.name) })),
  ...MIRRORED_PAGES.map((p): Case => ({ page: p.name, kind: "generated", cls: "verbatim", load: () => loadGenerated(p.name) })),
];
const verbatim = cases.filter((c) => c.cls === "verbatim").length;
const shape =
  `${cases.length} module(s) over ${MIRRORED_PAGES.length} page(s), ${verbatim} of them verbatim seed output and so compared, ` +
  `${DEFAULT_ROLE_ONLY ? "default role only" : "every role"}`;

describe(`the interpreter renders exactly what the generated module renders (${shape})`, () => {
  for (const c of cases) {
    const p = { name: c.page };
    const cls = c.cls;
    // VERBATIM only. Everything else is a file that says something the model does not, so it is
    // rendered both ways and compared to nothing. See the header for why "must DIFFER" is not
    // derived from the same classifier.
    const mustMatch = cls === "verbatim";
    it(`${p.name} (${c.kind} module) — ${SEED_CHECK_LABEL[cls]}${mustMatch ? ": the interpreter must render it identically" : ": the file is not seed output, so the two need not agree"}`, { timeout: 180_000 }, async (ctx) => {
      let calibrated = false;
      for (const role of rolesFor(p.name)) {
        let a: Awaited<ReturnType<typeof bodyOf>>;
        try {
          a = await bodyOf(await c.load(), role);
        } catch (err) {
          // The engine REFUSES a construct whose compiled form nobody has verified (`… is not verified`, thrown by
          // the shared components). Then there is nothing to compare: the interpreter must refuse it the same way,
          // and the page is left out as an engine gap, never passed.
          const msg = (err as Error).message;
          if (!/ is not verified$/.test(msg)) throw err;
          await expect(bodyOf(await pageFromModel(p.name, model(p.name)), role), "the interpreter must refuse what the module refuses").rejects.toThrow(msg);
          return notHere(ctx, `the engine refuses to render ${p.name} as ${role}: ${msg}`);
        }
        if (!calibrated) {
          // THE CALIBRATION: the same module, rendered again, must canonicalize to the same bytes.
          // Without this the comparison below could pass by canonicalizing away a real difference,
          // or fail on a value nothing can reproduce. Once per page — it is not role-dependent.
          const again = await bodyOf(await c.load(), role);
          if (a.html !== again.html) {
            expect.fail(
              `${p.name} as ${role}: the MODULE does not render the same bytes twice, so this file's canonicalization is missing a rule.\n` +
                `Add it to CANON with the reason. First difference:\n${describeDifference(a.dom, again.dom)}\n` +
                `Canonical, around the first differing byte: ${canonicalContext(a.html, again.html)}`,
            );
          }
          calibrated = true;
        }
        const b = await bodyOf(await pageFromModel(p.name, model(p.name)), role);
        expect(b.html.length, `${p.name} as ${role}: the interpreter rendered nothing`).toBeGreaterThan(0);
        if (mustMatch && a.html !== b.html) {
          expect.fail(
            [
              `${p.name} as ${role}: the INTERPRETER and the ${c.kind} module render different HTML.`,
              ``,
              `WHAT THIS IS. The module is \`seed(fixtures/model/${p.name}.json)\`: the two renderers are walking the SAME`,
              `translator/specs.ts tree, so they cannot legitimately disagree: this is a difference between the renderers,`,
              `not a page edit.`,
              ``,
              `WHAT TO DO.`,
              `  • If you are editing a materialized page (Gate 2 Lane A) and expected this to pass: the edit is not on disk yet.`,
              `    An edited file classifies EDITED and this assertion does not apply to it — save and re-run.`,
              `  • Otherwise this is a real bug in src/pages/render.tsx or translator/specs.ts. Fix it there; do NOT`,
              `    materialize the page to paper over it, and do not add a tolerance to the comparison.`,
              `  • If the difference is a value no two renders can share, it belongs in CANON above, with its reason.`,
              ``,
              `First difference:`,
              describeDifference(a.dom, b.dom),
            ].join("\n"),
          );
        }
      }
    });
  }

  it("every mirrored page has a readable model JSON, and the sweep is not vacuous", (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, NO_PAGE);
    for (const p of MIRRORED_PAGES) expect(model(p.name), p.name).toBeDefined();
    expect(cases.length, "no module at all — the sweep would be vacuous").toBeGreaterThan(0);
    expect(cases.filter((c) => c.cls === "verbatim").length, "nothing is compared").toBeGreaterThan(0);
  });
});

/**
 * THE CONTROLS. The comparison above is worthless unless it can fail, and the canonicalization is
 * worthless if it hides a real difference. Both are proved here rather than assumed.
 */
describe("the comparison can fail", () => {
  it("two DIFFERENT pages do not compare equal", async (ctx) => {
    // The first mirrored page's generated module against the last mirrored page through the interpreter.
    if (MIRRORED_PAGES.length < 2) return notHere(ctx, "the app mirrors fewer than two pages");
    const x = MIRRORED_PAGES[0]!.name;
    const y = MIRRORED_PAGES[MIRRORED_PAGES.length - 1]!.name;
    expect(x).not.toBe(y);
    const a = (await bodyOf(await loadGenerated(x), defaultRoleOf(x))).html;
    const b = (await bodyOf(await pageFromModel(y, model(y)), defaultRoleOf(y))).html;
    expect(a).not.toBe(b);
  });

  it("a one-character change in the rendered HTML is caught", async (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, NO_PAGE);
    const page = MIRRORED_PAGES[0]!.name;
    const html = (await bodyOf(await loadGenerated(page), defaultRoleOf(page))).html;
    expect(html.length).toBeGreaterThan(0);
    expect(html).not.toBe(html.replace("<", "<x"));
  });

  it("canonicalization keeps the reference PATTERN: a label pointing at another input is still a difference", () => {
    // Same tokens, same order of first appearance -> the same canonical form. That is intended.
    expect(canonicalHtml('id=":r1:" for=":r2:"')).toBe('id="<useId#1>" for="<useId#2>"');
    // A reference that points somewhere else is NOT canonicalized away.
    expect(canonicalHtml('id=":r1:" for=":r2:"')).not.toBe(canonicalHtml('id=":r1:" for=":r1:"'));
    expect(canonicalHtml('a="x@3" b="x@4"')).not.toBe(canonicalHtml('a="x@4" b="x@4"'));
    expect(canonicalHtml('a="scrollcontainer_mirror_7" b="scrollcontainer_mirror_8"')).not.toBe(canonicalHtml('a="scrollcontainer_mirror_7" b="scrollcontainer_mirror_7"'));
    // The rules apply in CANON order, so the numbering follows that order, not the string's.
    expect(canonicalHtml('a="datepicker_0.5" b="downshift-3-menu" c="DateFilter9-label"')).toBe('a="<datepicker#2>" b="<downshift#1>menu" c="<dateFilter#3>label"');
    // Content is untouched.
    expect(canonicalHtml("<div class=\"a b\">Some text</div>")).toBe("<div class=\"a b\">Some text</div>");
  });
});
