# add-email: what gets built

The build specification. Shapes come from `ped_get_schema` at build time, as always; names below
are the starter's. Anything marked *(unverified on 11.15)* is checked during the build and, if it
does not hold, becomes a manual step for Josh.

## Marketplace modules

Installed in this order (Email Connector's documented prerequisite order), each in the version
the Marketplace marks compatible with the app's Studio Pro version, newest first:

1. **Mx Model Reflection** (merge-field tokens).
2. **Community Commons** (secure random strings and SHA-256 hashing for links; also used by OIDC).
3. **Encryption** (stores mail-account passwords). Its `Encryption.EncryptionKey` constant is a
   secret: blank in the model, set and masked in the Portal per environment. Local runs need a
   value: a random 32-character dev-only key in the local run configuration, never used anywhere
   else and never a real environment's key.
4. **Email Connector** 6.3.1 or later (the documented line). CVE-2022-45936 (improper access
   control, SSA-224632) is fixed in every 6.x release *(fix version unverified; read the SSA)*.

Marketplace modules are never edited. Their pages keep their own layouts.

## Core folders

`scaffold-model-structure` owns the folder numbers; these two are new:

- **Core → 902 Email**: the email data entity, the template and account look-ups, the queue job.
- **Core → 904 Access Links**: the hashed, expiring, single-purpose link machinery shared with
  `add-token-links`.

Password flows stay in **Core → 903 Password**.

## Domain model (Core)

| Entity | Kind | Attributes / associations | Access rules |
|---|---|---|---|
| `Core.EmailData` | Non-persistent | `RecipientName`, `AppName`, `AppURL`, `LinkURL` (String 500), `LinkExpiresText` | None (server only) |
| `Core.AccessLink` | Persistent | `TokenHash` (String 64, **indexed**), `Purpose` (String 50), `ExpiresOn`, `ConsumedOn`, `RevokedOn` (DateTime, localize off), system `createdDate` | **None, for every role** |
| `Core.SetPasswordLink` | Persistent, generalizes `Core.AccessLink` | `SetPasswordLink_Account` → the account entity (delete behaviour: delete links with the account) | **None** |
| `Core.SetPasswordForm` | Non-persistent | `Token` (String 100), `NewPassword`, `ConfirmPassword` | Anonymous and User roles: `NewPassword`, `ConfirmPassword` ReadWrite; `Token` ReadOnly; default None |
| `Core.PasswordResetRequest` | Non-persistent | `Email` (String 200) | Anonymous role: `Email` ReadWrite; default None |
| `Core.LinkMessage` | Non-persistent | `Message` (String 500) | Anonymous and User: `Message` ReadOnly |

The raw token is never stored. `Core.AccessLink` and every specialization have no access rules
for any role, so no client request can read them; flows reach them with entity access off.

A non-persistent object keeps only the members its role can read on the client, so the form's
`Token` is ReadOnly (the visitor already has it in the link) and the submit flow re-checks it.
*(unverified on 11.15: confirm in Gate 5 that the submit flow receives `Token`.)*

## Flows

Every flow below runs with entity access **off** only where it says so, and then checks rights
itself. Logging never writes a token, a hash, a password or an email body.

**Core 904 Access Links**

- `Core.SUB_AccessLink_Issue(AccessLink, LifetimeMinutes) → String`: the caller has created and
  associated the specialization. Generates the raw token with `CommunityCommons.RandomString(48)`
  (SecureRandom, 62 symbols, about 285 bits), stores `CommunityCommons.Hash(raw)` (SHA-256, hex)
  in `TokenHash`, sets `ExpiresOn`, commits, returns the raw token to the caller only.
- `Core.SUB_AccessLink_Find(Token, Purpose) → Core.AccessLink` (entity access off): empty when the
  token is empty or not 48 characters; otherwise hashes it and retrieves the first link with that
  hash and purpose, `ConsumedOn` and `RevokedOn` empty and `ExpiresOn` after now. Returns empty for
  every failure, so callers cannot tell unknown, expired and used apart.
- `Core.SUB_AccessLink_Consume(AccessLink)`: sets `ConsumedOn`, commits.
- `Core.SUB_SetPasswordLink_RevokeOpen(Account)`: sets `RevokedOn` on the account's open links.

**Core 902 Email**

- `Core.SUB_Email_FindTemplate(TemplateName) → Email_Connector.EmailTemplate`: retrieves by
  `TemplateName`. None found: log ERROR `<App>.Email` "Email template '<name>' is missing in this
  environment; nothing sent." and return empty. Never silent.
- `Core.SUB_Email_FindSendAccount() → Email_Connector.EmailAccount`: the account whose address is
  `Core.CONST_EmailFromAddress` and is configured for sending. None: log ERROR and return empty.
- `Core.SUB_Email_Queue(TemplateName, To, EmailData) → Boolean`: find template and account (stop
  on either missing), `Email_Connector.CreateEmailFromTemplate` with `EmailData` as the data
  object and `Queued` true, set the recipient and the account on the message, commit. Custom error
  handler without rollback on the Java call, logging the template name and the error. Business
  modules copy this flow's pattern with their own data entity; they never send inline.
  *(The Java action's exact parameters: read them with `ped_read_document` before wiring.)*
- `Core.SCE_SendQueuedEmails_Guarded`: the guarded wrapper (L5 pattern) around Email Connector's
  queued-send flow (`Email_Connector.SE_SendQueuedEmails` in 6.x; confirm the name). Claude creates
  the scheduled event `SendQueuedEmails` (every 2 minutes, disabled in the model) with the suite's
  `jobs.mjs` (the skill's step 8).

**Core 903 Password**

- `Core.SUB_Account_SendWelcome(Account)`: revoke open links; create `Core.SetPasswordLink`
  (`Purpose` 'SetPassword'); issue it for `CONST_WelcomeLinkHours * 60` minutes; build
  `LinkURL` = `CommunityCommons.GetApplicationUrl()` + `/p/set-password?token=` + raw token;
  `LinkExpiresText` = "in " + hours + " hours"; queue `Account_Welcome`.
- The account-creation flow (`scaffold-security`) changes: the administrator no longer types an
  initial password. The flow sets a random password nobody knows
  (`CommunityCommons.RandomString(64)`), then calls `SUB_Account_SendWelcome`. The administrator
  page gets a "Resend welcome" button (`ACT_Account_ResendWelcome`, Administrator only).
- `Core.NAV_SetPassword(token)`: microflow URL `set-password`, `token` as a URL search parameter
  *(unverified on 11.15: served at `/p/set-password?token=…`)*. Allowed: Anonymous and every
  signed-in role. `Core.SUB_AccessLink_Find(token, 'SetPassword')`; empty → open
  `Core.LinkInvalid_View` with a generic message; found → new `Core.SetPasswordForm` with the
  token, open `Core.SetPassword_NewEdit`.
- `Core.ACT_SetPasswordForm_Submit(SetPasswordForm)`: Anonymous and signed-in roles. Re-find the
  link (never trust the page); empty → invalid page. Validate with Core 903's password validation
  (length 15 or more, the two fields equal). Cast to `Core.SetPasswordLink`, retrieve the account
  (entity access off), set its password, clear its forced-change flag, consume the link, revoke the
  account's other open links, commit, log INFO "Password set for account <id> by link", open the
  sign-in page with a success message.
- `Core.ACT_PasswordResetRequest_Submit(PasswordResetRequest)`: Anonymous. Always shows the same
  message ("If that address belongs to an account, a link is on its way."). Only when the address
  (lower-cased, trimmed) belongs to an active local account that is not a single sign-on account
  and no link was issued for it in the last 2 minutes: revoke open links, issue a link for
  `CONST_ResetLinkMinutes`, queue `Account_PasswordReset`. Only the message is made identical; response times are not
  equalised.

## Constants (Core → 998 Configuration)

| Constant | Type | Default | Register |
|---|---|---|---|
| `Core.CONST_EmailFromAddress` | String | blank | per environment: the sending mailbox |
| `Core.CONST_WelcomeLinkHours` | Integer | 72 | `default` |
| `Core.CONST_ResetLinkMinutes` | Integer | 60 | `default` |
| `Encryption.EncryptionKey` | String | blank | secret, `set` everywhere |

## Security

- **Guest access is switched on** (`enableGuestAccess`, guest user role `Anonymous` with module
  role `Core.Anonymous`), because a welcome or reset link is opened by someone not signed in. The
  anonymous role gets **no rules on stored entities**: only the non-persistent forms above, the
  three pages (`SetPassword_NewEdit`, `PasswordResetRequest_NewEdit`, `LinkInvalid_View`), the
  sign-in page, and the three flows. This is the same pattern `add-token-links` builds on.
- `Email_Connector.EmailConnectorAdmin` and Mx Model Reflection's admin role go to the
  Administrator user role only. No other role gets any Email Connector role.
- `Referrer-Policy: no-referrer` on every environment (register row), so a link in an address bar
  is not passed on to another site.
- Pages reached anonymously load nothing from other sites (no external fonts, images or scripts).

## Unit tests (Core → 995 Unit Tests)

Each creates its own data and rolls back:

- `UT_AccessLink_ValidTokenFound`, `UT_AccessLink_ExpiredNotFound`, `UT_AccessLink_ConsumedNotFound`,
  `UT_AccessLink_RevokedNotFound`, `UT_AccessLink_WrongPurposeNotFound`,
  `UT_AccessLink_StoresHashNotToken` (stored value is 64 hex characters and differs from the token).
- `UT_PasswordReset_UnknownEmailQueuesNothing`, `UT_PasswordReset_SsoAccountQueuesNothing` (once
  `add-sso` is in), `UT_SetPassword_ConsumesLinkAndRevokesOthers`.
