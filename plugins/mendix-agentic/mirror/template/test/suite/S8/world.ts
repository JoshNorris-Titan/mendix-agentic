/**
 * A small synthetic dataset over the System entities every app's domain has (src/data/domain.ts →
 * addSystem): accounts (System.User), their roles (System.UserRoles → System.UserRole) and their
 * language (System.User_Language → System.Language). The S8 suite tests run the mirror's runtime over
 * it, so they need nothing from the app's own domain or sample data.
 *
 *   user-ada    roles: role-admin              language: lang-en
 *   user-uma    roles: role-user               language: lang-en
 *   user-ned    roles: role-user, role-admin   language: lang-nl
 *   user-new    (new, no roles, no language)
 */
import type { Dataset } from "../../../src/data/index.ts";

/** The page the runtime is created for (a synthetic name: the dataset has no page entries). */
export const PAGE = "Sample.Account_Edit";
/** The role the runtime is created for. */
export const ROLE = "Administrator";

export const WORLD: Dataset = {
  now: "2026-01-05T10:30:00",
  defaultRole: ROLE,
  users: { [ROLE]: "user-ada" },
  objects: {
    "System.UserRole": [
      { $id: "role-admin", Name: "Administrator", Description: "Administrator" },
      { $id: "role-user", Name: "User", Description: "User" },
    ],
    "System.Language": [
      { $id: "lang-en", Code: "en_US", Description: "English, United States" },
      { $id: "lang-nl", Code: "nl_NL", Description: "Dutch, Netherlands" },
      { $id: "lang-de", Code: "de_DE", Description: "German, Germany" },
    ],
    "System.User": [
      { $id: "user-ada", Name: "ada", Active: true, Blocked: false, FailedLogins: 0, LastLogin: "2026-01-02T09:15:00", "System.UserRoles": ["role-admin"], "System.User_Language": "lang-en" },
      { $id: "user-uma", Name: "uma", Active: true, Blocked: false, FailedLogins: 3, LastLogin: "2025-12-31T23:59:00", "System.UserRoles": ["role-user"], "System.User_Language": "lang-en" },
      { $id: "user-ned", Name: "ned", Active: false, Blocked: true, FailedLogins: 520, "System.UserRoles": ["role-user", "role-admin"], "System.User_Language": "lang-nl" },
      { $id: "user-new", $new: true },
    ],
  },
  pages: {},
  microflows: {},
};
