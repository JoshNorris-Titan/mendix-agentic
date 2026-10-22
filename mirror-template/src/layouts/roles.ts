/**
 * Role gates inside the layouts — the compiled pages' `_hasSomeRole(…)` wrappers and the menu's
 * `isAuthorized`, keyed on the session's ROLE (Session.role), not on a widget id.
 *
 * Why not Session.isAllowed alone: S4's Session.isAllowed is keyed by compiled widget id (the gate
 * table, fixtures/data/gates.json — it holds the layout widgets' gates under their `l.` ids), but
 * the layout's gates do not all belong to a widget —
 * - A menu item is not a widget. The client drops an item whose action is not authorized
 *   (Dz7a2hOK.js `filterMenu`: `menu.action && !menu.action.isAuthorized` → removed), and
 *   ActionProperty computes `isAuthorized = session.hasSomeRole(config.allowedRoles) &&
 *   !(namedUser && isGuest)`. `allowedRoles` exists only in the compiled layout
 *   (deployment/web/layouts/*.js), derived by the compiler from the action's security.
 * - Layout widgets have compiled ids `l.{Module.Layout|Snippet}.{name}`, which the layouts now
 *   form (./scope.tsx), so Session.isAllowed reaches them; the lists here must agree with the
 *   gate table (test/S4/layout-roles.test.tsx checks it for every role).
 * So a gate here carries the compiled role list itself (build-stale, like S4's gates), and a
 * layout widget is shown only when BOTH the role list admits the session's role and
 * Session.isAllowed(widget) is true (a test session can still switch a layout widget off).
 *
 * `role: undefined` (no role chosen) admits every list — the same rule as the default Session,
 * "every widget allowed". "Anonymous" is the guest: `_isNamedUser()` is false for it only.
 */
import type { ReactNode } from "react";
import { useSession, type Session, type UserRole } from "../context.ts";
import { useUniversal } from "../components/universal.ts";

/** Whether a compiled `allowedRoles` list admits the session's role. */
export function roleAllowed(role: UserRole | undefined, allowedRoles: readonly UserRole[]): boolean {
  return role === undefined || allowedRoles.includes(role);
}

/** The client's `_isNamedUser()`: every role except the guest (Anonymous). */
export function isNamedUser(session: Session): boolean {
  return session.role !== "Anonymous";
}

export interface RoleGateProps {
  /** The gated widget's name (for Session.isAllowed and error messages). */
  name: string;
  /** COMPILED-ONLY: the `_hasSomeRole(…)` arguments of the widget's `$visibility` wrapper. */
  allowedRoles?: readonly UserRole[];
  /** The `_isNamedUser()` wrapper instead of a role list. */
  namedUser?: boolean;
  children?: ReactNode;
}

/** A layout widget's compiled role wrapper (`ConditionalVisibilityWrapper`): children or nothing. */
export function RoleGate(props: RoleGateProps): ReactNode {
  const session = useSession();
  const u = useUniversal({ name: props.name });
  if (!u.visible) return null;
  if (props.allowedRoles && !roleAllowed(session.role, props.allowedRoles)) return null;
  if (props.namedUser && !isNamedUser(session)) return null;
  return props.children;
}
