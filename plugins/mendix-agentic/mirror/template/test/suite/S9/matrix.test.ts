// @vitest-environment node
/**
 * S9 — `shot`'s plan: the role groups `--all` shoots reflect the gate table, the default shot is the
 * page's default role at 1280 in the default case, and the page case (src/data/cases.ts) is a shot
 * axis. Suite test (SPB-172): split from Titan Time's test/S9/matrix.test.ts.
 *
 * What it picks from this app, by property: every mirrored page (src/pages/registry.ts) for the
 * role-group and plan rules; for the case axis, the first page whose sample data gives it cases and
 * the first that has none. NOT RUN where the app has no mirrored page, no gate table
 * (fixtures/data/gates.json, written by `npm run generate`), or no such page. Which groups, default
 * role and cases a given page has are the app's facts (its own test/S9/matrix.test.ts).
 */
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { runShot } from "../../../src/app/cli.ts";
import { casesFor, defaultRoleFor, gatesForPage, roleGroups, WIDTHS } from "../../../src/app/matrix.ts";
import { planShots, readGateTable, readRoleDefaults, shotBaseName } from "../../../src/app/shot-core.ts";
import { loadConfig } from "../../../src/config.ts";
import { USER_ROLES, type UserRole } from "../../../src/context.ts";
import { RESPONSIVE_MENU } from "../../../src/layouts/navigation.ts";
import { MIRRORED_PAGES, pageDocumentPath } from "../../../src/pages/registry.ts";
import { notHere } from "../support/not-here.ts";

const cfg = loadConfig();
const GATES = resolve(cfg.uiRoot, "fixtures", "data", "gates.json");
const NO_TABLE = existsSync(GATES) ? undefined : "this app has no gate table (fixtures/data/gates.json): run `npm run generate`";
const TABLE = NO_TABLE ? undefined : readGateTable(cfg);
const DATASET = readRoleDefaults(cfg);

describe("role groups (`shot --all`) — from the gate table", () => {
  it("this app has a mirrored page", (ctx) => {
    if (MIRRORED_PAGES.length === 0) return notHere(ctx, "this app has no mirrored page yet");
    expect(MIRRORED_PAGES.length).toBeGreaterThan(0);
  });

  for (const entry of MIRRORED_PAGES) {
    it(`${entry.name}: the groups partition the roles; inside a group every gate agrees; between groups the view differs`, (ctx) => {
      if (!TABLE) return notHere(ctx, NO_TABLE!);
      const groups = roleGroups(entry, TABLE, DATASET);
      expect(groups.flatMap((g) => g.roles).sort()).toEqual([...USER_ROLES].sort());
      const ids = gatesForPage(entry, TABLE);
      const view = (role: UserRole) =>
        JSON.stringify({
          gates: ids.map((id) => TABLE.gates[id]!.roles.includes(role)),
          menu: entry.menu ? RESPONSIVE_MENU.map((m) => !m.action?.allowedRoles || m.action.allowedRoles.includes(role)) : [],
        });
      for (const g of groups) for (const r of g.roles) expect(view(r), `${r} sees what ${g.representative} sees`).toBe(view(g.representative));
      expect(new Set(groups.map((g) => view(g.representative))).size).toBe(groups.length);
      // the page's own gates are among what is compared
      expect(ids.filter((id) => id.startsWith(`p.${entry.name}.`)).length).toBe(Object.keys(TABLE.gates).filter((id) => id.startsWith(`p.${entry.name}.`)).length);
      // the group holding the page's default role is shot as that role
      const preferred = defaultRoleFor(entry.name, DATASET);
      for (const g of groups) if (g.roles.includes(preferred)) expect(g.representative).toBe(preferred);
    });

    it(`${entry.name}: the default shot is its default role at 1280, the default case; --all = widths × role groups × cases, each named once`, (ctx) => {
      if (!TABLE) return notHere(ctx, NO_TABLE!);
      expect(planShots(entry, {}, TABLE, DATASET).map((s) => [s.width, s.role, s.case])).toEqual([[1280, defaultRoleFor(entry.name, DATASET), undefined]]);
      const groups = roleGroups(entry, TABLE, DATASET);
      const cases = casesFor(entry.name, DATASET);
      const all = planShots(entry, { all: true }, TABLE, DATASET);
      expect(all).toHaveLength(WIDTHS.length * groups.length * (1 + cases.length));
      expect(new Set(all.map((s) => shotBaseName(entry.name, s.width, s.role, s.case))).size).toBe(all.length);
    });
  }
});

describe("the page case as a shot axis", () => {
  const withCases = MIRRORED_PAGES.find((p) => casesFor(p.name, DATASET).length > 0);
  const withoutCases = MIRRORED_PAGES.find((p) => casesFor(p.name, DATASET).length === 0);

  it("--case <c>: one shot, named @<c>, loading ?case=<c>", (ctx) => {
    if (!TABLE) return notHere(ctx, NO_TABLE!);
    if (!withCases) return notHere(ctx, "no mirrored page has cases in this app's sample data");
    const c = casesFor(withCases.name, DATASET)[0]!;
    const role = defaultRoleFor(withCases.name, DATASET);
    const [s, ...rest] = planShots(withCases, { case: c }, TABLE, DATASET);
    expect(rest).toEqual([]);
    expect([s!.role, s!.width, s!.case]).toEqual([role, 1280, c]);
    expect(shotBaseName(withCases.name, s!.width, s!.role, s!.case)).toBe(`${withCases.name}@1280@${role}@${c}`);
    expect(pageDocumentPath(withCases.name, s!.role, s!.case)).toBe(`/?render=${withCases.name}&role=${role}&case=${c}`);
  });

  it("the default case keeps the plain names and URLs", (ctx) => {
    const page = MIRRORED_PAGES[0];
    if (!page) return notHere(ctx, "this app has no mirrored page yet");
    const role = USER_ROLES[0]!;
    expect(shotBaseName(page.name, 1280, role)).toBe(`${page.name}@1280@${role}`);
    expect(pageDocumentPath(page.name, role)).toBe(`/?render=${page.name}&role=${role}`);
  });

  it("an unknown --case is a usage error (exit 2), before any browser starts", async (ctx) => {
    if (!withCases && !withoutCases) return notHere(ctx, "this app has no mirrored page yet");
    const errors: string[] = [];
    const io = { log: () => undefined, error: (l: string) => errors.push(l) };
    if (withCases) {
      expect(await runShot([withCases.name, "--case", "bogus-suite-case"], io)).toBe(2);
      expect(errors.join("\n")).toContain(`--case bogus-suite-case: ${withCases.name} has the cases ${casesFor(withCases.name, DATASET).join(", ")}`);
    }
    if (withoutCases) {
      expect(await runShot([withoutCases.name, "--case", "new"], io)).toBe(2);
      expect(errors.join("\n")).toContain("has no cases");
    }
  });
});
