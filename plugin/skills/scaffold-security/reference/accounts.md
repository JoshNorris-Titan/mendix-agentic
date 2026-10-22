# Accounts, passwords and test accounts

Read this for steps 5, 6 and 6b of `scaffold-security`, and whenever a change touches sign-in,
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
| `AccountProfile` | persistent | `FullName` String(200), plus the profile fields from the defaults | Profile and business-facing data. One per account: association `AccountProfile_Account` (reference, AccountProfile → Account, owner `Both`), deleted with its account. |
| `AccountForm` | non-persistent | `Email`, `FullName`, `InitialPassword` (String); `AccountForm_UserRole` reference set to `System.UserRole` | The admin's new-account screen fills this; the flow copies it. |
| `PasswordChange` | non-persistent | `NewPassword`, `ConfirmPassword` (String); `PasswordChange_Account` reference | Change and reset screens. Never committed. |
| `AccountSelection` | non-persistent | `SearchText` String; `Offset`, `PageSize`, `TotalCount` Integer | The account list's holder: Offset plus TotalCount, not a page number (`studio-pro-authoring/reference/grid-tables.md`). Built with the list in 6b. |

No attribute defaults, no validation rules, no event handlers. `ShouldChangePassword` is set by
the create flow, not by a default.

Only one entity in the app generalizes `System.User`: `Core.Account`. The Administration
module's `Administration.Account` is retired with that module (Sitting B5).

## Access rules (each added on its own, read back)

Every rule: `defaultMemberAccessRights: "None"` sent explicitly, no create, no delete, and an
entry for **every member**. Persistent rules list the unneeded members as `None`;
non-persistent rules never use `None`.

**`Core.Account`'s full member list.** Send all of these on each Account rule. If the Mendix
version changed, re-read `System.User` in the System domain model first.

| Member | Kind | `Core.<Role>` (own account) | `Core.Administrator` (other accounts) |
|---|---|---|---|
| `Core.Account.Email` | own attribute | ReadOnly | ReadOnly |
| `Core.Account.IdentityProviderSubject` | own attribute | None | None |
| `Core.Account.ShouldChangePassword` | own attribute | ReadOnly | ReadOnly |
| `Core.AccountProfile_Account` | owner-Both association, Account is the child | None | None |
| `System.User.Name` | inherited | None | None |
| `System.User.Password` | inherited | None | None |
| `System.User.LastLogin` | inherited | None | None |
| `System.User.Blocked` | inherited | None | ReadOnly |
| `System.User.BlockedSince` | inherited | None | None |
| `System.User.Active` | inherited | None | ReadOnly |
| `System.User.FailedLogins` | inherited | None | None |
| `System.User.WebServiceUser` | inherited | None | None |
| `System.User.IsAnonymous` | inherited | None | None |
| `System.UserRoles` | inherited association | None | None |
| `System.User_Language` | inherited association | None | None |
| `System.User_TimeZone` | inherited association | None | None |

System.User's members were read from the 11.15.0 System domain model (Ameristar Orion X). A
screen that needs one of the `None` members raises it to ReadOnly in its own plan.

| Entity | Module role | XPath | Members |
|---|---|---|---|
| Account | `Core.<Role>` (every business role, one rule) | `[id = '[%CurrentUser%]']` | the table above |
| Account | `Core.Administrator` | `[id != '[%CurrentUser%]']` (every other account) | the table above |
| AccountProfile | `Core.<Role>` (each) | `[Core.AccountProfile_Account = '[%CurrentUser%]']` | profile fields ReadWrite; `AccountProfile_Account` None |
| AccountProfile | `Core.Administrator` | `[Core.AccountProfile_Account != '[%CurrentUser%]']` | `FullName` ReadOnly; `AccountProfile_Account` None |
| AccountForm | `Core.Administrator` | none (non-persistent) | `Email`, `FullName`, `InitialPassword`, `AccountForm_UserRole` ReadWrite |
| PasswordChange | every `Core.*` role, one rule | none (non-persistent) | `NewPassword`, `ConfirmPassword` ReadWrite; `PasswordChange_Account` ReadOnly |
| AccountSelection | `Core.Administrator` | none (non-persistent) | `SearchText` ReadWrite; `Offset`, `PageSize`, `TotalCount` ReadOnly (flows set them) |

`IdentityProviderSubject` is never readable by any role. The administrator's XPath
`[id != '[%CurrentUser%]']` is accepted as written (Ameristar Orion X, 11.15.0). One
PasswordChange rule covers every role; never add a second, read-only one for the administrator
(rules combine with OR, so it adds nothing).

