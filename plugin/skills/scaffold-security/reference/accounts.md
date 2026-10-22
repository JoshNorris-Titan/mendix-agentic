# Accounts, passwords and test accounts

Read this for steps 5 and 6 of `scaffold-security`, and whenever a change touches sign-in,
accounts or passwords. Entity mechanics: authoring chapters `domain-model.md`,
`system-module.md`. Every flow below follows the naming rules and lives in the folder shown.

## Decisions this implements

- Every project starts on **local accounts**: forms sign-in, accounts created by an admin with an
  initial password, a **forced change on first login**, no periodic forced reset.
- Minimum length 15, no character-mix rules, production level for the built-in lockout
  (`project-security.md`).
- **Built for SSO later**: email is the identifier, business data links to `Core.Account` and
  never to `System.User` or a user name, the account has a field for the identity provider's
  subject, and all password handling stays in Core 903 so it can be switched off for SSO users
  while local test accounts keep working.
- Until the email add-on, the admin sets and shares the initial password and resets forgotten
  ones. The email add-on later sends a single-use set-password link, never a password.

## The model (Core domain model)

| Entity | Kind | Members | Notes |
|---|---|---|---|
| `Account` | persistent, generalizes `System.User` | `Email` String(254), `IdentityProviderSubject` String(255), `ShouldChangePassword` Boolean | Sign-in fields only. `System.User.Name` is set to the lower-cased email in the same flow, which makes the email unique (Name is unique) without a validation rule. Documentation: "Expected size: under 1,000 rows." (adjust to the app). |
| `AccountProfile` | persistent | `FullName` String(200), plus the fields Josh named | Profile and business-facing data. One per account: association `AccountProfile_Account` (reference, AccountProfile → Account), deleted with its account. |
| `AccountForm` | non-persistent | `Email`, `FullName`, `InitialPassword` (String); `AccountForm_UserRole` reference set to `System.UserRole` | The admin's new-account screen fills this; the flow copies it. |
| `PasswordChange` | non-persistent | `NewPassword`, `ConfirmPassword` (String); `PasswordChange_Account` reference | Change and reset screens. Never committed. |
| `AccountSelection` | non-persistent | `SearchText`, `PageNumber`, `PageSize` | The account list's holder; created with that screen in step 6b. |

No attribute defaults, no validation rules, no event handlers. `ShouldChangePassword` is set by
the create flow, not by a default.

Only one entity in the app generalizes `System.User`: `Core.Account`. The Administration
module's `Administration.Account` is retired with that module (step 6b, manual delete).

## Access rules (each added on its own, read back)

| Entity | Module role | XPath | Members |
|---|---|---|---|
| Account | `Core.<Role>` (each) | `[id = '[%CurrentUser%]']` | `Email` ReadOnly, `ShouldChangePassword` ReadOnly |
| Account | `Core.Administrator` | `[id != '[%CurrentUser%]']` (every other account) | `Email` ReadOnly, `ShouldChangePassword` ReadOnly, `System.User` `Active` and `Blocked` ReadOnly |
| AccountProfile | `Core.<Role>` (each) | `[Core.AccountProfile_Account = '[%CurrentUser%]']` | the profile fields ReadWrite (the user edits their own) |
| AccountProfile | `Core.Administrator` | `[Core.AccountProfile_Account != '[%CurrentUser%]']` | `FullName` ReadOnly |
| AccountForm | `Core.Administrator` | (none; non-persistent) | all members ReadWrite |
| PasswordChange | every `Core.*` role | (none; non-persistent) | `NewPassword`, `ConfirmPassword` ReadWrite |

All with `defaultMemberAccessRights: "None"`, no create, no delete. `IdentityProviderSubject` is
never readable by any role. Whether the administrator's XPath `id != '[%CurrentUser%]'` is
accepted as written is unverified on 11.15; if it is refused, use the plain unconstrained rule
and list it under accepted exceptions in `docs/security.md`. The Administrator's own account
is read through the `Core.Administrator` copy of the own-account rule, if it needs one.

## Flows

Create and delete rights are not granted, so the flows that create accounts run with entity
access off and check the caller's role first.

