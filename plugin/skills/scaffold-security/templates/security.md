# {{NAME}}: security

The app's roles, the security settings as set, and every accepted exception. Written by
`scaffold-security`; changed by any plan that adds a role or an exception. Rules:
`scaffold-security` (plugin) → `reference/roles-and-access.md`.

## Roles

| User role | Main module role | Core module role | System role | Atlas Core role | May grant |
|---|---|---|---|---|---|
| Administrator | none | Core.Administrator | System.Administrator | Atlas_Core.Administrator | {{ADMIN_GRANTS}} |
| {{ROLE_1}} | Main.{{ROLE_1}} | Core.{{ROLE_1}} | System.User | Atlas_Core.User | none |
| {{ROLE_2}} | Main.{{ROLE_2}} | Core.{{ROLE_2}} | System.User | Atlas_Core.User | none |

Business roles were created fresh; the template's `User` role is deleted (Sitting A2).

## Project security

| Setting | Before (read {{DATE}}) | Now |
|---|---|---|
| Security level | {{BEFORE_LEVEL}} | CheckEverything |
| Strict mode | {{BEFORE_STRICT}} | true (checked, not set) |
| Demo users | {{BEFORE_DEMO}} | off |
| Guest access | {{BEFORE_GUEST}} | off |
| Admin user name | {{BEFORE_ADMIN}} | {{ADMIN_NAME}} |
| Password policy | {{BEFORE_POLICY}} | length 15, no mixed case, digit or symbol rules |

## Accepted exceptions

Each unconstrained access rule, suppressed recommendation or other deliberate exception, with
why and who accepted it. Empty is the goal.

| What | Why | Accepted by, date |
|---|---|---|

The local admin password is a test value set in Sitting A10 (`1` unless the kickoff overrode
it). The built-in admin is not held to the password policy; this is deliberate, not an exception
to fix.

## Josh's Studio Pro steps

Items from `new-mendix-project/reference/manual-steps.md`; Claude checks each and fills the date.

| Item | Step | Done |
|---|---|---|
| A2 | Template `User` user role deleted | |
| A10 | Admin password set locally to the local test value | |
| B1 | `CONST_TestAccountPassword` pasted in the local run configuration | |
| B3 | Update security, only if the error check flagged it | |
| B5 | Administration module deleted (after step 6b) | |
| B7 | Best Practice Recommender shows no MXS003–MXS010 | |
| before first deploy | Admin password set per cloud environment (Portal) | |