## Flows built in step 4

Create and delete rights are not granted, so the flows that create accounts or set passwords
run with entity access off and check the caller first.

| Folder | Flow | Allowed roles | Does |
|---|---|---|---|
| 901. Account/Flows | `VAL_AccountForm` | none | Email present and well-formed; no `System.User` with that lower-cased name; initial password at least 15 characters; at least one role, each one the caller may grant. Shows messages per field; returns Boolean. |
| 901. Account/Flows | `ACT_Account_Create` | Core.Administrator | `VAL_AccountForm`; when valid, `SUB_Account_Create` with `ShouldChangePassword` true; then **shows `Account_Overview`, closing 2 pages** (the popup and the old list) so the new account shows. Closing only the popup leaves a stale list. |
| 901. Account/Flows | `SUB_Account_Create` | none | Entity access off. Creates the Account (`Name` and `Email` = lower-cased trimmed email, `Password` = initial password, roles, `ShouldChangePassword` from its parameter) and its AccountProfile; commits both. The one place an Account is created. |
| 903. Password/Flows | `ACT_Password_Change` | every Core role | Refuses unless the `PasswordChange` belongs to the current user; new password at least 15 characters and equal to the confirmation; sets `Password`, sets `ShouldChangePassword` false, commits; then **Show home page**. On first sign-in the change page is the only page open, so closing it strands the user. The runtime also applies the policy on commit. Entity access off. |
| 903. Password/Flows | `ACT_Password_Reset` | Core.Administrator | Sets a new initial password (15+ characters, equal to the confirmation) on another person's account, never the caller's own, and `ShouldChangePassword` true; commits. The admin shares it out of band. Entity access off. |
| 903. Password/Flows | `SUB_Password_IsChangeRequired` | none | Returns true when the current user is a `Core.Account` with `ShouldChangePassword` true and no `IdentityProviderSubject`. False for the built-in admin (a plain `System.User`) and for SSO accounts. |

## Step 6b: pages, their flows, home flows and the menu

Built once the layouts exist (Sitting A9). Everything is in Core except the business roles' home
flows. Every page-to-flow parameter is mapped with `expression: "$currentObject"`; mapping
through the data view widget is accepted, then fails with "arguments … need to be refreshed"
(11.15.0). The inventory as built on Ameristar Orion X:

**Pages**

| Folder | Page | Layout | Parameter | Roles |
|---|---|---|---|---|
| 900. Administrator/Pages | `Administrator_Dashboard`: title "Administration", cards to the account list and the test utilities | `<Theme>.Layout_Main` | none | Core.Administrator |
| 901. Account/Pages | `Account_Overview`: title "Accounts", search box, CSS-grid table, pager, written empty state | `<Theme>.Layout_Main` | none; the outer data view comes from `DS_AccountSelection_New` | Core.Administrator |
| 901. Account/Pages | `Account_NewEdit`: title "New account" | `<Theme>.Layout_Popup` | `AccountForm` | Core.Administrator |
| 903. Password/Pages | `MyPassword_NewEdit`: title "Change your password" | `<Theme>.Layout_Plain` (no menu, so the first-login change cannot be skipped) | `PasswordChange` | every Core role |
| 903. Password/Pages | `Password_Reset_NewEdit`: title "Reset password" | `<Theme>.Layout_Popup` | `PasswordChange` | Core.Administrator |

**Flows**

