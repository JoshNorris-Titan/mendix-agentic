/**
 * S9 — the mirrored pages render through the REAL runtime (<MirrorRuntime>, its Session, the gate
 * table and fixtures/data/sample.json), in jsdom. Suite test (SPB-172): split from Titan Time's and
 * WebCoQuote's test/S9/render.test.tsx. Loaded by ./render.test.tsx on a built app only.
 *
 * What it picks from this app, by property (the registry, src/pages/registry.ts → MIRRORED_PAGES, and
 * the sample data): the pages fixtures/data/sample.json covers (`pages.<page>`), each of their cases
 * (src/data/cases.ts) and every role.
 * 1. ZERO unresolved markers for every covered page as its default role (the shot `shot` takes and the
 *    reference picture is), in every case of the page. Whether EVERY role must also be clean (the roles
 *    that cannot open the page included, because `shot --all` shoots every role group) is an app's
 *    own rule, kept in its test/S9/render.test.tsx;
 * 2. the page case: an unknown `?case=` falls back to the default case with ONE marker naming the
 *    page's cases (a covered page that has cases), and a page with no cases marks any `?case=` (a
 *    covered page that has none). NOT RUN where the app has no such page;
 * 3. every widget that renders carries its compiled static classes (deployment/web/pages/<page>.js),
 *    on every mirrored page as the page's default role. On a covered page every compiled widget must
 *    render, unless a visibility expression hides it; a page with no sample data is held to the classes
 *    of what it does render (a widget inside a data container with no object is absent, which is
 *    right, but one that renders must carry its compiled classes).
 * Which content each page shows (the designer's view) is the app's own test.
 *
 * ENGINE_GAP (one, the engine's own, by widget property, SPB-141 M1): the compiler gives a check box
 * with label position "Default" and NO label the class `label-after` on its form group; the engine's
 * CheckBox writes it only for "AfterControl". That class is not required of a check box's form group
 * until the engine writes it (seen on Titan Time's Main.Project_Overview check boxes).
 */
import { afterEach, describe, expect, it } from "vitest";
import { casesFor, defaultRoleFor } from "../../../src/app/matrix.ts";
import { loadConfig } from "../../../src/config.ts";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import { findUnresolved } from "../../../src/data/unresolved.ts";
import { SAMPLE_DATA } from "../../../src/data/dataset.ts";
import { readCompiledFileIfAny } from "../../../src/expr/compiled-files.ts";
import { isCall } from "../../../src/expr/compiled.ts";
import { loadPage } from "../../../src/pages/pages.ts";
import { MIRRORED_PAGES } from "../../../src/pages/registry.ts";
import { render, type Rendered } from "../../golden/harness.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
/** The sample data's role defaults and page cases (what src/app/shot-core.ts → readRoleDefaults reads). */
const DATASET = SAMPLE_DATA as unknown as Parameters<typeof casesFor>[1];
const covered = (page: string): boolean => SAMPLE_DATA.pages?.[page] !== undefined;
const COVERED_PAGES = MIRRORED_PAGES.filter((p) => covered(p.name));
/** The page's default role (the sample data's), or undefined when that is not one of this app's user roles. */
const roleOf = (page: string): UserRole | undefined => {
  const r = defaultRoleFor(page, DATASET);
  return (USER_ROLES as readonly string[]).includes(r) ? r : undefined;
};
const notARole = (page: string) => `the sample data's default role for ${page}, ${defaultRoleFor(page, DATASET)}, is not one of this app's user roles (${USER_ROLES.join(", ")})`;

let mounted: Rendered | undefined;
afterEach(async () => {
  await mounted?.unmount();
  mounted = undefined;
  history.replaceState(null, "", "/");
  document.body.innerHTML = ""; // a popup portals its window and underlay into <body>
});

async function show(page: string, role: UserRole, pageCase?: string): Promise<void> {
  history.replaceState(null, "", `/?role=${role}${pageCase ? `&case=${pageCase}` : ""}`);
  const Page = await loadPage(page);
  mounted = await render(<Page />);
}