| Folder | Flow | Allowed roles | Does |
|---|---|---|---|
| 901. Account/Flows | `ACT_Account_New` | Core.Administrator | Creates an `AccountForm`, opens `Account_NewEdit`. |
| 901. Account/Flows | `VAL_AccountForm` | none | Email present and well-formed; no `System.User` with that lower-cased name; initial password at least 15 characters; at least one role, each one the caller may grant. Shows messages per field; returns Boolean. |
| 901. Account/Flows | `ACT_Account_Create` | Core.Administrator | `VAL_AccountForm`, then `SUB_Account_Create` with `ShouldChangePassword` true, closes the page. |
| 901. Account/Flows | `SUB_Account_Create` | none | Entity access off. Creates the Account (`Name` and `Email` = lower-cased trimmed email, `Password` = initial password, roles, `ShouldChangePassword` from its parameter) and its AccountProfile; commits both. The one place an Account is created. |
| 903. Password/Flows | `ACT_Password_Change` | every Core role | Checks the `PasswordChange` belongs to the current user; new equals confirm; sets `Password`; sets `ShouldChangePassword` false; commits. The password policy is applied by the runtime on commit (how its message reaches the page is unverified on 11.15; show it as a field message). |
| 903. Password/Flows | `ACT_Password_Reset` | Core.Administrator | Sets a new initial password for another account and `ShouldChangePassword` true. The admin shares it out of band. |
| 903. Password/Flows | `SUB_Password_IsChangeRequired` | none | Returns true when the current user is a `Core.Account` with `ShouldChangePassword` true and no `IdentityProviderSubject`. False for MxAdmin (a plain `System.User`) and for SSO accounts. |

**Test accounts (Core 996).** The test-account flow is `scaffold-core-module`'s first seed
scenario, `OneAccountPerRole` (its `reference/test-utilities.md`): one account per user role,
including Administrator, created through `SUB_Account_Create` with `ShouldChangePassword`
**false**, so it skips the first-login change. It runs only when its guard
(`Core.SUB_TestData_IsAllowed`) allows: `CONST_IsTestEnv` true, not on the production URL,
administrator only; and it refuses when `CONST_TestAccountPassword` is blank. Names follow that
skill (`<role>.<n>@example.invalid`; the `.invalid` domain can never receive mail). The
accounts exist for the after-F5 look in Gate 6, where Claude signs in as each role a change
touches. Unit tests never rely on them. This step only makes `SUB_Account_Create` take the
`ShouldChangePassword` parameter the scenario needs.

**Forced change on first login.** Every role's home flow (`NAV_<Role>_Home` in Main's role
folder, and the Administrator's in 900) first calls `Core.SUB_Password_IsChangeRequired` and,
when true, opens `Core.MyPassword_NewEdit` instead of the dashboard. That page's layout has no
menu, so the user cannot go around it. This is enforced at entry, not on every page; the
reviewer checks that every role's home flow makes the call. Main calling Core is fine; Core
never calls Main.

## Constants (Core 998. Configuration)

- `CONST_IsTestEnv` (made by `scaffold-model-structure`).
- `CONST_TestAccountPassword` (made by `scaffold-core-module`): String, blank default, not
  exposed to the client, set as a private value in Josh's **local** run configuration only (and
  in a test environment's Portal only where the environment register allows seeding); never in
  production. At least 15 characters, because the password policy applies to test accounts too.

## Pages (step 6b, after the theme's layouts exist)

| Folder | Page | Roles |
|---|---|---|
| 900. Administrator/Pages | `Administrator_Dashboard` | Core.Administrator |
| 901. Account/Pages | `Account_Overview` (with `AccountSelection`), `Account_NewEdit` (on `AccountForm`) | Core.Administrator |
| 903. Password/Pages | `MyPassword_NewEdit` (every Core role), `Password_Reset_NewEdit` (Core.Administrator) | as shown |

Pages call the flows above; no default Save buttons. Save and Cancel sit on the page, never in
the layout (strict mode).

## SSO later (the add-sso add-on, not now)

The add-on links an existing local account by email on its first SSO sign-in (writing
`IdentityProviderSubject`) instead of letting the SSO module create a second user. SSO accounts
skip every 903 flow; local test accounts keep working beside them.

## Sign-in

Forms sign-in on the theme's own sign-in page; the user types their email. `Name` is stored
lower-cased; whether the built-in sign-in matches the name case-insensitively is unverified on
11.15, so test it on the first run with a mixed-case email.
