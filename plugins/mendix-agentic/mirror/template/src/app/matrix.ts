/**
 * The shot matrix: widths × roles, with roles only where the page's gates differ.
 *
 * A role's VISIBLE SET on a page is decided by two compiled, build-stale role lists:
 *   1. the role-gate table (fixtures/data/gates.json, S4) — every gated widget of the page
 *      (`p.{page}.*`) and of the documents rendered with it (its layout and the snippets placed
 *      in the layout: `l.{document}.*`), each allowed or not for the role;
 *   2. the layout's navigation menu, when it has one (src/layouts/navigation.ts, S3) — each menu
 *      item's compiled `allowedRoles`. Menu items are not widgets, so the gate table has no entry
 *      for them, but they are the most visible role difference on a top-bar page.
 * Roles with the same visible set produce one shot; its file is named after a representative
 * (the page's default role when it is in the group, else the group's first role in USER_ROLES
 * order), and the manifest lists every role it stands for.
 *
 * Data can differ by role too (the initials in the top bar); the matrix ignores that on purpose —
 * `--role` shoots any single role.
 *
 * CASES (S9): a page opened more than one way (an existing object / a new one — src/data/cases.ts)
 * adds a third axis: the default case plus each of `casesFor(page)`.
 *
 * Node- and browser-safe: no file system, no JSON imports (the caller passes the table).
 */
import { USER_ROLES, type UserRole } from "../context.ts";
import { MIRROR_SETTINGS } from "../model/mendix-version.ts";
import { pageCases, type CaseCarrier } from "../data/cases.ts";
import type { GateTable } from "../data/gates.ts";
import type { MenuItem } from "../layouts/MenuBar.tsx";
import { RESPONSIVE_MENU } from "../layouts/navigation.ts";
import type { MirroredPage } from "../pages/registry.ts";

/** The widths the shell's switcher offers and `shot --all` shoots, with the viewport height used for each. */
export const WIDTHS: ReadonlyArray<{ width: number; height: number; label: string }> = [
  { width: 1280, height: 800, label: "desktop" },
  { width: 768, height: 1024, label: "tablet" },
  { width: 390, height: 844, label: "phone" },
];

export const DEFAULT_WIDTH = 1280;

/** The viewport height for a width: the table's, else 800. */
export function heightFor(width: number): number {
  return WIDTHS.find((w) => w.width === width)?.height ?? 800;
}

/** The part of the sample dataset the matrix reads (fixtures/data/sample.json). */
export interface RoleDefaults {
  defaultRole?: UserRole;
  pages?: Readonly<Record<string, ({ defaultRole?: UserRole } & CaseCarrier) | undefined>>;
}

/**
 * The role a page is shown as when none is named: the dataset's page default, its default, the
 * project's `mirror.defaultRole` (in Node `readRoleDefaults` folds it into `dataset.defaultRole`; in
 * the browser it is `MIRROR_SETTINGS.defaultRole`), else the first role the model lists that is not
 * Anonymous — the same order as the runtime's (src/data/runtime.ts). No role name is written here.
 */
export function defaultRoleFor(page: string, dataset: RoleDefaults): UserRole {
  return (
    dataset.pages?.[page]?.defaultRole ??
    dataset.defaultRole ??
    (MIRROR_SETTINGS.defaultRole as UserRole | null) ??
    USER_ROLES.find((r) => r !== "Anonymous") ??
    USER_ROLES[0]!
  );
}

/**
 * The page's cases besides the default one (S9, src/data/cases.ts): the `byCase` keys of its
 * dataset entry — e.g. Shop.Order_NewEdit → ["new"]. `shot --all` shoots each of them too.
 */
export function casesFor(page: string, dataset: RoleDefaults): string[] {
  return pageCases(dataset.pages?.[page]);
}

export interface RoleGroup {
  /** The role the shot is taken as (and named after). */
  representative: UserRole;
  /** Every role whose visible set equals the representative's, in USER_ROLES order. */
  roles: UserRole[];
  /** What the group sees: allowed gate ids and menu captions. */
  visible: { gates: string[]; menu: string[] };
}

/** The gated widget ids that render with `page` (see the header). */
export function gatesForPage(page: MirroredPage, table: GateTable): string[] {
  const prefixes = [`p.${page.name}.`, ...page.documents.map((d) => `l.${d}.`)];
  return Object.keys(table.gates)
    .filter((id) => prefixes.some((p) => id.startsWith(p)))
    .sort();
}

/** Roles grouped by identical visible set. */
export function roleGroups(
  page: MirroredPage,
  table: GateTable,
  dataset: RoleDefaults,
  menu: readonly MenuItem[] = RESPONSIVE_MENU,
): RoleGroup[] {
  const ids = gatesForPage(page, table);
  const groups = new Map<string, RoleGroup>();
  for (const role of USER_ROLES) {
    const visible = {
      gates: ids.filter((id) => table.gates[id]!.roles.includes(role)),
      menu: page.menu ? menu.filter((m) => !m.action?.allowedRoles || m.action.allowedRoles.includes(role)).map((m) => m.caption) : [],
    };
    const key = JSON.stringify(visible);
    const g = groups.get(key);
    if (g) g.roles.push(role);
    else groups.set(key, { representative: role, roles: [role], visible });
  }
  const preferred = defaultRoleFor(page.name, dataset);
  return [...groups.values()].map((g) => (g.roles.includes(preferred) ? { ...g, representative: preferred } : g));
}