describe("zero unresolved markers — every page with sample data, as its default role, every case", () => {
  it("this app's sample data covers a mirrored page", (ctx) => {
    if (COVERED_PAGES.length === 0) return notHere(ctx, "fixtures/data/sample.json covers no mirrored page yet");
    expect(COVERED_PAGES.length).toBeGreaterThan(0);
  });
  for (const p of COVERED_PAGES) {
    const role = roleOf(p.name);
    for (const pageCase of [undefined, ...casesFor(p.name, DATASET)]) {
      it(`${p.name}${pageCase ? ` (case ${pageCase})` : ""} as ${role ?? defaultRoleFor(p.name, DATASET)}`, async (ctx) => {
        if (!role) return notHere(ctx, notARole(p.name));
        await show(p.name, role, pageCase);
        expect(findUnresolved(document)).toEqual([]);
      });
    }
  }
});

describe("page cases (src/data/cases.ts)", () => {
  const withCases = COVERED_PAGES.find((p) => roleOf(p.name) && casesFor(p.name, DATASET).length > 0);
  const withoutCases = COVERED_PAGES.find((p) => roleOf(p.name) && casesFor(p.name, DATASET).length === 0);

  it("an unknown ?case= falls back to the default case and shows ONE marker naming the page's cases", async (ctx) => {
    if (!withCases) return notHere(ctx, "no page the sample data covers (with a default role that is a user role) has cases");
    const cases = casesFor(withCases.name, DATASET);
    await show(withCases.name, roleOf(withCases.name)!, "bogus-suite-case");
    expect(findUnresolved(document).length).toBeGreaterThan(0);
    expect(document.body.textContent).toContain(`?case=bogus-suite-case is not a case of ${withCases.name} (its cases: ${cases.join(", ")}); showing the default case`);
    expect(document.querySelectorAll("[data-mirror-unresolved-entry]")).toHaveLength(1);
  });

  it("a page with no cases marks any ?case=", async (ctx) => {
    if (!withoutCases) return notHere(ctx, "no page the sample data covers (with a default role that is a user role) is without cases");
    await show(withoutCases.name, roleOf(withoutCases.name)!, "new");
    expect(document.body.textContent).toContain(`?case=new is not a case of ${withoutCases.name} (it has none)`);
  });
});

describe("every widget that renders carries its compiled static classes", () => {
  it("this app has a mirrored page", (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "this app has no mirrored page yet");
    expect(MIRRORED_PAGES.length).toBeGreaterThan(0);
  });
  for (const p of MIRRORED_PAGES) {
    it(`${p.name}`, async (ctx) => {
      const compiled = readCompiledFileIfAny(cfg.deploymentWeb, `pages/${p.name}.js`);
      if (!compiled) return notHere(ctx, `the build has no compiled ${p.name}`);
      const role = roleOf(p.name);
      if (!role) return notHere(ctx, notARole(p.name));
      await show(p.name, role);
      let checked = 0;
      for (const el of compiled.elements) {
        if (/\$(row|column)\d/.test(el.widgetId)) continue; // a layout grid's rows and columns have no mx-name
        const cls = el.props.class;
        const staticClasses = typeof cls === "string" ? cls : isCall(cls, "DynamicClassProperty") ? String((cls.arg as { staticClasses: string }).staticClasses) : undefined;
        if (!staticClasses || !staticClasses.startsWith("mx-name-")) continue;
        const name = staticClasses.split(" ")[0]!.replace(/^mx-name-/, "");
        // Inside the placeholder: the layout may have a widget of the same name.
        const dom = document.querySelector(`.mx-placeholder .mx-name-${name}`);
        // Absent is not checked: a widget with no object (in a list, a data view the sample data leaves
        // empty) or behind a visibility expression the sample data makes false is absent, rightly.
        if (dom === null) continue;
        for (const c of staticClasses.split(" ")) {
          if (c === "label-after" && el.widgetId.endsWith("$formGroup") && compiled.byId.get(el.widgetId.slice(0, -"$formGroup".length))?.component === "$CheckBox") continue; // ENGINE_GAP
          expect(dom.classList.contains(c), `${el.widgetId}: class ${c}`).toBe(true);
        }
        checked++;
      }
      if (checked === 0) return notHere(ctx, `nothing of ${p.name} renders as its default role with this app's sample data`);
    });
  }
});
