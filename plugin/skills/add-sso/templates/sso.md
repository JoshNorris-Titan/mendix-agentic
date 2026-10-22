# {{NAME}}: single sign-on

How people sign in with {{IDP_NAME}}, and what was set up where. Local accounts keep working
beside it (test accounts, the administrator).

## Facts

| Fact | Value |
|---|---|
| Identity provider | {{IDP_NAME}} ({{IDP_KIND}}, single-tenant: {{SINGLE_TENANT}}) |
| OIDC SSO module version | {{OIDC_VERSION}} (checked against SSA-726617 on {{CHECK_DATE}}) |
| Subject claim stored on the account | {{SUBJECT_CLAIM}} (Entra ID: `oid`, added by hand under Creating Users → Attribute Mapping) |
| New accounts from SSO | Off: an administrator creates the account first; the first SSO sign-in links it by email |
| Roles | Managed in the app by administrators, not taken from the identity provider |

## Per environment

| Environment | Redirect URI registered at the provider | Client ID | Client secret entered in the app (OIDC admin page) | `OIDC.Encryptionkey` set in Portal | Tested sign-in |
|---|---|---|---|---|---|
{{ENV_ROWS}}

The redirect URI is `https://<environment URL>/oauth/v2/callback`; the sign-in button links to
`/oauth/v2/login`. The client secret is entered per environment on the OIDC admin page (stored
encrypted in that environment's database) and lives in the team's password manager, nowhere else.

## Setup checklist

- [ ] Module version is outside every affected range in SSA-726617 (CVE-2025-40571); if SAML is
      ever used instead, SAML 4.2.3 or later (SSA-887643, CVE-2026-80465; SSA-395458,
      CVE-2025-40758).
- [ ] Dependencies installed: Community Commons, User Commons, Events (versions the module asks for).
- [ ] `OIDC.ASU_OIDC_Startup` called from Core's after-startup flow.
- [ ] Layouts ending `_REPLACEME` point at the project's own layouts (Josh, Studio Pro).
- [ ] The OIDC configuration snippet is on an Administrator-only page (Josh, Studio Pro).
- [ ] Module roles: Administrator → `OIDC.Administrator`, `UserCommons.Administrator`; User →
      `OIDC.User`. No anonymous OIDC role.
- [ ] Provisioning flow set (user entity: the account entity; principal: the subject claim; create
      users: off; custom/global provisioning: `Core.SUB_Sso_ResolveAccount`).
- [ ] Configuration constants' export level Hidden; client secret never in a constant default.
- [ ] Sign-in page keeps the local form and gains "Sign in with {{IDP_NAME}}".
- [ ] Per environment: rows above filled; a real sign-in tested.