| Folder | Flow | Allowed roles | Entity access | Does |
|---|---|---|---|---|
| 901. Account/Flows | `ACT_Account_New` | Core.Administrator | off | "New account" button: creates an empty `AccountForm` (every starting value set here, no defaults), opens `Account_NewEdit`. |
| 901. Account/Flows | `DS_AccountSelection_New` | Core.Administrator | off | Data source of `Account_Overview`'s outer data view: returns a fresh `AccountSelection` (empty search, `Offset` 0, `PageSize` 25). |
| 901. Account/Flows | `DS_Account_Rows` | Core.Administrator | **off** | The list's data source: accounts whose email contains the search text, sorted by email, cut by the database (offset and page size from the holder). A second retrieve, used only for a count, sets `TotalCount`. Returns a list of `Core.Account`. Off because it writes `TotalCount`, which is read-only for the administrator: with entity access on, the error check is clean and the runtime fails. |
| 901. Account/Flows | `ACT_AccountSelection_Search` | Core.Administrator | off | On change of the search box: `Offset` back to 0, refresh. |
| 901. Account/Flows | `ACT_AccountSelection_PagePrev` | Core.Administrator | off | `Offset` back one page (not below 0), refresh. |
| 901. Account/Flows | `ACT_AccountSelection_PageNext` | Core.Administrator | off | `Offset` forward one page while rows remain, refresh. |
| 903. Password/Flows | `SUB_MyPassword_Show` | none | off | Creates a `PasswordChange` for the signed-in account and opens `MyPassword_NewEdit`. For the built-in admin (not a `Core.Account`) the association stays empty and `ACT_Password_Change` refuses. |
| 903. Password/Flows | `ACT_MyPassword_Open` | every Core role | off | The "Change password" menu item: calls `SUB_MyPassword_Show`. |
| 903. Password/Flows | `ACT_Password_Reset_Open` | Core.Administrator | off | "Reset password" on an account row: creates a `PasswordChange` for that account, opens `Password_Reset_NewEdit`. |
| 900. Administrator/Flows | `NAV_Administrator_Home` | Core.Administrator | off | The Administrator's role-based home: `SUB_Password_IsChangeRequired`; true → `SUB_MyPassword_Show`; false → show `Administrator_Dashboard`. |
| Main `<n>. <Role>/Flows` | `Main.NAV_<Role>_Home`, one per business role | `Main.<Role>` | default | The role's home: `Core.SUB_Password_IsChangeRequired`; true → `Core.SUB_MyPassword_Show`; false → show `Core.Entry` until the role has its own dashboard. |

**Navigation (Responsive profile)**

- Home page `Core.Entry`; not-found page `Core.NotFound` (both from `scaffold-theme`).
- Role-based home pages: each user role → its home flow (Administrator →
  `Core.NAV_Administrator_Home`, each business role → `Main.NAV_<Role>_Home`).
- Menu items, in order: **Home** (page `Core.Entry`), **Administration** (page
  `Core.Administrator_Dashboard`; page access hides it from other roles), **Change password**
  (flow `Core.ACT_MyPassword_Open`). Captions are plain strings in the `Menus$MenuItem`
  constructor (`studio-pro-authoring/reference/navigation.md`).

Then remove every `Administration.*` module role from every user role (`roles-and-access.md`);
deleting the Administration module is Josh's Sitting B5.

Pages call the flows above; no default Save buttons. Save and Cancel sit on the page, never in
the layout (strict mode).

## Test accounts (Core 996)

The test-account flow is `scaffold-core-module`'s first seed scenario, `OneAccountPerRole` (its
`reference/test-utilities.md`): one account per user role, including Administrator, created
through `SUB_Account_Create` with `ShouldChangePassword` **false**, so it skips the first-login
change. It runs only when its guard (`Core.SUB_TestData_IsAllowed`) allows: `CONST_IsTestEnv`
true, not on the production URL, administrator only; and it refuses when
`CONST_TestAccountPassword` is blank. Names follow that skill (`<role>.<n>@example.invalid`; the
`.invalid` domain can never receive mail). The accounts exist for the after-F5 look in Gate 6,
where Claude signs in as each role a change touches. Unit tests never rely on them.

## Forced change on first login

Every role's home flow (above) first calls `Core.SUB_Password_IsChangeRequired` and, when true,
calls `Core.SUB_MyPassword_Show` instead of opening the dashboard. `MyPassword_NewEdit` is on the
layout with no menu, so the user cannot go around it, and `ACT_Password_Change` ends with Show
home page, which runs the home flow again. This is enforced at entry, not on every page; the
reviewer checks that every role's home flow makes the call. Main calling Core is fine; Core never
calls Main.

## Constants (Core 998. Configuration)

- `CONST_IsTestEnv` (made by `scaffold-model-structure`).
- `CONST_TestAccountPassword` (made by `scaffold-core-module`): String, blank default, not
  exposed to the client, a private value in the local run configuration only (and in a test
  environment's Portal only where the environment register allows seeding); never in
  production. Its value is generated into `.claude/state/test-account-password` (32 characters,
  so it passes the policy) and pasted by Josh in Sitting B1.

## SSO later (the add-sso add-on, not now)

The add-on links an existing local account by email on its first SSO sign-in (writing
`IdentityProviderSubject`) instead of letting the SSO module create a second user. SSO accounts
skip every 903 flow; local test accounts keep working beside them.

## Sign-in

Forms sign-in on the theme's own sign-in page; the user types their email. `Name` is stored
lower-cased; whether the built-in sign-in matches the name case-insensitively is unverified on
11.15, so test it on the first run with a mixed-case email.
