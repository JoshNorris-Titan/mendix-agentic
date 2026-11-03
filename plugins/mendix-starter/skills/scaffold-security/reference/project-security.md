# Project security settings

Read this for step 3 of `scaffold-security`, after a Studio Pro upgrade, or when a review touches
project security. Shapes come from `ped_get_schema` (`Security$ProjectSecurity`,
`Security$PasswordPolicySettings`, kind `element`); the values below are the starter's.

## Where it lives

`Security$ProjectSecurity` is a project-level singleton: `ped_read_document` and
`ped_update_document` with `documentType: "Security$ProjectSecurity"` and **no**
`documentName`. Properties at their default are absent from a read, so an absent value means the
schema default (below), not "unset".

Fresh 11.15.0 app (the POC, read 2026-10-22): `securityLevel` absent (= `CheckNothing`, security
off), `strictMode` absent (= `true`), `adminUserName` absent (= `MxAdmin`), `enableDemoUsers`
true, `passwordPolicySettings` with `requireMixedCase: true`, `requireDigit: true` and
`minimumLength` absent (= 12).

## The starter's values

| Property | Value | Why |
|---|---|---|
| `securityLevel` | `CheckEverything` | Production level, locally and in the cloud. Licensed cloud environments require it; strict mode needs it; the decision relies on it for the built-in account lockout. |
| `checkSecurity` | `true` | Studio Pro reports unsecured pages, flows and entities as errors. |
| `strictMode` | `true`, **checked, not set** | On by default from 11.15 for new apps. Needs the React client and the production level. If a read shows `false`, park it as a Sitting B6 row; never flip it silently. |
| `strictPageUrlCheck` | `true` (default) | Pages opened by URL are checked too. |
| `enableDemoUsers` | `false`, and every `demoUsers` entry removed | Test accounts come from Core 996 as real `Core.Account` rows instead (`accounts.md`). Demo users would be `System.User` or `Administration.Account` rows the app's flows do not know. Switching them off leaves the entries behind; on Ameristar Orion X a leftover pointed at `Administration.Account` and broke the error check once the module was deleted. |
| `enableGuestAccess` | `false` | No anonymous screens. Only the token-link add-on turns it on. |
| `adminUserName` | `<short>_admin` from the defaults, never `MxAdmin` | The built-in admin is the first name an attacker tries. Its password is set by Josh (locally in Sitting A10, per environment in the Portal); the connection cannot read or set it. |
| `passwordPolicySettings` | `minimumLength: 15`, `requireMixedCase: false`, `requireDigit: false`, `requireSymbol: false` | NIST SP 800-63B: length, not character mixes. No periodic forced reset anywhere in the app. |

Send the policy as a whole element and send the three `false` values explicitly: the fresh app
has two of them `true`, and "omit defaults" would leave them on.

```json
{"documentType": "Security$ProjectSecurity", "operations": [
  {"path": "/securityLevel", "operation": {"type": "set", "value": "CheckEverything"}},
  {"path": "/enableDemoUsers", "operation": {"type": "set", "value": false}},
  {"path": "/adminUserName", "operation": {"type": "set", "value": "<admin name>"}},
  {"path": "/passwordPolicySettings", "operation": {"type": "set", "value": {
    "$Type": "Security$PasswordPolicySettings", "minimumLength": 15,
    "requireMixedCase": false, "requireDigit": false, "requireSymbol": false}}}]}
```

These writes landed on Ameristar Orion X (11.15.0). Read back after the write; anything
unchanged is parked as a Sitting B6 row (Studio Pro → App Security → Project Security tab for the
level, Administrator tab for the name, Demo users tab, Password policy tab).

Then remove every entry of `/demoUsers`: one `remove` per call, highest index first, reading the
array again between calls, until a read shows none.

## The admin password is outside the policy

The local admin password is a test value (`1` unless the kickoff overrides it), set by Josh in
Sitting A10. The built-in admin's password is not checked against the password policy, and
signing in with it works locally (seen on Ameristar Orion X, 11.15.0). This is deliberate: the
policy covers real accounts. Do not "fix" it, flag it, or raise it in a review. Every Cloud
environment gets a real admin password in the Portal before its first deploy.

Switching the level to production makes Studio Pro check every page, flow and entity for access.
Expect new consistency errors in Marketplace modules. Do not "fix" them by granting access;
park each as a Sitting B6 row. Errors in `MyFirstModule` are expected until Josh deletes it in
Sitting A1.

## Strict mode: what it needs and what it breaks

Needs: the React client (Web UI part of App Settings, `useOptimizedClient` `Yes`; see the
authoring chapter `app-settings.md`) and the production level.

Known breakages to check before any of these is used:

- JavaScript actions that use the old client data API.
- File Uploader delete.
- Take picture.
- Save or Cancel buttons placed in a layout rather than on the page.

The theme step owns the layouts and must keep Save and Cancel on pages.

## Mendix security recommendations (MXS003–MXS010)

Studio Pro 11.15.0 is the first version whose Best Practice Recommender shows these. They all
concern **anonymous users** and only run when the level is prototype or production **and** guest
access is on:

| ID | Flags |
|---|---|
| MXS003 | Anonymous users enabled when not needed |
| MXS004 | Anonymous role reads or writes entities that inherit from System entities (user data) |
| MXS005 | The anonymous role is the Administrator role |
| MXS006 | Anonymous role can create, change or delete members of persistent entities |
| MXS007 | Anonymous role can manage user roles |
| MXS008 | A non-System module role is shared by the anonymous role and other roles |
| MXS009 | Administration module roles mapped to the anonymous role |
| MXS010 | Anonymous read on a persistent entity without an XPath constraint |

Source: docs.mendix.com, Security Recommendations (refguide), read 2026-10-22.

The starter target: **none of them**. With guest access off they cannot fire, so the setup check
is "guest access off" plus Josh's look at the Best Practice Recommender pane (Sitting B7; no
connection tool shows the pane, and whether `ped_check_errors` ever reports MXS codes is
unverified on 11.15). When the token-link add-on turns guest access on, MXS003 is recorded as
accepted in `docs/security.md`; MXS004–MXS010 must stay at zero, which the add-on's design
(anonymous role with no rules on stored entities) guarantees.

## Re-check

Read project security at the end of setup and whenever a review touches it; report any drift
from the table above.
