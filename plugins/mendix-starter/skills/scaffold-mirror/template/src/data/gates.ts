/**
 * The role-gate table: which user roles may see each gated widget.
 *
 * A widget's gate is its compiled wrapper, not the model: the page compiler wraps a gated widget in
 *   <$ConditionalVisibilityWrapper $widgetId="p.<Page>.<widget>$visibility"
 *       visible={ExpressionProperty({ expression: { expr: _hasSomeRole("Administrator", …) } })}>
 * and, when the widget ALSO has a visibility expression, `_hasSomeRole(…) and <expression>`
 * (conditional(_hasSomeRole(…), <expression>, false)). Most gates are not in the model JSON at all:
 * Studio Pro derives them from the security of the action the widget runs. So the table is read
 * from `deployment/web/pages/*.js` (and `layouts/*.js`), keyed by widget id without the `$visibility`
 * suffix, by src/data/gates-build.ts, into fixtures/data/gates.json.
 *
 * The same file holds the ACTION table (`actions`): every compiled `ActionProperty` /
 * `ListActionProperty` whose `action.config.allowedRoles` names roles, per widget and property. The
 * compiler writes the roles allowed to run an action into the action itself; the client's
 * `canExecute` is false for any other named role (actionExecutable below), which is what makes a
 * clickable Container non-clickable or an ActionButton disabled for that role.
 *
 * BUILD-STALE: the table reflects the compiled pages of the LAST Studio Pro build (F5), not the live
 * model. The file records every source file's mtime; `gateTableStaleness()` (gates-build.ts, Node)
 * compares them with the checkout now.
 */
import gatesJson from "../../fixtures/data/gates.json";
import type { UserRole } from "../context.ts";

export interface Gate {
  /** The user roles `_hasSomeRole` lists, in the compiled order. */
  roles: string[];
  /** The compiled file it came from, e.g. "pages/Main.ConsultantDashboard.js". */
  file: string;
  /** True when the wrapper also carries a visibility expression (`_hasSomeRole(…) and …`). */
  combined: boolean;
  /** True for the guest check `_isNamedUser()` — `roles` is then every role but Anonymous. */
  namedUser?: boolean;
  /** How many instances share this id (a snippet placed more than once compiles to `…$visibility.N`). */
  instances?: number;
}

/**
 * The security of one compiled action (`ActionProperty` / `ListActionProperty` → `action.config`):
 * the roles allowed to run it, as the client checks them (see actionExecutable).
 */
export interface ActionGate {
  /** `config.allowedRoles`, in the compiled order. */
  allowedRoles: string[];
  /** `config.namedUser`: a guest may not run it even when a role allows it. */
  namedUser?: boolean;
}

/** A widget's compiled actions that name roles, by compiled property (`action`, `onClick`, a pluggable key). */
export interface ActionEntry {
  file: string;
  properties: Record<string, ActionGate>;
  /** How many instances share this id (a snippet placed more than once). */
  instances?: number;
}

export interface GateTable {
  $comment?: string;
  /** Always "build-stale": see the header. */
  staleness: string;
  builtFrom: {
    checkout: string;
    builtAt: string;
    /** Compiled file → mtime (ISO), for every file read. */
    mtimes: Record<string, string>;
    newestMtime: string;
    oldestMtime: string;
  };
  /** Widget id (`p.<Page>.<name>`, `l.<Layout>.<name>`) → gate. */
  gates: Record<string, Gate>;
  /**
   * Widget id → its compiled actions that carry `allowedRoles` (any other action runs for every
   * role). Read from the same compiled files as `gates`, so just as build-stale.
   */
  actions?: Record<string, ActionEntry>;
}

/** The table shipped in fixtures/data/gates.json. */
export const COMPILED_GATES: GateTable = gatesJson as GateTable;

/**
 * The gate for a widget id, or undefined when the widget is not gated. A repeated snippet
 * placement's id carries the build's `.N` suffix (`p.X.Snip.btn.792`); its gate is recorded under
 * the id without it (the table merges the placements, `instances`).
 */
export function gateFor(table: GateTable, widgetId: string): Gate | undefined {
  return table.gates[widgetId] ?? table.gates[withoutInstance(widgetId)];
}

/** A widget id without a repeated snippet placement's `.N` suffix. */
export function withoutInstance(widgetId: string): string {
  return widgetId.replace(/(\.[^.]+\.[^.]+\.[^.]+)\.\d+$/, "$1");
}

/**
 * The security of a widget's compiled action, or undefined when the action names no roles (or the
 * widget has none in the table). `property` is the compiled property (`action`, `onClick`, …);
 * without it, the widget's only restricted action.
 */
export function actionFor(table: GateTable, widgetId: string, property: string | undefined): ActionGate | undefined {
  const entry = table.actions?.[widgetId] ?? table.actions?.[withoutInstance(widgetId)];
  if (!entry) return undefined;
  if (property !== undefined) return entry.properties[property];
  const all = Object.values(entry.properties);
  return all.length === 1 ? all[0] : undefined;
}

/** The guest's role: the app's anonymous users (the customer) are Anonymous. */
export const GUEST_ROLE: UserRole = "Anonymous";

/**
 * Whether `role` may run an action — the client's ActionProperty (install mendix/ActionProperty.js):
 *   hasAnyAllowedRole = session.hasSomeRole(config.allowedRoles)
 *   isAuthorized      = hasAnyAllowedRole && !(config.namedUser && session.isGuest())
 *   showsLoginDialog  = session.isGuest() && !hasAnyAllowedRole
 *   canExecute        = (isAuthorized || showsLoginDialog) && the arguments are available
 * So a named role outside the list cannot execute it, but the GUEST can — the client offers the
 * login dialog instead. An action with no entry names no roles and runs for everyone. The
 * arguments' availability is not reproduced (DIVERGENCES A3). A click runs an action only when this
 * says it can execute (src/data/runtime.ts → execute, M5 P1).
 */
export function actionExecutable(action: ActionGate | undefined, role: UserRole | undefined): boolean {
  if (!action) return true;
  const allowed = role !== undefined && action.allowedRoles.includes(role);
  const guest = role === GUEST_ROLE;
  const isAuthorized = allowed && !(action.namedUser === true && guest);
  const showsLoginDialog = guest && !allowed;
  return isAuthorized || showsLoginDialog;
}

/**
 * The document of a compiled widget id — `l.Titan_Theme.Snip_MyProfile.dataView1` →
 * "Titan_Theme.Snip_MyProfile" — or undefined for an id with no document (`p.{name}`).
 */
export function documentOf(widgetId: string): string | undefined {
  const parts = widgetId.split(".");
  return parts.length >= 4 ? `${parts[1]}.${parts[2]}` : undefined;
}

/** True when `role` passes `gate` (the client's `_hasSomeRole`: the user has one of the roles). */
export function roleAllowed(gate: Gate | undefined, role: UserRole | undefined): boolean {
  if (!gate) return true;
  return role !== undefined && gate.roles.includes(role);
}
