/**
 * A SYNTHETIC sample dataset for ./signin.test.tsx, built from what this app really has (signing in
 * needs both): its account entity (an entity of the app's domain that specializes System.User, the
 * first by name) and two of its user roles (the first two non-Anonymous ones, src/context.ts →
 * USER_ROLES). The people are made up:
 *
 *   ROLE_A: three accounts (two to sign in as one after the other; the dataset nominates the first)
 *   ROLE_B: one account
 *   one account with no role (it cannot be signed in as)
 *
 * The test swaps it in for fixtures/data/sample.json, which the login set (src/data/accounts.ts) is
 * derived from. When the app has no account entity or fewer than two roles, `SIGNIN_NOT_HERE` says
 * why and the dataset holds no account.
 */
import { USER_ROLES } from "../../../src/context.ts";
import type { Dataset } from "../../../src/data/dataset.ts";
import { appDomain } from "../../../src/data/domain.ts";

const domain = appDomain();

/** The app's account entity, or undefined. */
export const ACCOUNT_ENTITY: string | undefined = [...domain.entities.keys()]
  .filter((q) => q !== "System.User" && !domain.entities.get(q)!.builtin && domain.isA(q, "System.User"))
  .sort()[0];

const roles = USER_ROLES.filter((r) => r !== "Anonymous");
export const ROLE_A: string = roles[0] ?? "";
export const ROLE_B: string = roles[1] ?? "";

export const SIGNIN_NOT_HERE: string | undefined = !ACCOUNT_ENTITY
  ? "the app's domain has no account entity (an entity that specializes System.User)"
  : roles.length < 2
    ? `the app has fewer than two user roles (${roles.join(", ") || "none"})`
    : undefined;

export const WORLD: Dataset = {
  now: "2026-09-09T10:30:00",
  defaultRole: ROLE_A,
  users: SIGNIN_NOT_HERE ? {} : { [ROLE_A]: "acct-a1", [ROLE_B]: "acct-b1" },
  objects: SIGNIN_NOT_HERE
    ? {}
    : {
        "System.UserRole": [
          { $id: "role-a", Name: ROLE_A },
          { $id: "role-b", Name: ROLE_B },
        ],
        [ACCOUNT_ENTITY!]: [
          { $id: "acct-a1", Name: "ada", "System.UserRoles": ["role-a"] },
          { $id: "acct-a2", Name: "abel", "System.UserRoles": ["role-a"] },
          { $id: "acct-a3", Name: "anya", "System.UserRoles": ["role-a"] },
          { $id: "acct-b1", Name: "bea", "System.UserRoles": ["role-b"] },
          { $id: "acct-none", Name: "nora" },
        ],
      },
  pages: {},
};
