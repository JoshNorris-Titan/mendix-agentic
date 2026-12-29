---
name: scaffold-security
description: Set up a new Mendix app's security, step 4 of the Mendix starter — production security level, strict mode checked, demo users off and removed, MxAdmin renamed, password policy (length 15, no character-mix rules), business user roles created fresh with one module role per user role, access rules that pass the reviewer from the start (row constraint, no create or delete, default member rights None sent explicitly, an entry for every member), the minimal Core Account with a separate profile, local accounts with an admin-set initial password and a forced change on first login, built ready for SSO, and test accounts for the after-F5 look. Ends with the Mendix security recommendations check (MXS003–MXS010). Use when new-mendix-project reaches step 4, when Josh says "set up security", "scaffold security", or when a new user role is added to an existing starter app.
---

# Set up security

Runs after `scaffold-model-structure`. Every write follows `studio-pro-authoring` (prove the
app, find before create, schema every time, error check after the last write to each
document); its `reference/security.md` chapter holds the payload shapes. Nothing is committed.

Details live in three chapters next to this file:
`reference/project-security.md` (settings, strict mode, demo users, MXS checks),
`reference/roles-and-access.md` (roles and access rules),
`reference/accounts.md` (Account, passwords, first login, the 6b pages and flows, test accounts,
SSO readiness).

## What the connection can do

Tried on 11.15.0. Elsewhere the suite's `studio-pro-authoring/reference/security.md` decides: an access rule is changed or
removed as `access-rules.mjs plan` says, and where the connection has `lisp_run_script`, taking a role off is Josh's step.

| Step | Over the connection | Status |
|---|---|---|
| Read project security, module security | yes | verified 11.15.0 |
| Add or remove a module role | yes | verified 11.15.0 |
| Add or remove an access rule (own `add`, not inside the entity add) | yes | verified 11.15.0 |
| Set security level, demo users, admin name, password policy, guest access | yes | seen on Ameristar Orion X, 11.15.0 |
| Add a user role, change its module roles, remove a demo user | yes | seen on Ameristar Orion X, 11.15.0 |
| Rename a user role | **no** (`Element type does not support renaming`) | verified 11.15.0 |
| Strict mode | read only: **checked, never set** | verified readable |
| Admin password | **no**, the schema says it cannot be read or changed | Sitting A10 |
| Delete a user role or a module | no delete tool | Sitting A2, B5 |
| Best Practice Recommender (MXS checks) | no tool shows it | Sitting B7 |

A write that is refused or reads back unchanged is parked as a Sitting B6 row with the exact
Studio Pro step (`new-mendix-project/reference/manual-steps.md`), and the run carries on.

## 1. Read your rows; ask nothing

Read the *Security* rows from `new-mendix-project/defaults.md` and the kickoff overrides: the
user roles (from `docs/model-structure.md`), admin login `<short>_admin`, admin local password
(`1`), Administrator grants every business role, profile field `FullName`.

## 2. Record before-values

Read `Security$ProjectSecurity` (no document name) and each module's `Security$ModuleSecurity`.
Write `docs/security.md` from `templates/security.md` with the before-values, so any change can
be undone by hand.

## 3. Project security

Per `reference/project-security.md`: `securityLevel: "CheckEverything"`, `checkSecurity: true`,
`enableDemoUsers: false` **and every `demoUsers` entry removed** (a stale one pointing at a
deleted entity broke the error check on Ameristar Orion X), `enableGuestAccess: false`,
`adminUserName` renamed, password policy minimum length 15 with `requireMixedCase`,
`requireDigit`, `requireSymbol` all sent as `false`. Strict mode: read it; it must be `true`
(absent on read means the default, true). Never set it; if it is false, park it for Josh. Check
the React client setting it depends on.

## 4. Roles

Per `reference/roles-and-access.md`:

- **Business user roles are created fresh** (`add` on `/userRoles`), never by renaming the
  template's `User` role. Josh deletes `User` in Sitting A2.
- One module role per user role in each module it needs: `Main.<Role>` and `Core.<Role>` for
  each business role, `Core.Administrator` for Administrator. Each maps to exactly one user role.
- Business roles also get `System.User` and, while Atlas Core is installed, `Atlas_Core.User`
  (Atlas's language selector calls `DS_Account_CurrentUser`; without the role the app does not
  compile). Administrator keeps `System.Administrator` and `Atlas_Core.Administrator`, and has
  no Main role.
