/**
 * Builds the navigation profile's HOME PAGES (fixtures/data/navigation.json) from the model.
 * NODE ONLY (reads `deployment/model/model.mdp`). Regenerate after a Studio Pro build (F5):
 *
 *   node --import tsx src/data/navigation-build.ts            → writes fixtures/data/navigation.json
 *   node --import tsx src/data/navigation-build.ts --check    → exit 1 when the file is out of date
 *
 * WHY IT EXISTS. Where the app puts you is not a page's property and not a compiled layout's: it is
 * the navigation document's, and until now the mirror had none of it. `src/layouts/navigation.ts`
 * carries the profile's MENU, hand-transcribed, because the Studio Pro MCP server has no navigation
 * reader — so `/` opened on whichever page sorted first and signing in had nowhere to land.
 *
 * It turns out the whole navigation document IS in `model.mdp` (`Navigation$NavigationDocument`),
 * so this is READ, not transcribed, and `--check` keeps it honest. Two things come out of it:
 *
 *   home          the profile's *Home page* — where an unauthenticated visitor lands. For Titan
 *                 Time that is `Core.Login`, which is why the app opens on a login screen.
 *   roleHomes     the *Role-based home pages*: one page or microflow per user role, which is where
 *                 the runtime sends you the moment you sign in. A microflow decides the page itself
 *                 (and builds what it needs on the way), exactly as a menu item's does.
 *
 * BUILD-STALE, like the gate and image tables: it is the last F5's `model.mdp`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, UI_ROOT } from "../config.ts";
import { readMdp, readTexts, type Mdp } from "../model/mdp.ts";
import { flowDocuments, readFlow } from "../flows/read.ts";
import type { UserRole } from "../context.ts";

export const NAVIGATION_FILE = resolve(UI_ROOT, "fixtures", "data", "navigation.json");

/**
 * Where the app sends someone: a page, or a microflow that decides for itself — and, for a
 * microflow, the page it actually shows, read from the flow.
 *
 * The page matters because the mirror has to RENDER something before it has a world to run a flow
 * in (src/app/landing.ts). Guessing it from the flow's name does not work — `Main.NAV_ProjectManager_Goto`
 * shows `Main.ProjectManagerDashboard`, which no naming rule gets you to — so it is read instead.
 */
export type NavigationTarget = { readonly page: string } | { readonly microflow: string; readonly shows: string | null };

export interface NavigationTable {
  /** The navigation profile this is of (`Responsive`). */
  readonly profile: string;
  /** The profile's *Home page* — where an unauthenticated visitor lands. */
  readonly home: NavigationTarget | null;
  /** *Role-based home pages*, by user role. A role with none falls back to `home`. */
  readonly roleHomes: Readonly<Partial<Record<UserRole, NavigationTarget>>>;
}

/**
 * The pages a flow shows, by flow name — every `Show page` in it, in order. A home microflow that
 * shows exactly one page gives the mirror a page to render before it can run anything.
 */
function pagesShownByFlow(mdp: Mdp): ReadonlyMap<string, string[]> {
  const texts = readTexts({ ...loadConfig() });
  const out = new Map<string, string[]>();
  for (const doc of flowDocuments(mdp)) {
    const name = doc.QualifiedName;
    if (typeof name !== "string" || !name.includes(".NAV_")) continue;
    let flow;
    try {
      flow = readFlow(doc, { texts });
    } catch {
      continue; // a flow the reader refuses shows the mirror nothing; `shows` stays null
    }
    const shown: string[] = [];
    for (const node of flow.nodesById.values()) {
      if (node.kind === "activity" && node.action.type === "showPage" && typeof node.action.page === "string") shown.push(node.action.page);
    }
    out.set(name, shown);
  }
  return out;
}

/** A `Navigation$HomePage` / `Navigation$RoleBasedHomePage`: exactly one of Page and Microflow is set. */
function targetOf(raw: unknown, shownBy: ReadonlyMap<string, string[]>): NavigationTarget | null {
  const r = raw as { Page?: unknown; Microflow?: unknown } | null | undefined;
  if (!r) return null;
  const page = typeof r.Page === "string" ? r.Page : "";
  const microflow = typeof r.Microflow === "string" ? r.Microflow : "";
  if (page !== "" && microflow !== "") throw new Error(`navigation: a home page names both a page (${page}) and a microflow (${microflow})`);
  if (microflow !== "") {
    // Only an unambiguous answer is recorded: a flow that shows two pages chooses between them at
    // run time, and picking one here would be a guess dressed up as data.
    const shown = shownBy.get(microflow) ?? [];
    return { microflow, shows: shown.length === 1 ? shown[0]! : null };
  }
  if (page !== "") return { page };
  return null;
}

/** The navigation table, from the build's model. `profile` picks one of several profiles by name. */
export function buildNavigationTable(mdp: Mdp, profile = "Responsive"): NavigationTable {
  const docs = mdp.documents.filter((d) => d.$Type === "Navigation$NavigationDocument");
  if (docs.length !== 1) throw new Error(`navigation: expected one Navigation$NavigationDocument in model.mdp, found ${docs.length}`);
  const profiles = ((docs[0] as { Profiles?: unknown[] }).Profiles ?? []) as Array<Record<string, unknown>>;
  const found = profiles.find((p) => p.Name === profile);
  if (!found) throw new Error(`navigation: no profile named "${profile}" (found ${profiles.map((p) => String(p.Name)).join(", ")})`);

  const shownBy = pagesShownByFlow(mdp);
  const roleHomes: Partial<Record<UserRole, NavigationTarget>> = {};
  for (const item of (found.HomeItems ?? []) as Array<Record<string, unknown>>) {
    const role = item.UserRole;
    if (typeof role !== "string" || role === "") continue;
    const target = targetOf(item, shownBy);
    if (target) roleHomes[role as UserRole] = target;
  }
  return { profile, home: targetOf(found.HomePage, shownBy), roleHomes };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const table = buildNavigationTable(readMdp(loadConfig()));
  const text = `${JSON.stringify(table, null, 2)}\n`;
  const roles = Object.keys(table.roleHomes).length;
  if (process.argv.includes("--check")) {
    const current = readFileSync(NAVIGATION_FILE, "utf8");
    if (current !== text) {
      console.error("fixtures/data/navigation.json is out of date — rebuild with: node --import tsx src/data/navigation-build.ts");
      process.exit(1);
    }
    console.log(`navigation: home ${JSON.stringify(table.home)}, ${roles} role home page(s), up to date`);
  } else {
    writeFileSync(NAVIGATION_FILE, text);
    console.log(`wrote fixtures/data/navigation.json (home ${JSON.stringify(table.home)}, ${roles} role home pages)`);
  }
}
