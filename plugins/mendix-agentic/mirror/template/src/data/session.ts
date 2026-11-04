/**
 * Which role the mirror is viewed as, and — when a sign-in decided it — who `$currentUser` is.
 *
 * Order: an explicit `role` (tests, or a page that pins one) → THE ACCOUNT `?user=` NAMED →
 * `?role=<Role>` in the URL → the STORED sign-in (./signin.ts) → the dataset's `defaultRole` for
 * the page → the dataset's `defaultRole` → DEFAULT_ROLE (the project's configured fallback,
 * `mirror.defaultRole`, else the model's first role that is not Anonymous). An unknown `?role=` value
 * is not silently ignored: the role falls back as above and the problem is returned so
 * <MirrorRuntime> can show it as an unresolved marker.
 *
 * `?role=` OUTRANKS A STORED SIGN-IN deliberately: `shot` and every test render a page as a named
 * role, and a sign-in left in sessionStorage must not change what they capture.
 *
 * `?user=` OUTRANKS `?role=`, and only it does. It is in the same URL, so nothing stale can be
 * behind it, and it is the more specific of the two — a person rather than a kind of person. No
 * `shot` and no test URL carries one, so what they capture is unchanged. When both are there and
 * they DISAGREE, the account wins and the disagreement is returned as a `problem`: the page shows
 * an unresolved marker rather than quietly picking one of the two.
 *
 * `$currentUser` FOLLOWS WHOEVER DECIDED THE ROLE. A choice made by the sign-in carries that
 * account (`account` below), so signing in as `ada.lovelace` shows that account's data — the whole point
 * of having logins. A choice made by a prop, `?role=` or a dataset default carries none, and the
 * runtime falls back to the dataset's one account per role, exactly as before. The two cannot
 * disagree, because only one of them ever answers.
 */
import { USER_PARAM } from "../app/routes.ts";
import { USER_ROLES, type UserRole } from "../context.ts";
import type { MirrorLogin } from "./accounts.ts";
import type { Dataset } from "./dataset.ts";
import { DEFAULT_ROLE, isUserRole } from "./runtime.ts";

/** The `role` query parameter's value, or undefined. Pass a search string ("?role=Administrator") or omit for the current location. */
export function roleParam(search: string | undefined = globalThis.location?.search): string | undefined {
  if (!search) return undefined;
  const v = new URLSearchParams(search).get("role");
  return v === null || v === "" ? undefined : v;
}

/** The `user` query parameter's value, or undefined — the account the URL signs in as. */
export function userParam(search: string | undefined = globalThis.location?.search): string | undefined {
  if (!search) return undefined;
  const v = new URLSearchParams(search).get(USER_PARAM);
  return v === null || v === "" ? undefined : v;
}

export interface RoleChoice {
  role: UserRole;
  /** Where it came from. `url-user` is `?user=`; `signed-in` is a sign-in already in the session. */
  from: "prop" | "url-user" | "url" | "signed-in" | "page-default" | "dataset-default" | "fallback";
  /**
   * The dataset `$id` of the account `$currentUser` must be — set ONLY when the sign-in decided
   * the role. Undefined everywhere else, which leaves the runtime on `dataset.users[role]`.
   */
  account?: string;
  /** Set when `?role=` named something that is not a user role. */
  problem?: string;
}

/**
 * Picks the role, and the account that goes with it (see the header).
 *
 * The sign-in is PASSED IN rather than read here, so this stays a pure function of its arguments:
 * a test can choose a role as any account without touching sessionStorage, and ./signin.ts does not
 * become an import of everything that resolves a role.
 */
export function chooseRole(options: { role?: UserRole; search?: string; dataset?: Dataset; page?: string; signedIn?: MirrorLogin | undefined }): RoleChoice {
  if (options.role !== undefined) return { role: options.role, from: "prop" };
  const param = roleParam(options.search);
  let problem: string | undefined;
  if (param !== undefined && !isUserRole(param)) {
    problem = `?role=${param} is not a user role (one of ${USER_ROLES.join(", ")})`;
  }
  // `?user=` — the account named in this same URL, already signed in by boot (src/data/signin.ts →
  // `applyUserParam`). It answers both halves and outranks `?role=`; a `?role=` that disagrees is
  // reported rather than obeyed, because showing one role's pages as another role's account is
  // exactly the kind of quiet nonsense the markers exist for.
  const user = userParam(options.search);
  if (user !== undefined && options.signedIn && options.signedIn.username.toLowerCase() === user.trim().toLowerCase()) {
    const disagrees = param !== undefined && isUserRole(param) && param !== options.signedIn.role;
    const choice: RoleChoice = { role: options.signedIn.role, from: "url-user", account: options.signedIn.account };
    const why = disagrees ? `?user=${user} is ${options.signedIn.role} and ?role=${param} disagrees; showing ${options.signedIn.role}` : problem;
    return why ? { ...choice, problem: why } : choice;
  }
  if (param !== undefined && isUserRole(param)) return { role: param, from: "url" };
  // The sign-in answers both halves at once. Below `?role=` (see the header) and above the dataset
  // defaults, which are what "nobody said" means.
  if (options.signedIn) {
    const choice: RoleChoice = { role: options.signedIn.role, from: "signed-in", account: options.signedIn.account };
    return problem ? { ...choice, problem } : choice;
  }
  const pageDefault = options.page ? options.dataset?.pages[options.page]?.defaultRole : undefined;
  const base: RoleChoice = pageDefault
    ? { role: pageDefault, from: "page-default" }
    : options.dataset?.defaultRole
      ? { role: options.dataset.defaultRole, from: "dataset-default" }
      : { role: DEFAULT_ROLE, from: "fallback" };
  return problem ? { ...base, problem } : base;
}

/** The URL search string with `role` set. */
export function withRole(search: string, role: UserRole): string {
  const p = new URLSearchParams(search);
  p.set("role", role);
  return `?${p.toString()}`;
}

/**
 * The URL search string with `role` REMOVED — what signing in does, so a leftover `?role=` cannot
 * then outrank the account that was just signed in as (it would, per the order above).
 */
export function withoutRole(search: string): string {
  const p = new URLSearchParams(search);
  p.delete("role");
  const q = p.toString();
  return q ? `?${q}` : "";
}