- `manageableRoles` on Administrator: every business role, not Administrator.

When the roles exist, new-mendix-project hands out Sitting A (A2 is this step's item; A10 the
admin password) and the run carries on.

## 5. Core account model

Per `reference/accounts.md`: `Core.Account` (generalizes `System.User`; `Email`,
`IdentityProviderSubject`, `ShouldChangePassword`), `Core.AccountProfile` (profile fields, one per
account), non-persistent holders `Core.AccountForm` and `Core.PasswordChange`. Add the entities,
then each access rule with its own `add` (a rule inside the entity add is silently dropped).
Every rule on a persistent entity lists **every member** (own attributes, owned associations,
owner-Both associations where it is the child, every inherited `System.User` member), the
unneeded ones as `None`, so Studio Pro does not ask for Update security. Rules on non-persistent
entities never use `None`. Read every rule back and confirm `defaultMemberAccessRights` is
`None`.

## 6. Flows now, pages once the layouts exist

Flows in 901 Account and 903 Password are built now (`reference/accounts.md` lists them with
their allowed roles). The test accounts in 996 are `scaffold-core-module`'s first seed scenario,
built on this step's `SUB_Account_Create` with the first-login change skipped. Pages need the
project's own layouts (Sitting A9), so the account and password pages, the Administrator
dashboard, the paging flows, the role home flows and the menu (step 6b, the full inventory in
`reference/accounts.md`) are built once the layouts are detected. Until then they are "parked:
Sitting A9" in `work/setup.md`. Never use an Atlas layout to get ahead.

At the end of 6b, remove every `Administration.*` module role from every user role; Josh then
deletes the Administration module in Sitting B5.

## 7. Josh's Studio Pro steps

From `new-mendix-project/reference/manual-steps.md`; Claude checks each itself:

| Item | What | Checked by |
|---|---|---|
| A2 | Delete the template `User` user role | reading `Security$ProjectSecurity`: no `User` role |
| A10 | Admin password set to the local value | a browser sign-in as the admin after the first run |
| B3 | Update security, only if the whole-app check reports entity access out of date | the whole-app error check (`new-mendix-project/reference/manual-steps.md` → *The whole-app error check*; `mx-check.mjs`, where that is the form, flags it as `CE0066`) |
| B5 | Delete the Administration module, after 6b | `list_modules` |
| B7 | Best Practice Recommender look | Josh's word, recorded in `docs/security.md` |

The admin password per cloud environment is set in the Portal before the first deploy, outside
this run.

## Checks (report each as passed / failed / not run / parked)

1. **Project security** read back: `securityLevel` `CheckEverything`, `strictMode` not false,
   `checkSecurity` true, `enableDemoUsers` false, no `demoUsers` entries, `enableGuestAccess`
   false, `adminUserName` not `MxAdmin`, password minimum length 15 and no character-mix flag
   true.
2. **React client** on (`useOptimizedClient` `Yes`; see `app-settings.md`), or strict mode fails.
3. **Role mapping**: every non-System, non-Marketplace module role maps to exactly one user role;
   every user role has exactly one System role; every business role has `Atlas_Core.User` while
   Atlas Core is installed; Administrator has no Main role; no `User` role (parked until A2).
4. **Access rules** on every Core entity: each has a row constraint (persistent entities), no
   create, no delete, `defaultMemberAccessRights` `None`, an entry for every member,
   `ShouldChangePassword` and `IdentityProviderSubject` never writable by a role.
5. **Flow access**: every flow a page or button calls has its allowed roles; sub-flows have none.
6. **Error check**: `ped_check_errors` clean for the Core domain model, Core module security, and
   each new flow (one check per document). An "entity access out of date" result is parked as B3.
7. **MXS003–MXS010**: guest access is off, so none can fire (they run only with anonymous users
   on). Passed after Sitting B7; until then "parked". If the token-link add-on later turns guest
   access on, MXS003 is recorded as accepted in `docs/security.md` and the others stay at zero.
8. **First-login change**: an account made by `ACT_Account_Create` is sent to
   `MyPassword_NewEdit` on first sign-in and lands on its home page after the change. Proven
   only by running the app after 6b; until then "not run".

Record each result in `work/setup.md` and carry on.
