---
name: scaffold-security
description: Set up a new Mendix app's security, step 4 of the Mendix starter — production security level, strict mode checked, demo users off, MxAdmin renamed, password policy (length 15, no character-mix rules), one module role per user role, access rules that pass the reviewer from the start (row constraint, no create or delete, default member rights None sent explicitly, attribute-level rights), the minimal Core Account with a separate profile, local accounts with an admin-set initial password and a forced change on first login, built ready for SSO, and test accounts for the after-F5 look. Ends with the Mendix security recommendations check (MXS003–MXS010). Use when new-mendix-project reaches step 4, when Josh says "set up security", "scaffold security", or when a new user role is added to an existing starter app.
---

# Set up security

Runs after `scaffold-model-structure`. Every write follows `studio-pro-authoring` (prove the
app, find before create, schema every time, error check after the last write to each
document); its `reference/security.md` chapter holds the payload shapes. Nothing is committed.

Details live in three chapters next to this file:
`reference/project-security.md` (settings, strict mode, MXS checks),
`reference/roles-and-access.md` (roles and access rules),
`reference/accounts.md` (Account, passwords, first login, test accounts, SSO readiness).

## What the connection can do on 11.15

| Step | Over the connection | Status |
|---|---|---|
| Read project security, module security | yes | verified 11.15.0 |
| Add or remove a module role | yes | verified 11.15.0 |
| Add or remove an access rule (own `add`, not inside the entity add) | yes | verified 11.15.0 |
| Set security level, demo users, admin name, password policy, guest access | probably | unverified on 11.15 (project security writes untested) |
| Add a user role, change its module roles | probably | unverified on 11.15 |
| Strict mode | read only: **checked, never set** | verified readable |
| Admin password | **no**, the schema says it cannot be read or changed | manual |
| Best Practice Recommender (MXS checks) | no tool shows it | manual (unverified whether `ped_check_errors` ever reports MXS codes) |
| Delete the Administration module or `MyFirstModule` | no delete tool | manual |

When an unverified write is refused or reads back unchanged, stop and give Josh the exact
Studio Pro step (where, which field, which value), then read it back after he has done it.

## 1. Ask Josh, in one message, with defaults

- The user roles: read them from `docs/model-structure.md`; confirm.
- **Admin login name** replacing `MxAdmin`. Default `<shortappname>_admin`.
- **Who creates accounts and which roles they may grant.** Default: Administrator only, granting
  every business role but not Administrator.
- **Profile fields** on AccountProfile. Default: `FullName`.

## 2. Record before-values

Read `Security$ProjectSecurity` (no document name) and each module's `Security$ModuleSecurity`.
Write `docs/security.md` from `templates/security.md` with the before-values, so any change can
be undone by hand.

## 3. Project security

Per `reference/project-security.md`: `securityLevel: "CheckEverything"` (production, also in
the cloud, which brings the built-in lockout), `checkSecurity: true`, `enableDemoUsers: false`,
`enableGuestAccess: false`, `adminUserName` renamed, password policy minimum length 15 with
`requireMixedCase`, `requireDigit`, `requireSymbol` all sent as `false`. Strict mode: read it;
it must be `true` (absent on read means the default, true). Never set it; if it is false, stop
and tell Josh. Check the React client setting it depends on.

## 4. Roles

Per `reference/roles-and-access.md`: one module role per user role in each module the role needs
(`Main.<Role>` for business roles, `Core.<Role>` for every role including Administrator), each
mapped to exactly one user role; business roles also get `System.User`, Administrator gets
`System.Administrator` and no Main role (no business data). Account management limited to the
roles Josh named.

## 5. Core account model

Per `reference/accounts.md`: `Core.Account` (generalizes `System.User`; `Email`,
`IdentityProviderSubject`, `ShouldChangePassword`), `Core.AccountProfile` (profile fields, one per
account), non-persistent holders `Core.AccountForm` and `Core.PasswordChange`. Add the entities,
then each access rule with its own `add` (a rule inside the entity add is silently dropped), then
read every rule back and confirm `defaultMemberAccessRights` is `None`.

## 6. Flows now, pages after the theme

Flows in 901 Account and 903 Password are built now (`reference/accounts.md` lists them with
their allowed roles). The test accounts in 996 are `scaffold-core-module`'s first seed scenario,
built on this step's `SUB_Account_Create` with the first-login change skipped. Pages need the project's own layouts, which
`scaffold-theme` makes later, so the account and password pages and the Administrator
dashboard (900) are built **after the theme step**. new-mendix-project runs that as step 6b.
Never use an Atlas layout to get ahead.

## 7. Manual steps for Josh

- Set the admin password locally (App Security → Administrator) and per cloud environment in the
  Portal. Claude never sees it.
- Any unverified write above that the connection refused.
- After 6b: open the Best Practice Recommender pane and confirm no MXS003–MXS010 entries.
- After 6b: delete the Administration module (Core replaces its Account and pages).

## Checks (report each as passed / failed / not run)

1. **Project security** read back: `securityLevel` `CheckEverything`, `strictMode` not false,
   `checkSecurity` true, `enableDemoUsers` false, `enableGuestAccess` false, `adminUserName` not
   `MxAdmin`, password minimum length 15 and no character-mix flag true.
2. **React client** on (`useOptimizedClient` `Yes`; see `app-settings.md`), or strict mode fails.
3. **Role mapping**: every non-System, non-Marketplace module role maps to exactly one user role;
   every user role has exactly one System role; Administrator has no Main role.
4. **Access rules** on every Core entity: each has a row constraint (persistent entities), no
   create, no delete, `defaultMemberAccessRights` `None`, `ShouldChangePassword` and
   `IdentityProviderSubject` never writable by a role.
5. **Flow access**: every flow a page or button calls has its allowed roles; sub-flows have none.
6. **Error check**: `ped_check_errors` clean for the Core domain model, Core module security, and
   each new flow (one check per document).
7. **MXS003–MXS010**: guest access is off, so none can fire (they run only with anonymous users
   on). Passed only after Josh confirms the Best Practice Recommender pane shows none; until then
   "not run". Later, if the token-link add-on turns guest access on, the guest-access warning
   (MXS003) is recorded as accepted in `docs/security.md` and the others must stay at zero.
8. **First-login change**: an account made by `ACT_Account_Create` is sent to
   `MyPassword_NewEdit` on first sign-in and not after the change. Proven only by running the app
   after step 6b; until then "not run".

Record the result in `work/setup.md`.
