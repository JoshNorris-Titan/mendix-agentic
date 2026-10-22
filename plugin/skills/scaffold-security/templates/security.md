# {{NAME}}: security

The app's roles, the security settings as set, and every accepted exception. Written by
`scaffold-security`; changed by any plan that adds a role or an exception. Rules:
`scaffold-security` (plugin) → `reference/roles-and-access.md`.

## Roles

| User role | Main module role | Core module role | System role | May grant |
|---|---|---|---|---|
| Administrator | none | Core.Administrator | System.Administrator | {{ADMIN_GRANTS}} |
| {{ROLE_1}} | Main.{{ROLE_1}} | Core.{{ROLE_1}} | System.User | none |
| {{ROLE_2}} | Main.{{ROLE_2}} | Core.{{ROLE_2}} | System.User | none |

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

## Manual steps

| Step | Done |
|---|---|
| Admin password set locally (App Security → Administrator) | |
| Admin password set per cloud environment (Portal) | |
| `CONST_TestAccountPassword` set in the local run configuration | |
| Best Practice Recommender shows no MXS003–MXS010 | |
| Administration module deleted (after step 6b) | |
