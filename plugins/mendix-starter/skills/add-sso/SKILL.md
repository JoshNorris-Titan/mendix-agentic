---
name: add-sso
description: Add-on for a mendix-starter app — single sign-on through the client's identity provider with the OIDC SSO Marketplace module, kept light — a setup checklist, a module version outside the published security advisories, and linking an existing local account by email on its first SSO sign-in using the provider's stored subject (Entra ID: the oid claim) so no duplicate accounts appear. Local accounts keep working beside it. Use when Josh says "add SSO", "sign in with Microsoft / Entra / Okta", "single sign-on", or a client asks for it.
---

# Add single sign-on

Kept light until a project needs more. The starter's local accounts were built for this: email
is the identifier, data links to the account, password handling lives in Core 903. This add-on
adds the OIDC SSO module, links each person's existing account on their first SSO sign-in, and
switches password handling off for linked accounts. Write `docs/sso.md` from
`templates/sso.md` and keep it current.

The suite's roles apply: security tier, review level 5, plan critique.

## 1. Pick a module version that is not affected

Read, at build time, the Mendix security advisories
(`https://docs.mendix.com/releasenotes/security-advisories/`) and each linked Siemens advisory,
then the OIDC SSO module's Marketplace release notes for the app's Studio Pro version. Required:

| Advisory | Module | Affected (as published) | Requirement |
|---|---|---|---|
| CVE-2025-40571, SSA-726617 | OIDC SSO | < 3.3.1 (Mendix 9); < 4.0.1 (10.12 line); < 4.2.1 (4.2 line); **4.3.x: all, no fix listed** | A version outside every affected range; never 4.3.x unless the SSA now lists a fix |
| CVE-2025-40758, SSA-395458 | SAML | < 3.6.21, < 4.0.3 (10.12), < 4.1.2 (10.21) | Only if SAML is used instead of OIDC |
| CVE-2026-80465, SSA-887643 | SAML | < 3.6.27 (9.24); < 4.2.3 (Mendix 10 and 11) | Only if SAML is used: 4.2.3 or later, which is past both SAML fixes |

Two of the three named CVEs are in the **SAML** module, not OIDC. The starter uses OIDC; if a
client insists on SAML, the SAML rows apply and this skill's linking rule still holds. Record the
version and the date checked in `docs/sso.md`. Read the advisories again before every upgrade.

## 2. Ask Josh, in one message

Identity provider (default Microsoft Entra ID, single-tenant app registration in the client's
tenant), which environments get SSO, and whether anyone may be created by SSO (default: no; an
administrator creates the account first).

## 3. Build

- **Modules**: OIDC SSO and the dependencies its version lists (Community Commons, User Commons,
  Events); install through the Marketplace handler *(unverified on 11.15)* or by Josh.
- **Account**: add `IdpIssuer` and `IdpSubject` (String 200, indexed together) and `IsSsoAccount`
  (Boolean) to the account entity if `scaffold-security` did not; readable by Administrator only.
- **`Core.SUB_Sso_ResolveAccount`**, called from the module's provisioning hook (from 5.0.0 the
  `GlobalUserProvisioningMicroflow` constant; earlier a `UC_CustomProvisioning…` flow, a name the
  module requires and the one exception to the starter's prefixes). With entity access off:
  1. Subject = the `oid` claim for Entra ID (add it under Creating Users → Attribute Mapping →
     Add Claim; it is not in the discovery metadata), otherwise `sub`. Issuer = the provider
     configuration.
  2. An active account with this issuer and subject → that account.
  3. Otherwise an active account whose email equals the email claim (lower-cased) **and has no
     subject yet** → store issuer and subject, set `IsSsoAccount`, revoke its open set-password
     links, write the change log ("linked to single sign-on"), return it. Only for a single-tenant
     registration; never link by email for a multi-tenant one, and never re-link an account that
     already holds a different subject.
  4. Otherwise no account: refuse the sign-in (log WARNING without the token) unless Josh chose
     to let SSO create accounts.
- **Password handling off for linked accounts**: Core 903's reset request sends nothing for
  `IsSsoAccount`; linked accounts keep a random password nobody knows.
- **After-startup**: Core's after-startup flow calls `OIDC.ASU_OIDC_Startup`.
- **Roles**: Administrator → `OIDC.Administrator` and `UserCommons.Administrator`; User →
  `OIDC.User`. Roles stay managed in the app; do not map them from the token unless Josh decides to.
- **Sign-in page**: keep the local form; add a link button to `/oauth/v2/login`. Do not set the
  navigation's sign-in page to none (local and test accounts must keep working).
- **Register rows**: `OIDC.Encryptionkey` (secret, `set`), the provisioning constants, per
  environment. Configuration constants' export level Hidden.
- **Unit tests** (Core 995): subject match wins; email match links once and stores the subject;
  an account with a different subject is never re-linked; no match is refused.

## Manual steps for Josh

- **Studio Pro:** point every `_REPLACEME` layout at the project's own layouts (layouts are not
  reachable over the connection); place the module's configuration snippet on an Administrator-only
  page (snippets are not addressable); anything the connection refused.
- **Identity provider:** one redirect URI per environment, `https://<env URL>/oauth/v2/callback`;
  the `oid` optional claim and `email` available in the ID token.
- **Each environment:** Portal: set and mask `OIDC.Encryptionkey`. In the app as Administrator:
  the OIDC configuration (discovery URL ending `/.well-known/openid-configuration` → Import,
  client ID, client secret), then the `oid` claim mapping. Test a sign-in with a person whose local
  account exists.

## Checks

Report each as passed, failed or not run:

1. **Version**: the installed OIDC SSO version is outside every affected range, with the date
   checked recorded in `docs/sso.md`.
2. **Error check** clean on every document written.
3. **Unit tests** for the linking rule pass.
4. **No anonymous OIDC role** and no access for anonymous users to the module's entities.
5. **Local accounts still sign in** (local run, a test account).
6. **SSO sign-in** (Josh, first Cloud environment): an existing person signs in with the provider,
   lands in their own account (no second account created), and a second sign-in matches by
   subject.
