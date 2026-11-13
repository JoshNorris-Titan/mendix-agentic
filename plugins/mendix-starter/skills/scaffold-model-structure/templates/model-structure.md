# {{NAME}}: model structure

The record of the app's modules and numbered folders. A folder appears in Studio Pro with its
first document; its number is decided here first. Naming and placement rules: the
mendix-agentic plugin's `rules/naming.json`. Written by `scaffold-model-structure`; add a row
before creating the first document of a new role or object.

## Modules

| Module | Holds |
|---|---|
| Main | the business: one folder per role, one per main object |
| Core | platform concerns: accounts, passwords, change log, migrations, unit tests, test utilities, scheduled events, configuration |
| {{THEME_MODULE}} | theme tokens, utility classes, layouts, sign-in, entry and error pages |

## Main: people (100–400)

| Folder | Role | Who they are |
|---|---|---|
| 100. {{ROLE_1}} | {{ROLE_1}} | {{ROLE_1_WHO}} |
| 200. {{ROLE_2}} | {{ROLE_2}} | {{ROLE_2_WHO}} |

## Main: things (500–800)

| Folder | Object | What it is | Leaves the app? (business key) |
|---|---|---|---|
| 500. {{OBJECT_1}} | {{OBJECT_1}} | {{OBJECT_1_WHAT}} | no |
| 600. {{OBJECT_2}} | {{OBJECT_2}} | {{OBJECT_2_WHAT}} | no |

## Core (fixed)

| Folder | Holds | Filled by |
|---|---|---|
| 900. Administrator | the Administrator's dashboard and screens | scaffold-security |
| 901. Account | Account, AccountProfile, account pages and flows | scaffold-security |
| 902. Email | reserved | add-email |
| 903. Password | change, reset, first-login change | scaffold-security |
| 904. Access Links | reserved | add-email / add-token-links |
| 905. Navigation | entry and not-found pages, skip-link nanoflow (the theme module has no roles) | scaffold-theme |
| 993. Change Log | the status-change log | scaffold-core-module |
| 994. Migrations | self-running data migrations | scaffold-core-module |
| 995. Unit Tests | every UT_ flow, subfolders matching the flow under test | scaffold-verification |
| 996. Test Utilities | seeding, reset, test accounts (CONST_IsTestEnv) | scaffold-core-module (test accounts use scaffold-security's account flow) |
| 997. Scheduled Events | SCE_ flows and _Guarded wrappers | scaffold-core-module |
| 998. Configuration | every CONST_ | scaffold-model-structure (CONST_IsTestEnv), then any step |
