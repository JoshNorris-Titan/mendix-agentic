# {{NAME}}: email catalog

Every email the app sends: who gets it, what triggers it, which template it uses and which merge
fields it can use. Update this file in the same change as any new or changed email; the Code Reviewer
reviewer flags an email that is not here.

## Where the wording lives

The wording (subject, HTML body, plain-text body) is **not in the model**. Each email is an
`Email_Connector.EmailTemplate` row in each environment's database, found at send time by its
`TemplateName`. A fresh database has no templates, so every environment needs them imported
before its first send (Email Connector admin → Templates → Import Template; export from another
environment with the template's Export menu item).

- The reference wording is kept below, under each email. Change it here first, then in each
  environment through the admin screens, then record the environment in the email's "In" line.
- A missing template is never silent: the send flow logs an ERROR on `{{LOG_NODE}}.Email` naming
  the template and sends nothing.
- Merge fields are `{%Field%}` tokens bound through Mx Model Reflection to the email's data
  entity. After a data entity gains or renames a field, run Mx Model Reflection → Synchronize in
  each environment before editing the template.
- No email ever contains a password. Account emails carry a single-use, expiring set-password link.

## How sending works

Send flows create the message from the template and queue it. The scheduled event
`{{QUEUE_EVENT}}` (every 2 minutes) sends queued mail through the account whose address is
`Core.CONST_EmailFromAddress`. If that event is off in an environment, every email waits there
unsent; its intended state is in `environment-register.md`.

## Emails

| Template name | To | Triggered by | Data entity | Link? |
|---|---|---|---|---|
| `Account_Welcome` | The new account holder | An administrator creates a local account, or presses "Resend welcome" | `Core.EmailData` | Set-password link, `Core.CONST_WelcomeLinkHours` (default 72 h), single use |
| `Account_PasswordReset` | The account holder | "Forgot password?" on the sign-in page, for an active local account | `Core.EmailData` | Set-password link, `Core.CONST_ResetLinkMinutes` (default 60 min), single use |
{{MORE_ROWS}}

### `Account_Welcome`

- **To:** the account's email. **From:** `Core.CONST_EmailFromAddress`.
- **Trigger:** `Core.SUB_Account_SendWelcome`, called by the account-creation flow and the
  administrator's "Resend welcome" button. Earlier unused set-password links for the account are
  revoked first.
- **Fields:** `RecipientName`, `AppName`, `LinkURL`, `LinkExpiresText`, `AppURL`.
- **In:** {{ENVIRONMENTS_WITH_TEMPLATE}}

Reference wording:

> **Subject:** Your {%AppName%} account is ready
>
> Hello {%RecipientName%},
>
> An account has been created for you in {%AppName%}. Choose your password here:
> {%LinkURL%}
>
> The link works once and expires {%LinkExpiresText%}. If it has expired, ask your administrator to
> send a new one.

### `Account_PasswordReset`

- **To:** the account's email. **From:** `Core.CONST_EmailFromAddress`.
- **Trigger:** `Core.ACT_PasswordResetRequest_Submit` from the sign-in page. The page always shows
  the same answer, whether or not the address has an account. Sent only for an active local
  account (never for a single sign-on account), at most once every 2 minutes per account; earlier
  unused links are revoked.
- **Fields:** `RecipientName`, `AppName`, `LinkURL`, `LinkExpiresText`, `AppURL`.
- **In:** {{ENVIRONMENTS_WITH_TEMPLATE}}

Reference wording:

> **Subject:** Reset your {%AppName%} password
>
> Hello {%RecipientName%},
>
> Someone asked to reset the password for this account. Choose a new password here:
> {%LinkURL%}
>
> The link works once and expires {%LinkExpiresText%}. If you did not ask for this, ignore this
> email; your password has not changed.
